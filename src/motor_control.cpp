#include "motor_control.h"
#include "config.h"
#include "driver/gpio.h"

// ==================== 1. 电机控制类实现 ====================
void Motor::begin() {
    pinMode(in1, OUTPUT);
    pinMode(in2, OUTPUT);
    ledcAttach(pwm, 1000, 8);
    pinMode(encA, INPUT_PULLUP);
    pinMode(encB, INPUT_PULLUP);
}

void Motor::setTarget(float rpm) {
    float t = constrain(rpm, -gConfig.maxRpm, gConfig.maxRpm);
    if (abs(t) < 0.1f || (t * targetRPM < 0.0f)) {
        integral = 0;
        lastError = 0;
    }
    targetRPM = t;
}

void Motor::drive(int val) {
    if (abs(targetRPM) < 0.1f) {
        digitalWrite(in1, LOW);
        digitalWrite(in2, LOW);
        ledcWrite(pwm, 0);
        return;
    }
    int d = inv ? -val : val;
    if (d > 0) {
        digitalWrite(in1, HIGH);
        digitalWrite(in2, LOW);
        ledcWrite(pwm, constrain(d + gConfig.pwmDeadzone, 0, 255));
    } else if (d < 0) {
        digitalWrite(in1, LOW);
        digitalWrite(in2, HIGH);
        ledcWrite(pwm, constrain(-d + gConfig.pwmDeadzone, 0, 255));
    } else {
        digitalWrite(in1, LOW);
        digitalWrite(in2, LOW);
        ledcWrite(pwm, 0);
    }
}

void Motor::update(float dt) {
    if (dt <= 0.0f) return;

    noInterrupts();
    long cur = pulses;
    interrupts();
    long dp = cur - lastPulses;
    lastPulses = cur;
    if (inv != encInv) dp = -dp;

    float raw = (dp / gConfig.pulsesPerRev) / dt * 60.0f;
    float alpha = gConfig.rpmFilterAlpha;
    currentRPM = (1.0f - alpha) * currentRPM + alpha * raw;

    error = targetRPM - currentRPM;
    integral = constrain(integral + error * dt, -gConfig.integralLimit, gConfig.integralLimit);
    float deriv = (error - lastError) / dt;
    lastError = error;

    drive((int)(gConfig.kp * error + gConfig.ki * integral + gConfig.kd * deriv));
}

float Motor::dist() {
    noInterrupts();
    long p = pulses;
    interrupts();  // 避免读写过程被打断，保证数据的原子性
    if (inv != encInv) p = -p;
    return (p / gConfig.pulsesPerRev) * gConfig.wheelCircum;
}

// ==================== 2. ESP32-S3 引脚定义 ====================
Motor mFL = {4,    5,    6,    7,    15, false};
Motor mFR = {16, 17, 18, 8,    9,    true};
Motor mRL = {10, 11, 12, 13, 14, true};
Motor mRR = {21, 47, 48, 1,    2,    true};

// 四路编码器 A 相上升沿中断：读取 B 相电平判定正反转并累计脉冲
static void IRAM_ATTR isrFL() { mFL.pulses += (gpio_get_level((gpio_num_t)mFL.encB) == 0) ? 1 : -1; }
static void IRAM_ATTR isrFR() { mFR.pulses += (gpio_get_level((gpio_num_t)mFR.encB) == 0) ? 1 : -1; }
static void IRAM_ATTR isrRL() { mRL.pulses += (gpio_get_level((gpio_num_t)mRL.encB) == 0) ? 1 : -1; }
static void IRAM_ATTR isrRR() { mRR.pulses += (gpio_get_level((gpio_num_t)mRR.encB) == 0) ? 1 : -1; }

// ==================== 3. 运动学与位移任务 ====================
bool taskActive = false;
float tX = 0, tY = 0, tVel = 0;
float sFL = 0, sFR = 0, sRL = 0, sRR = 0;

static bool yawHoldActive = false;
static float holdVx = 0, holdVy = 0;
static float holdFL = 0, holdFR = 0, holdRL = 0, holdRR = 0;

static unsigned long tPid = 0;

// 基于四轮里程差估算航向偏转，并按 yawKp 计算限幅后的纠偏角速度（RPM）
static float computeYawCorrection(float refFL, float refFR, float refRL, float refRR, float maxCorrRpm) {
    if (gConfig.yawKp <= 0.0f || gConfig.wheelCircum <= 0.001f) {
        return 0.0f;
    }
    float d1 = mFL.dist() - refFL;
    float d2 = mFR.dist() - refFR;
    float d3 = mRL.dist() - refRL;
    float d4 = mRR.dist() - refRR;
    float errYawDist = (float)gConfig.yawSign * (-d1 + d2 - d3 + d4) / 4.0f;
    float errYawRpm = (errYawDist / gConfig.wheelCircum) * 60.0f;
    return constrain(-gConfig.yawKp * errYawRpm, -maxCorrRpm, maxCorrRpm);
}

