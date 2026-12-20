#ifndef CONFIG_H
#define CONFIG_H

#include <Arduino.h>
#include <stddef.h>
#include <stdint.h>

// ==================== 1. 运行时可调参数结构体 ====================
struct RobotConfig {
    // 编码器与电机驱动参数
    float pulsesPerRev;
    int pwmDeadzone;
    unsigned long pidIntervalMs;
    float maxRpm;
    float keyRpm;

    // 麦轮运动学与航向稳定参数
    float wheelDiameter;
    float wheelCircum; // 派生值: PI * wheelDiameter
    float lateralScale;
    float robotRadius;
    int wheelLayout;   // 0: o_top (FL=/ FR=\ RL=\ RR=/), 1: x_top (FL=\ FR=/ RL=/ RR=\)
    int latSign;       // -1: 俯视O型(触地X型), +1: 俯视X型(触地O型)
    int yawSign;       // +1 或 -1: 转向力矩方向
    float yawKp;       // 平移/位移任务的航向保持闭环增益 (0=关闭，确认四轮编码器正常后再开启)

    // 四轮电机与编码器极性 (0=正常, 1=反向; enc* 仅额外反转编码器方向)
    int invFl, invFr, invRl, invRr;
    int encFl, encFr, encRl, encRr;

    // PID 参数
    float kp;
    float ki;
    float kd;
    float rpmFilterAlpha;
    float integralLimit;

    // micro-ROS 发布频率周期 (ms)
    unsigned long infoPubIntervalMs;
    unsigned long statusPubIntervalMs;
    unsigned long configPubIntervalMs; // 0 表示仅在变更或主动请求时发布
    unsigned long wifiPubIntervalMs;     // 0 表示仅在变更或主动请求时发布

    // Wi-Fi 与传输方式配置
    char wifiSsid[33];
    char wifiPassword[65];
    char agentIp[16];
    uint16_t agentPort;
    bool useWifiTransport; // false = serial, true = wifi (UDP)
};

struct ConfigApplyResult {
    bool changed = false;
    bool requestGet = false;
    bool wifiChanged = false;
    bool transportChanged = false;
};

extern RobotConfig gConfig;

// ==================== 2. 配置管理接口 ====================
// 初始化全局配置：写入默认值并从 ESP32 NVS 加载已保存的配置
void configInit();
// 将内存中的全局配置恢复为出厂默认值（不自动写入 Flash）
void configReset();
// 从 ESP32 NVS Flash 加载配置到 gConfig，返回是否成功打开命名空间
bool configLoad();
// 将当前 gConfig 持久化保存到 ESP32 NVS Flash
bool configSave();

// 解析并应用配置更新（支持 JSON 或 key=value 列表以及 save/reset/load/get 命令），通过 result 返回变更细节
bool configApply(const char *cmd, ConfigApplyResult *result = nullptr);

// 序列化当前全部配置为紧凑 JSON 字符串（密码仅输出 has_pwd 标志），返回写入长度
size_t configToJson(char *buf, size_t bufSize);

#endif // CONFIG_H
