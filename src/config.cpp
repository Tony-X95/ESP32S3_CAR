#include "config.h"
#include <IPAddress.h>
#include <Preferences.h>
#include <ctype.h>
#include <stdlib.h>
#include <string.h>

RobotConfig gConfig;

namespace {

constexpr const char *NVS_NAMESPACE = "car_cfg";

enum FieldType {
    FIELD_FLOAT,
    FIELD_INT,
    FIELD_ULONG
};

struct ConfigField {
    const char *name;
    const char *alias;
    const char *nvsKey; // <= 15 chars for ESP32 NVS
    FieldType type;
    void *ptr;
    float minVal;
    float maxVal;
};

const ConfigField CONFIG_FIELDS[] = {
    {"ppr",       "pulses_per_rev",   "ppr",       FIELD_FLOAT, &gConfig.pulsesPerRev,        1.0f,    100000.0f},
    {"deadzone",  "pwm_deadzone",     "deadzone",  FIELD_INT,   &gConfig.pwmDeadzone,         0.0f,    255.0f},
    {"pid_ms",    "pid_interval_ms",  "pid_ms",    FIELD_ULONG, &gConfig.pidIntervalMs,       1.0f,    1000.0f},
    {"max_rpm",   "max_rpm",          "max_rpm",   FIELD_FLOAT, &gConfig.maxRpm,              1.0f,    1000.0f},
    {"key_rpm",   "key_rpm",          "key_rpm",   FIELD_FLOAT, &gConfig.keyRpm,              1.0f,    1000.0f},
    {"wheel_d",   "wheel_diameter",   "wheel_d",   FIELD_FLOAT, &gConfig.wheelDiameter,       0.01f,   1.0f},
    {"lat_scale", "lateral_scale",    "lat_scale", FIELD_FLOAT, &gConfig.lateralScale,        0.1f,    5.0f},
    {"radius",    "robot_radius",     "radius",    FIELD_FLOAT, &gConfig.robotRadius,         0.01f,   2.0f},
    {"lat_sign",  "lateral_sign",     "lat_sign",  FIELD_INT,   &gConfig.latSign,             -1.0f,   1.0f},
    {"yaw_sign",  "turn_sign",        "yaw_sign",  FIELD_INT,   &gConfig.yawSign,             -1.0f,   1.0f},
    {"yaw_kp",    "heading_kp",       "yaw_kp",    FIELD_FLOAT, &gConfig.yawKp,               0.0f,    20.0f},
    {"inv_fl",    "fl_inv",           "inv_fl",    FIELD_INT,   &gConfig.invFl,               0.0f,    1.0f},
    {"inv_fr",    "fr_inv",           "inv_fr",    FIELD_INT,   &gConfig.invFr,               0.0f,    1.0f},
    {"inv_rl",    "rl_inv",           "inv_rl",    FIELD_INT,   &gConfig.invRl,               0.0f,    1.0f},
    {"inv_rr",    "rr_inv",           "inv_rr",    FIELD_INT,   &gConfig.invRr,               0.0f,    1.0f},
    {"enc_fl",    "fl_enc_inv",       "enc_fl",    FIELD_INT,   &gConfig.encFl,               0.0f,    1.0f},
    {"enc_fr",    "fr_enc_inv",       "enc_fr",    FIELD_INT,   &gConfig.encFr,               0.0f,    1.0f},
    {"enc_rl",    "rl_enc_inv",       "enc_rl",    FIELD_INT,   &gConfig.encRl,               0.0f,    1.0f},
    {"enc_rr",    "rr_enc_inv",       "enc_rr",    FIELD_INT,   &gConfig.encRr,               0.0f,    1.0f},
    {"kp",        "kp",               "kp",        FIELD_FLOAT, &gConfig.kp,                  0.0f,    100.0f},
    {"ki",        "ki",               "ki",        FIELD_FLOAT, &gConfig.ki,                  0.0f,    100.0f},
    {"kd",        "kd",               "kd",        FIELD_FLOAT, &gConfig.kd,                  0.0f,    100.0f},
    {"alpha",     "rpm_filter_alpha", "alpha",     FIELD_FLOAT, &gConfig.rpmFilterAlpha,      0.01f,   1.0f},
    {"i_lim",     "integral_limit",   "i_lim",     FIELD_FLOAT, &gConfig.integralLimit,       0.0f,    1000.0f},
    {"info_ms",   "info_pub_ms",      "info_ms",   FIELD_ULONG, &gConfig.infoPubIntervalMs,   10.0f,   10000.0f},
    {"status_ms", "status_pub_ms",    "status_ms", FIELD_ULONG, &gConfig.statusPubIntervalMs, 20.0f,   10000.0f},
    {"cfg_ms",    "config_pub_ms",    "cfg_ms",    FIELD_ULONG, &gConfig.configPubIntervalMs, 0.0f,    60000.0f},
    {"wifi_ms",   "wifi_pub_ms",      "wifi_ms",   FIELD_ULONG, &gConfig.wifiPubIntervalMs,   0.0f,    60000.0f},
};

constexpr size_t NUM_CONFIG_FIELDS = sizeof(CONFIG_FIELDS) / sizeof(CONFIG_FIELDS[0]);

// 同步派生配置（轮周长、速度上限及符号/极性规范化）
void syncDerived() {
    gConfig.wheelCircum = PI * gConfig.wheelDiameter;
    if (gConfig.keyRpm > gConfig.maxRpm) {
        gConfig.keyRpm = gConfig.maxRpm;
    }
    gConfig.wheelLayout = (gConfig.wheelLayout != 0) ? 1 : 0;
    gConfig.latSign = (gConfig.latSign < 0) ? -1 : 1;
    gConfig.yawSign = (gConfig.yawSign < 0) ? -1 : 1;
    gConfig.invFl = gConfig.invFl ? 1 : 0;
    gConfig.invFr = gConfig.invFr ? 1 : 0;
    gConfig.invRl = gConfig.invRl ? 1 : 0;
    gConfig.invRr = gConfig.invRr ? 1 : 0;
    gConfig.encFl = gConfig.encFl ? 1 : 0;
    gConfig.encFr = gConfig.encFr ? 1 : 0;
    gConfig.encRl = gConfig.encRl ? 1 : 0;
    gConfig.encRr = gConfig.encRr ? 1 : 0;
}

// 将全局配置结构体恢复为默认出厂值
void setDefaults() {
    gConfig.pulsesPerRev = 616.0f;
    gConfig.pwmDeadzone = 15;
    gConfig.pidIntervalMs = 20;
    gConfig.maxRpm = 135.0f;
    gConfig.keyRpm = 80.0f;

    gConfig.wheelDiameter = 0.080f;
    gConfig.lateralScale = 1.05f;
    gConfig.robotRadius = 0.18f;
    // 默认按“俯视O型 / 触地X型”麦轮装配（俯视: FL=/, FR=\, RL=\, RR=/ -> latSign=-1, yawSign=1）
    gConfig.wheelLayout = 0;
    gConfig.latSign = -1;
    gConfig.yawSign = 1;
    gConfig.yawKp = 0.0f;

    gConfig.invFl = 0;
    gConfig.invFr = 1;
    gConfig.invRl = 1;
    gConfig.invRr = 1;
    gConfig.encFl = 0;
    gConfig.encFr = 0;
    gConfig.encRl = 0;
    gConfig.encRr = 0;

    gConfig.kp = 1.2f;
    gConfig.ki = 1.8f;
    gConfig.kd = 0.05f;
    gConfig.rpmFilterAlpha = 0.25f;
    gConfig.integralLimit = 130.0f;

    gConfig.infoPubIntervalMs = 50;
    gConfig.statusPubIntervalMs = 250;
    gConfig.configPubIntervalMs = 2000;
    gConfig.wifiPubIntervalMs = 1000;

    gConfig.wifiSsid[0] = '\0';
    gConfig.wifiPassword[0] = '\0';
    snprintf(gConfig.agentIp, sizeof(gConfig.agentIp), "%s", "192.168.1.100");
    gConfig.agentPort = 8888;
    gConfig.useWifiTransport = false;

    syncDerived();
}

// 安全拷贝 Arduino String 到固定长度字符数组并保证以 '\0' 结尾
void copySafeStr(char *dst, size_t dstSize, const String &src) {
    if (dst == nullptr || dstSize == 0) return;
    size_t len = src.length();
    if (len >= dstSize) len = dstSize - 1;
    memcpy(dst, src.c_str(), len);
    dst[len] = '\0';
}

// 去除首尾空白和成对引号，并还原转义引号与反斜杠
String cleanToken(String tok) {
    tok.trim();
    if (tok.length() >= 2 &&
            ((tok.startsWith("\"") && tok.endsWith("\"")) ||
             (tok.startsWith("'") && tok.endsWith("'")))) {
        tok = tok.substring(1, tok.length() - 1);
        // 仅去除首尾引号，保留内部可能存在的空格（如 Wi-Fi SSID/密码）
        tok.replace("\\\"", "\"");
        tok.replace("\\\\", "\\");
    }
    return tok;
}

// 判断字符串是否表示布尔真值（1/true/yes/on）
bool isTruthy(const String &val) {
    String v = val;
    v.trim();
    v.toLowerCase();
    return (v == "1" || v == "true" || v == "yes" || v == "on");
}

// 判断字符串是否表示布尔假值（0/false/no/off）
bool isFalsy(const String &val) {
    String v = val;
    v.trim();
    v.toLowerCase();
    return (v == "0" || v == "false" || v == "no" || v == "off");
}

// 查找引号外的第一个 ':' 或 '='
int findKeyValueSeparator(const String &pair) {
    char quote = '\0';
    bool escaped = false;
    for (int i = 0; i < (int)pair.length(); ++i) {
        char c = pair.charAt(i);
        if (escaped) {
            escaped = false;
            continue;
        }
        if (c == '\\' && quote != '\0') {
            escaped = true;
            continue;
        }
        if (c == '"' || c == '\'') {
            if (quote == '\0') quote = c;
            else if (quote == c) quote = '\0';
            continue;
        }
        if (quote == '\0' && (c == ':' || c == '=')) {
            return i;
        }
    }
    return -1;
}

// 按引号外的 ',' 分割键值对
String nextTopLevelPair(const String &src, int &pos) {
    char quote = '\0';
    bool escaped = false;
    int start = pos;
    while (pos < (int)src.length()) {
        char c = src.charAt(pos);
        if (escaped) {
            escaped = false;
            ++pos;
            continue;
        }
        if (c == '\\' && quote != '\0') {
            escaped = true;
            ++pos;
            continue;
        }
        if (c == '"' || c == '\'') {
            if (quote == '\0') quote = c;
            else if (quote == c) quote = '\0';
            ++pos;
            continue;
        }
        if (quote == '\0' && c == ',') {
            String out = src.substring(start, pos);
            ++pos;
            return out;
        }
        ++pos;
    }
    return src.substring(start);
}

// 在 CONFIG_FIELDS 表中查找数值字段并将输入值裁剪到合法区间后写入
bool applyNumericField(const String &key, const String &valRaw) {
    for (size_t i = 0; i < NUM_CONFIG_FIELDS; ++i) {
        const ConfigField &f = CONFIG_FIELDS[i];
        if (key == f.name || key == f.alias) {
            float num = valRaw.toFloat();
            float clamped = constrain(num, f.minVal, f.maxVal);
            if (f.type == FIELD_FLOAT) {
                *static_cast<float *>(f.ptr) = clamped;
            } else if (f.type == FIELD_INT) {
                *static_cast<int *>(f.ptr) = static_cast<int>(roundf(clamped));
            } else {
                *static_cast<unsigned long *>(f.ptr) = static_cast<unsigned long>(roundf(clamped));
            }
            return true;
        }
    }
    return false;
}

} // namespace

