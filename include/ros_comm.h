#ifndef ROS_COMM_H
#define ROS_COMM_H

#include <Arduino.h>

// ==================== micro-ROS 通信接口 ====================
// 初始化消息缓冲区、配置底层传输（串口/Wi-Fi UDP）并进入等待 Agent 状态
void rosInit();
// 驱动 Wi-Fi 状态、恢复按键检测与 micro-ROS 连接状态机，处理收发与定时发布
void rosSpin();
// 查询当前是否已成功连接 micro-ROS Agent
bool rosIsConnected();
// 若已连接 Agent，立即发布一次当前配置到 /config_info
void rosPublishConfig();
// 若已连接 Agent，立即发布一次 Wi-Fi 状态到 /wifi_status
void rosPublishWifiStatus();

#endif // ROS_COMM_H