void setWheels(float fl, float fr, float rl, float rr) {
    float m = max(max(abs(fl), abs(fr)), max(abs(rl), abs(rr)));
    if (m > gConfig.maxRpm) {
        float s = gConfig.maxRpm / m;
        fl *= s; fr *= s; rl *= s; rr *= s;
    }
    mFL.setTarget(fl); mFR.setTarget(fr);
    mRL.setTarget(rl); mRR.setTarget(rr);
}

void stopAll() {
    taskActive = false;
    yawHoldActive = false;
    setWheels(0, 0, 0, 0);
}

void moveOmni(float vx, float vy, float vw) {
    float lx = vx * (float)gConfig.latSign;
    float lw = vw * (float)gConfig.yawSign;
    setWheels(vy + lx - lw, vy - lx + lw, vy - lx - lw, vy + lx + lw);
}

void moveTwist(float linearX, float linearY, float angularZ) {
    taskActive = false;
    if (abs(linearX) < 1e-4f && abs(linearY) < 1e-4f && abs(angularZ) < 1e-4f) {
        stopAll();
        return;
    }
    // ROS REP-103: linear.x = forward(+), linear.y = left(+), angular.z = CCW(+)
    // moveOmni:        vy = forward(+), vx = right(+), vw = CCW(+)
    const float msToRpm = 60.0f / gConfig.wheelCircum;
    float vy = linearX * msToRpm;
    float vx = -linearY * msToRpm;
    float vw = (angularZ * gConfig.robotRadius) * msToRpm;

    if (abs(angularZ) < 1e-4f && gConfig.yawKp > 0.0f) {
        if (!yawHoldActive) {
            holdFL = mFL.dist(); holdFR = mFR.dist();
            holdRL = mRL.dist(); holdRR = mRR.dist();
            yawHoldActive = true;
        }
        holdVx = vx;
        holdVy = vy;
        float spdRef = max(abs(vx), abs(vy));
        float vwCorr = computeYawCorrection(holdFL, holdFR, holdRL, holdRR, max(15.0f, spdRef * 0.4f));
        moveOmni(vx, vy, vwCorr);
    } else {
        yawHoldActive = false;
        moveOmni(vx, vy, vw);
    }
}

// 从简单 JSON 字符串中提取指定键对应的浮点数值，未找到则返回 defVal
static float extractJsonNum(const String &src, const String &key, float defVal) {
    int idx = src.indexOf(key);
    if (idx == -1) return defVal;
    int colon = src.indexOf(':', idx + key.length());
    if (colon == -1) return defVal;
    return src.substring(colon + 1).toFloat();
}

void startMove(float dx, float dy, float vIn) {
    float dist = sqrt(dx * dx + dy * dy);
    if (dist < 0.005f) return;
    float rpm = (abs(vIn) <= 1.5f) ? (abs(vIn) / gConfig.wheelCircum * 60.0f) : abs(vIn);
    tVel = constrain(rpm, 20.0f, gConfig.maxRpm);
    tX = dx; tY = dy;
    sFL = mFL.dist(); sFR = mFR.dist();
    sRL = mRL.dist(); sRR = mRR.dist();
    yawHoldActive = false;
    taskActive = true;
    moveOmni((dx / dist) * tVel, (dy / dist) * tVel, 0);
}

void updateMove() {
    if (!taskActive) return;
    float d1 = mFL.dist() - sFL, d2 = mFR.dist() - sFR;
    float d3 = mRL.dist() - sRL, d4 = mRR.dist() - sRR;
    float curY = (d1 + d2 + d3 + d4) / 4.0f;
    float curX = (float)gConfig.latSign * ((d1 - d2 - d3 + d4) / 4.0f) / gConfig.lateralScale;

    float rx = tX - curX, ry = tY - curY;
    float rem = sqrt(rx * rx + ry * ry);
    float tot = sqrt(tX * tX + tY * tY);
    if (rem <= 0.01f || sqrt(curX * curX + curY * curY) >= tot) {
        stopAll();
        return;
    }
    float spd = tVel * ((rem < 0.15f) ? constrain(rem / 0.15f, 0.35f, 1.0f) : 1.0f);
    float vwCorr = computeYawCorrection(sFL, sFR, sRL, sRR, spd * 0.4f);
    moveOmni((rx / rem) * spd, (ry / rem) * spd, vwCorr);
}

