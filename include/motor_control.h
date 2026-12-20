#ifndef MOTOR_CONTROL_H
#define MOTOR_CONTROL_H

#include <Arduino.h>

// ==================== 1. 电机控制类 ====================
struct Motor {
    int in1, in2, pwm, encA, encB;
    bool inv;
    bool encInv = false;
    float targetRPM = 0, currentRPM = 0, error = 0, lastError = 0, integral = 0;
    volatile long pulses = 0;  // volatile 只负责禁止编译器优化、保证每次读写直达内存，并不保证读写的原子性。
    long lastPulses = 0;

    // 初始化当前电机的方向引脚、PWM 通道与编码器输入引脚
    void begin();
    // 设置目标转速（按 maxRpm 限幅，停转或换向时清零 PID 积分与上次误差）
    void setTarget(float rpm);
    // 根据 PID 控制量驱动 H 桥方向与 PWM 占空比（叠加死区补偿）
    void drive(int val);
    // 按时间步长 dt（秒）更新编码器测速与 PID 闭环输出
    void update(float dt);
    // 根据累计编码器脉冲计算当前轮子行驶里程（米）
    float dist();
};

extern Motor mFL, mFR, mRL, mRR;

// ==================== 2. 任务状态变量 ====================
extern bool taskActive;
extern float tX, tY, tVel;
extern float sFL, sFR, sRL, sRR;

// ==================== 3. 电机与运动学接口 ====================
// 初始化四路电机、极性配置与编码器外部中断
void motorInit();
// 周期性执行定距任务、航向保持与四轮 PID 更新（按 pidIntervalMs 节拍运行）
void motorUpdate();

// 设置四轮目标转速（RPM），若任意轮超限则按比例等比缩放以保持运动方向
void setWheels(float fl, float fr, float rl, float rr);
// 立即停止四轮转动并清除定距任务与航向保持状态
void stopAll();
// 麦轮逆运动学解算：根据横向 vx、纵向 vy 与自转 vw（RPM 量纲）分配四轮目标转速
void moveOmni(float vx, float vy, float vw);
// 接收 ROS 标准速度指令（m/s 与 rad/s），转换为麦轮速度并可选启用航向保持
void moveTwist(float linearX, float linearY, float angularZ);

// 启动闭环相对位移任务（目标位移 dx, dy 单位米，速度 vIn 可为 m/s 或 RPM）
void startMove(float dx, float dy, float vIn);
// 更新闭环位移任务进度，接近目标时自动减速并在到达后停机
void updateMove();
// 解析文本控制指令（支持位移 JSON、单字符按键指令及四轮逗号分隔 RPM）
void parseCmd(String cmd);

#endif // MOTOR_CONTROL_H