void configReset() {
    setDefaults();
}

bool configLoad() {
    Preferences prefs;
    if (!prefs.begin(NVS_NAMESPACE, false)) {
        return false;
    }

    for (size_t i = 0; i < NUM_CONFIG_FIELDS; ++i) {
        const ConfigField &f = CONFIG_FIELDS[i];
        if (!prefs.isKey(f.nvsKey)) {
            continue;
        }
        if (f.type == FIELD_FLOAT) {
            float v = prefs.getFloat(f.nvsKey, *static_cast<float *>(f.ptr));
            *static_cast<float *>(f.ptr) = constrain(v, f.minVal, f.maxVal);
        } else if (f.type == FIELD_INT) {
            int v = prefs.getInt(f.nvsKey, *static_cast<int *>(f.ptr));
            *static_cast<int *>(f.ptr) = static_cast<int>(constrain((float)v, f.minVal, f.maxVal));
        } else {
            unsigned long v = prefs.getULong(f.nvsKey, *static_cast<unsigned long *>(f.ptr));
            *static_cast<unsigned long *>(f.ptr) = static_cast<unsigned long>(constrain((float)v, f.minVal, f.maxVal));
        }
    }

    if (prefs.isKey("ssid")) {
        copySafeStr(gConfig.wifiSsid, sizeof(gConfig.wifiSsid), prefs.getString("ssid", ""));
    }
    if (prefs.isKey("pwd")) {
        copySafeStr(gConfig.wifiPassword, sizeof(gConfig.wifiPassword), prefs.getString("pwd", ""));
    }
    if (prefs.isKey("agent_ip")) {
        String ipStr = prefs.getString("agent_ip", gConfig.agentIp);
        IPAddress parsed;
        if (parsed.fromString(ipStr)) {
            copySafeStr(gConfig.agentIp, sizeof(gConfig.agentIp), ipStr);
        }
    }
    if (prefs.isKey("agent_port")) {
        uint32_t p = prefs.getUInt("agent_port", gConfig.agentPort);
        gConfig.agentPort = static_cast<uint16_t>(constrain((long)p, 1L, 65535L));
    }
    if (prefs.isKey("use_wifi")) {
        gConfig.useWifiTransport = prefs.getBool("use_wifi", gConfig.useWifiTransport);
    }

    if (prefs.isKey("top_view")) {
        gConfig.wheelLayout = prefs.getInt("top_view", gConfig.wheelLayout) ? 1 : 0;
    }

    prefs.end();
    syncDerived();
    return true;
}

