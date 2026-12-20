#ifndef WIFI_MANAGER_H
#define WIFI_MANAGER_H

#include <Arduino.h>
#include <stddef.h>

// ==================== Wi-Fi 管理接口 ====================
// 初始化 Wi-Fi 为 STA 模式并关闭省电休眠；若已保存 SSID 则异步发起连接
void wifiInit();
// 使用指定 SSID 与密码非阻塞连接 Wi-Fi（密码为空时按开放网络处理）
void wifiConnect(const char *ssid, const char *password);
// 断开当前 Wi-Fi 连接并关闭自动重连
void wifiDisconnect();

// 非阻塞状态检查与自动重连，状态发生变化时返回 true
bool wifiUpdate();

// 查询当前 Wi-Fi 是否已连接并获取到 IP
bool wifiIsConnected();
// 将当前 Wi-Fi 状态码转换为可读状态字符串
const char *wifiStatusString();
// 将当前 Wi-Fi 连接信息及传输状态序列化为 JSON 字符串，返回写入长度
size_t wifiStatusToJson(char *buf, size_t bufSize, bool rosConnected, bool activeWifiTransport);

#endif // WIFI_MANAGER_H
