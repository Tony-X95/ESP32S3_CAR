#include "wifi_manager.h"
#include "config.h"
#include <WiFi.h>
#include <string.h>

namespace {

constexpr unsigned long WIFI_RETRY_INTERVAL_MS = 10000;

bool shouldConnect = false;
wl_status_t lastStatus = WL_IDLE_STATUS;
unsigned long lastConnectAttemptMs = 0;

// 断开旧连接并异步发起 STA 连网（SSID 为空时清除连接意图）
void startStaConnect(const char *ssid, const char *password) {
    if (ssid == nullptr || ssid[0] == '\0') {
        shouldConnect = false;
        return;
    }

    shouldConnect = true;
    lastConnectAttemptMs = millis();

    WiFi.disconnect(false);
    if (password != nullptr && password[0] != '\0') {
        WiFi.begin(ssid, password);
    } else {
        WiFi.begin(ssid);
    }
}

} // namespace

void wifiInit() {
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(true);
    lastStatus = WiFi.status();

    if (gConfig.wifiSsid[0] != '\0') {
        startStaConnect(gConfig.wifiSsid, gConfig.wifiPassword);
    }
}

void wifiConnect(const char *ssid, const char *password) {
    WiFi.mode(WIFI_STA);
    WiFi.setSleep(false);
    WiFi.setAutoReconnect(true);
    startStaConnect(ssid, password);
}

void wifiDisconnect() {
    shouldConnect = false;
    WiFi.setAutoReconnect(false);
    WiFi.disconnect(true);
}

bool wifiUpdate() {
    wl_status_t cur = WiFi.status();
    bool changed = (cur != lastStatus);
    lastStatus = cur;

    if (shouldConnect && cur != WL_CONNECTED && gConfig.wifiSsid[0] != '\0') {
        unsigned long now = millis();
        if (now - lastConnectAttemptMs >= WIFI_RETRY_INTERVAL_MS) {
            startStaConnect(gConfig.wifiSsid, gConfig.wifiPassword);
        }
    }

    return changed;
}

bool wifiIsConnected() {
    return WiFi.status() == WL_CONNECTED;
}

const char *wifiStatusString() {
    switch (WiFi.status()) {
        case WL_CONNECTED:             return "CONNECTED";
        case WL_IDLE_STATUS:         return shouldConnect ? "CONNECTING" : "IDLE";
        case WL_NO_SSID_AVAIL:     return "NO_SSID";
        case WL_SCAN_COMPLETED:    return "SCAN_COMPLETED";
        case WL_CONNECT_FAILED:    return "CONNECT_FAILED";
        case WL_CONNECTION_LOST: return "CONNECTION_LOST";
        case WL_DISCONNECTED:        return shouldConnect ? "CONNECTING" : "DISCONNECTED";
        default:                                 return "UNKNOWN";
    }
}

size_t wifiStatusToJson(char *buf, size_t bufSize, bool rosConnected, bool activeWifiTransport) {
    if (buf == nullptr || bufSize == 0) {
        return 0;
    }

    bool connected = wifiIsConnected();
    String ipStr = connected ? WiFi.localIP().toString() : String("0.0.0.0");
    int32_t rssi = connected ? WiFi.RSSI() : 0;
    String macStr = WiFi.macAddress();

    int n = snprintf(
        buf, bufSize,
        "{\"status\":\"%s\",\"code\":%d,\"ssid\":\"%s\",\"ip\":\"%s\","
        "\"rssi\":%ld,\"mac\":\"%s\",\"transport\":\"%s\",\"active_transport\":\"%s\","
        "\"agent_ip\":\"%s\",\"agent_port\":%u,\"ros_connected\":%s}",
        wifiStatusString(),
        static_cast<int>(WiFi.status()),
        gConfig.wifiSsid,
        ipStr.c_str(),
        static_cast<long>(rssi),
        macStr.c_str(),
        gConfig.useWifiTransport ? "wifi" : "serial",
        activeWifiTransport ? "wifi" : "serial",
        gConfig.agentIp,
        static_cast<unsigned int>(gConfig.agentPort),
        rosConnected ? "true" : "false"
    );

    if (n < 0) {
        buf[0] = '\0';
        return 0;
    }
    size_t len = static_cast<size_t>(n);
    if (len >= bufSize) {
        len = bufSize - 1;
        buf[len] = '\0';
    }
    return len;
}