bool configSave() {
    Preferences prefs;
    if (!prefs.begin(NVS_NAMESPACE, false)) {
        return false;
    }

    for (size_t i = 0; i < NUM_CONFIG_FIELDS; ++i) {
        const ConfigField &f = CONFIG_FIELDS[i];
        if (f.type == FIELD_FLOAT) {
            prefs.putFloat(f.nvsKey, *static_cast<float *>(f.ptr));
        } else if (f.type == FIELD_INT) {
            prefs.putInt(f.nvsKey, *static_cast<int *>(f.ptr));
        } else {
            prefs.putULong(f.nvsKey, *static_cast<unsigned long *>(f.ptr));
        }
    }

    prefs.putString("ssid", gConfig.wifiSsid);
    prefs.putString("pwd", gConfig.wifiPassword);
    prefs.putString("agent_ip", gConfig.agentIp);
    prefs.putUInt("agent_port", gConfig.agentPort);
    prefs.putInt("top_view", gConfig.wheelLayout);
    prefs.putBool("use_wifi", gConfig.useWifiTransport);

    prefs.end();
    return true;
}

void configInit() {
    setDefaults();
    configLoad();
}

bool configApply(const char *cmd, ConfigApplyResult *result) {
    ConfigApplyResult localRes;
    if (cmd == nullptr) {
        if (result != nullptr) *result = localRes;
        return false;
    }

    String s(cmd);
    s.trim();
    if (s.length() == 0) {
        if (result != nullptr) *result = localRes;
        return false;
    }

    String lower = s;
    lower.toLowerCase();
    if (lower == "get") {
        localRes.requestGet = true;
        if (result != nullptr) *result = localRes;
        return false;
    }
    if (lower == "reset") {
        bool prevWifi = gConfig.useWifiTransport;
        configReset();
        localRes.changed = true;
        localRes.requestGet = true;
        localRes.wifiChanged = true;
        localRes.transportChanged = (prevWifi != gConfig.useWifiTransport);
        if (result != nullptr) *result = localRes;
        return true;
    }
    if (lower == "save") {
        configSave();
        localRes.requestGet = true;
        if (result != nullptr) *result = localRes;
        return false;
    }
    if (lower == "load") {
        bool prevWifi = gConfig.useWifiTransport;
        bool ok = configLoad();
        localRes.changed = ok;
        localRes.requestGet = true;
        localRes.wifiChanged = ok;
        localRes.transportChanged = (prevWifi != gConfig.useWifiTransport);
        if (result != nullptr) *result = localRes;
        return ok;
    }

    if (s.startsWith("{") && s.endsWith("}")) {
        s = s.substring(1, s.length() - 1);
    }

    bool wantSave = false;
    int pos = 0;
    while (pos < (int)s.length()) {
        String pair = nextTopLevelPair(s, pos);
        int sep = findKeyValueSeparator(pair);
        if (sep == -1) {
            continue;
        }

        String key = cleanToken(pair.substring(0, sep));
        String val = cleanToken(pair.substring(sep + 1));
        String keyLower = key;
        keyLower.toLowerCase();

        if (keyLower == "reset" && isTruthy(val)) {
            bool prevWifi = gConfig.useWifiTransport;
            configReset();
            localRes.changed = true;
            localRes.wifiChanged = true;
            if (prevWifi != gConfig.useWifiTransport) localRes.transportChanged = true;
        } else if (keyLower == "load" && isTruthy(val)) {
            bool prevWifi = gConfig.useWifiTransport;
            if (configLoad()) {
                localRes.changed = true;
                localRes.wifiChanged = true;
                if (prevWifi != gConfig.useWifiTransport) localRes.transportChanged = true;
            }
        } else if (keyLower == "save" && isTruthy(val)) {
            wantSave = true;
        } else if (keyLower == "get" && isTruthy(val)) {
            localRes.requestGet = true;
        } else if (keyLower == "cmd") {
            String vLower = val;
            vLower.trim();
            vLower.toLowerCase();
            if (vLower == "reset") {
                bool prevWifi = gConfig.useWifiTransport;
                configReset();
                localRes.changed = true;
                localRes.wifiChanged = true;
                if (prevWifi != gConfig.useWifiTransport) localRes.transportChanged = true;
            } else if (vLower == "load") {
                bool prevWifi = gConfig.useWifiTransport;
                if (configLoad()) {
                    localRes.changed = true;
                    localRes.wifiChanged = true;
                    if (prevWifi != gConfig.useWifiTransport) localRes.transportChanged = true;
                }
            } else if (vLower == "save") {
                wantSave = true;
            } else if (vLower == "get") {
                localRes.requestGet = true;
            }
        } else if (keyLower == "ssid" || keyLower == "wifi_ssid") {
            copySafeStr(gConfig.wifiSsid, sizeof(gConfig.wifiSsid), val);
            localRes.changed = true;
            localRes.wifiChanged = true;
        } else if (keyLower == "password" || keyLower == "pwd" || keyLower == "psk" || keyLower == "wifi_password") {
            copySafeStr(gConfig.wifiPassword, sizeof(gConfig.wifiPassword), val);
            localRes.changed = true;
            localRes.wifiChanged = true;
        } else if (keyLower == "agent_ip") {
            String ipStr = val;
            ipStr.trim();
            IPAddress parsed;
            if (parsed.fromString(ipStr)) {
                bool ipDiff = (strcmp(gConfig.agentIp, ipStr.c_str()) != 0);
                copySafeStr(gConfig.agentIp, sizeof(gConfig.agentIp), ipStr);
                localRes.changed = true;
                if (ipDiff && gConfig.useWifiTransport) {
                    localRes.transportChanged = true;
                }
            }
        } else if (keyLower == "agent_port") {
            long port = val.toInt();
            if (port >= 1 && port <= 65535) {
                bool portDiff = (gConfig.agentPort != static_cast<uint16_t>(port));
                gConfig.agentPort = static_cast<uint16_t>(port);
                localRes.changed = true;
                if (portDiff && gConfig.useWifiTransport) {
                    localRes.transportChanged = true;
                }
            }
        } else if (keyLower == "transport") {
            String vLower = val;
            vLower.trim();
            vLower.toLowerCase();
            if (vLower == "wifi" || vLower == "udp") {
                if (!gConfig.useWifiTransport) localRes.transportChanged = true;
                gConfig.useWifiTransport = true;
                localRes.changed = true;
            } else if (vLower == "serial" || vLower == "uart") {
                if (gConfig.useWifiTransport) localRes.transportChanged = true;
                gConfig.useWifiTransport = false;
                localRes.changed = true;
            }
        } else if (keyLower == "use_wifi") {
            bool next = isTruthy(val);
            if (next || isFalsy(val)) {
                if (next != gConfig.useWifiTransport) localRes.transportChanged = true;
                gConfig.useWifiTransport = next;
                localRes.changed = true;
            }
        } else if (keyLower == "top_view") {
            String vLower = val;
            vLower.trim();
            vLower.toLowerCase();
            if (vLower == "o_ground" || vLower == "x_top" || vLower == "o" || vLower == "1") {
                gConfig.wheelLayout = 1;
                localRes.changed = true;
            } else if (vLower == "x_ground" || vLower == "o_top" || vLower == "x" || vLower == "0") {
                gConfig.wheelLayout = 0;
                localRes.changed = true;
            }
        } else if (keyLower == "mecanum" || keyLower == "wheel_layout") {
            String vLower = val;
            vLower.trim();
            vLower.toLowerCase();
            bool hasExplicitSign = (s.indexOf("lat_sign") != -1 || s.indexOf("lateral_sign") != -1 ||
                                    s.indexOf("yaw_sign") != -1 || s.indexOf("turn_sign") != -1);
            if (vLower == "o_ground" || vLower == "x_top" || vLower == "o" || vLower == "1") {
                gConfig.wheelLayout = 1;
                if (!hasExplicitSign) {
                    gConfig.latSign = 1;
                }
                localRes.changed = true;
            } else if (vLower == "x_ground" || vLower == "o_top" || vLower == "x" || vLower == "0") {
                gConfig.wheelLayout = 0;
                if (!hasExplicitSign) {
                    gConfig.latSign = -1;
                }
                localRes.changed = true;
            }
        } else if (applyNumericField(keyLower, val)) {
            localRes.changed = true;
        }
    }

    if (localRes.changed) {
        syncDerived();
        localRes.requestGet = true;
    }
    if (wantSave) {
        configSave();
        localRes.requestGet = true;
    }

    if (result != nullptr) {
        *result = localRes;
    }
    return localRes.changed;
}

