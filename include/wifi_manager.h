#ifndef WIFI_MANAGER_H
#define WIFI_MANAGER_H

#include <Arduino.h>
#include <stddef.h>

// ==================== Wi-Fi 管理接口 ====================
void wifiInit();
void wifiConnect(const char *ssid, const char *password);
void wifiDisconnect();

// 非阻塞状态检查与自动重连，状态发生变化时返回 true
bool wifiUpdate();

bool wifiIsConnected();
const char *wifiStatusString();
size_t wifiStatusToJson(char *buf, size_t bufSize, bool rosConnected, bool activeWifiTransport);

#endif // WIFI_MANAGER_H
