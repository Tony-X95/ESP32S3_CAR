#ifndef ROS_COMM_H
#define ROS_COMM_H

#include <Arduino.h>

// ==================== micro-ROS 通信接口 ====================
void rosInit();
void rosSpin();
bool rosIsConnected();
void rosPublishConfig();
void rosPublishWifiStatus();

#endif // ROS_COMM_H