size_t configToJson(char *buf, size_t bufSize) {
    if (buf == nullptr || bufSize == 0) {
        return 0;
    }

    int n = snprintf(
        buf, bufSize,
        "{\"ppr\":%.1f,\"deadzone\":%d,\"pid_ms\":%lu,\"max_rpm\":%.1f,\"key_rpm\":%.1f,"
        "\"wheel_d\":%.4f,\"lat_scale\":%.3f,\"radius\":%.3f,"
        "\"lat_sign\":%d,\"yaw_sign\":%d,\"yaw_kp\":%.2f,\"mecanum\":\"%s\","
        "\"inv_fl\":%d,\"inv_fr\":%d,\"inv_rl\":%d,\"inv_rr\":%d,"
        "\"enc_fl\":%d,\"enc_fr\":%d,\"enc_rl\":%d,\"enc_rr\":%d,"
        "\"kp\":%.3f,\"ki\":%.3f,\"kd\":%.3f,\"alpha\":%.2f,\"i_lim\":%.1f,"
        "\"info_ms\":%lu,\"status_ms\":%lu,\"cfg_ms\":%lu,\"wifi_ms\":%lu,"
        "\"ssid\":\"%s\",\"has_pwd\":%s,\"agent_ip\":\"%s\",\"agent_port\":%u,\"transport\":\"%s\"}",
        gConfig.pulsesPerRev,
        gConfig.pwmDeadzone,
        gConfig.pidIntervalMs,
        gConfig.maxRpm,
        gConfig.keyRpm,
        gConfig.wheelDiameter,
        gConfig.lateralScale,
        gConfig.robotRadius,
        gConfig.latSign,
        gConfig.yawSign,
        gConfig.yawKp,
        (gConfig.wheelLayout != 0) ? "x_top" : "o_top",
        gConfig.invFl,
        gConfig.invFr,
        gConfig.invRl,
        gConfig.invRr,
        gConfig.encFl,
        gConfig.encFr,
        gConfig.encRl,
        gConfig.encRr,
        gConfig.kp,
        gConfig.ki,
        gConfig.kd,
        gConfig.rpmFilterAlpha,
        gConfig.integralLimit,
        gConfig.infoPubIntervalMs,
        gConfig.statusPubIntervalMs,
        gConfig.configPubIntervalMs,
        gConfig.wifiPubIntervalMs,
        gConfig.wifiSsid,
        (gConfig.wifiPassword[0] != '\0') ? "true" : "false",
        gConfig.agentIp,
        static_cast<unsigned int>(gConfig.agentPort),
        gConfig.useWifiTransport ? "wifi" : "serial"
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
