#include <Arduino.h>
#include "config.h"
#include "motor_control.h"
#include "ros_comm.h"
#include "wifi_manager.h"

// Arduino 启动入口：依次初始化串口、配置、Wi-Fi、电机驱动及 micro-ROS 通信
void setup() {
    Serial.begin(115200);
    configInit();
    wifiInit();
    motorInit();
    stopAll();
    rosInit();
}

// 主循环：持续执行非阻塞电机 PID 控制与 micro-ROS 状态机轮询
void loop() {
    motorUpdate();
    rosSpin();
}
