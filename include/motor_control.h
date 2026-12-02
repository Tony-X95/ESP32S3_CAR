#ifndef MOTOR_CONTROL_H
#define MOTOR_CONTROL_H

#include <Arduino.h>

// ==================== 1. 电机控制类 ====================
struct Motor {
    int in1, in2, pwm, encA, encB;
    bool inv;
    bool encInv = false;
    float targetRPM = 0, currentRPM = 0, error = 0, lastError = 0, integral = 0;
    volatile long pulses = 0;
    long lastPulses = 0;

    void begin();
    void setTarget(float rpm);
    void drive(int val);
    void update(float dt);
    float dist();
};

extern Motor mFL, mFR, mRL, mRR;

// ==================== 2. 任务状态变量 ====================
extern bool taskActive;
extern float tX, tY, tVel;
extern float sFL, sFR, sRL, sRR;

// ==================== 3. 电机与运动学接口 ====================
void motorInit();
void motorUpdate();

void setWheels(float fl, float fr, float rl, float rr);
void stopAll();
void moveOmni(float vx, float vy, float vw);
void moveTwist(float linearX, float linearY, float angularZ);

void startMove(float dx, float dy, float vIn);
void updateMove();
void parseCmd(String cmd);

#endif // MOTOR_CONTROL_H