// ==================== 4. 指令解析 ====================
void parseCmd(String cmd) {
    cmd.trim();
    if (cmd.length() == 0) return;

    if (cmd.startsWith("{")) {
        float x = extractJsonNum(cmd, "\"x\"", 0.0f);
        float y = extractJsonNum(cmd, "\"y\"", 0.0f);
        float v = extractJsonNum(cmd, "\"vel\"", gConfig.keyRpm);
        startMove(x, y, v);
        return;
    }

    if (cmd.length() == 1) {
        taskActive = false;
        char k = toupper(cmd.charAt(0));
        float v = gConfig.keyRpm, d = v * 0.7071f;
        if (k == '0') {
            stopAll();
            return;
        }
        if (k == 'S') {
            yawHoldActive = false;
            moveOmni(0, 0, v * 0.8f);
            return;
        }
        if (k == 'R') {
            yawHoldActive = false;
            moveOmni(0, 0, -v * 0.8f);
            return;
        }
        float vx = 0, vy = 0;
        bool validMove = true;
        if      (k == 'W') { vx = 0;  vy = v;  }
        else if (k == 'X') { vx = 0;  vy = -v; }
        else if (k == 'A') { vx = -v; vy = 0;  }
        else if (k == 'D') { vx = v;  vy = 0;  }
        else if (k == 'Q') { vx = -d; vy = d;  }
        else if (k == 'E') { vx = d;  vy = d;  }
        else if (k == 'Z') { vx = -d; vy = -d; }
        else if (k == 'C') { vx = d;  vy = -d; }
        else               { validMove = false; }

        if (validMove) {
            if (gConfig.yawKp > 0.0f) {
                if (!yawHoldActive) {
                    holdFL = mFL.dist(); holdFR = mFR.dist();
                    holdRL = mRL.dist(); holdRR = mRR.dist();
                    yawHoldActive = true;
                }
                holdVx = vx;
                holdVy = vy;
                float vwCorr = computeYawCorrection(holdFL, holdFR, holdRL, holdRR, max(15.0f, v * 0.4f));
                moveOmni(vx, vy, vwCorr);
            } else {
                yawHoldActive = false;
                moveOmni(vx, vy, 0);
            }
        }
        return;
    }

    int c1 = cmd.indexOf(',');
    int c2 = cmd.indexOf(',', c1 + 1);
    int c3 = cmd.indexOf(',', c2 + 1);
    if (c1 != -1 && c2 != -1 && c3 != -1) {
        taskActive = false;
        yawHoldActive = false;
        setWheels(
            cmd.substring(0, c1).toFloat(),
            cmd.substring(c1 + 1, c2).toFloat(),
            cmd.substring(c2 + 1, c3).toFloat(),
            cmd.substring(c3 + 1).toFloat()
        );
    }
}

// ==================== 5. 初始化与周期更新 ====================
// 将 gConfig 中的四轮电机与编码器极性配置同步到各 Motor 实例
static void syncMotorPolarity() {
    mFL.inv = (gConfig.invFl != 0);
    mFR.inv = (gConfig.invFr != 0);
    mRL.inv = (gConfig.invRl != 0);
    mRR.inv = (gConfig.invRr != 0);
    mFL.encInv = (gConfig.encFl != 0);
    mFR.encInv = (gConfig.encFr != 0);
    mRL.encInv = (gConfig.encRl != 0);
    mRR.encInv = (gConfig.encRr != 0);
}

void motorInit() {
    syncMotorPolarity();
    mFL.begin(); mFR.begin(); mRL.begin(); mRR.begin();
    attachInterrupt(digitalPinToInterrupt(mFL.encA), isrFL, RISING);
    attachInterrupt(digitalPinToInterrupt(mFR.encA), isrFR, RISING);
    attachInterrupt(digitalPinToInterrupt(mRL.encA), isrRL, RISING);
    attachInterrupt(digitalPinToInterrupt(mRR.encA), isrRR, RISING);
    tPid = millis();
}

void motorUpdate() {
    unsigned long now = millis();
    if (now - tPid >= gConfig.pidIntervalMs) {
        float dt = (now - tPid) / 1000.0f;
        tPid = now;
        syncMotorPolarity();
        if (taskActive) {
            updateMove();
        } else if (yawHoldActive) {
            float spdRef = max(abs(holdVx), abs(holdVy));
            float vwCorr = computeYawCorrection(holdFL, holdFR, holdRL, holdRR, max(15.0f, spdRef * 0.4f));
            moveOmni(holdVx, holdVy, vwCorr);
        }
        mFL.update(dt); mFR.update(dt); mRL.update(dt); mRR.update(dt);
    }
}
