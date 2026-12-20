#include "ros_comm.h"

#include <WiFi.h>
#include <WiFiUdp.h>
#include <micro_ros_platformio.h>
#include <rcl/rcl.h>
#include <rclc/rclc.h>
#include <rclc/executor.h>
#include <rmw_microros/rmw_microros.h>
#include <uxr/client/util/time.h>

#include <geometry_msgs/msg/twist.h>
#include <std_msgs/msg/float32_multi_array.h>
#include <std_msgs/msg/string.h>

#include "config.h"
#include "motor_control.h"
#include "wifi_manager.h"

namespace {

constexpr const char *NODE_NAME = "esp32s3_car_node";
constexpr unsigned long PING_WAIT_INTERVAL_MS = 500;
constexpr unsigned long PING_CONN_INTERVAL_MS = 2000;
constexpr uint8_t MAX_PING_FAILS = 3;

constexpr int BOOT_BUTTON_PIN = 0; // ESP32-S3 DevKitC-1 BOOT 按键 (低电平有效)
constexpr unsigned long BOOT_HOLD_RESET_MS = 3000;
constexpr uint8_t XRCE_FRAME_START_BYTE = 0x7E;

enum AgentState {
  WAITING_AGENT,
  AGENT_AVAILABLE,
  AGENT_CONNECTED,
  AGENT_DISCONNECTED
};

struct AgentLocator {
  IPAddress address;
  uint16_t port;
};

AgentState agentState = WAITING_AGENT;
bool activeWifiTransport = false;
bool pendingTransportSwitch = false;
uint8_t probeCycle = 0;

unsigned long lastInfoPub = 0;
unsigned long lastStatusPub = 0;
unsigned long lastConfigPub = 0;
unsigned long lastWifiPub = 0;
unsigned long lastPingCheck = 0;
uint8_t pingFailCount = 0;

unsigned long bootPressedSince = 0;
bool bootResetHandled = false;

WiFiUDP udpClient;
AgentLocator agentLocator;

// ==================== 自定义双传输层 (Serial / Wi-Fi UDP) ====================
extern "C" {

// 打开串口自定义传输（Arduino Serial 已在 setup 中打开，直接返回成功）
bool serialTransportOpen(struct uxrCustomTransport *transport) {
  (void)transport;
  return true;
}

// 关闭串口自定义传输
bool serialTransportClose(struct uxrCustomTransport *transport) {
  (void)transport;
  return true;
}

// 通过串口 Stream 发送 XRCE-DDS 数据帧
size_t serialTransportWrite(struct uxrCustomTransport *transport, const uint8_t *buf, size_t len, uint8_t *errcode) {
  (void)errcode;
  Stream *stream = static_cast<Stream *>(transport->args);
  return stream->write(buf, len);
}

// 在指定超时时间内从串口 Stream 读取 XRCE-DDS 数据
size_t serialTransportRead(struct uxrCustomTransport *transport, uint8_t *buf, size_t len, int timeout, uint8_t *errcode) {
  (void)errcode;
  Stream *stream = static_cast<Stream *>(transport->args);
  stream->setTimeout(timeout);
  return stream->readBytes(reinterpret_cast<char *>(buf), len);
}

// 打开 Wi-Fi UDP 传输并绑定本地 Agent 端口
bool wifiTransportOpen(struct uxrCustomTransport *transport) {
  AgentLocator *locator = static_cast<AgentLocator *>(transport->args);
  udpClient.stop();
  return udpClient.begin(locator->port) != 0;
}

// 关闭 Wi-Fi UDP 传输并释放 UDP Socket
bool wifiTransportClose(struct uxrCustomTransport *transport) {
  (void)transport;
  udpClient.stop();
  return true;
}

// 将 XRCE-DDS 数据包通过 UDP 发送至上位机 Agent 地址和端口
size_t wifiTransportWrite(struct uxrCustomTransport *transport, const uint8_t *buf, size_t len, uint8_t *errcode) {
  (void)errcode;
  AgentLocator *locator = static_cast<AgentLocator *>(transport->args);
  size_t sent = 0;
  if (udpClient.beginPacket(locator->address, locator->port) == 1) {
    sent = udpClient.write(buf, len);
    sent = (udpClient.endPacket() == 1) ? sent : 0;
  }
  return sent;
}

// 在指定超时时间内轮询并读取 UDP 接收缓冲区中的 XRCE-DDS 数据包
size_t wifiTransportRead(struct uxrCustomTransport *transport, uint8_t *buf, size_t len, int timeout, uint8_t *errcode) {
  (void)transport;
  (void)errcode;

  int64_t startTime = uxr_millis();
  if (udpClient.available() == 0) {
    while (udpClient.parsePacket() == 0) {
      if ((uxr_millis() - startTime) >= static_cast<int64_t>(timeout)) {
        break;
      }
      delay(1);
    }
  }

  int available = udpClient.available();
  if (available <= 0) {
    return 0;
  }
  int readBytes = udpClient.read(buf, len);
  return (readBytes > 0) ? static_cast<size_t>(readBytes) : 0;
}

} // extern "C"

// 根据 useWifi 选择并注册 micro-ROS 自定义传输回调（Wi-Fi UDP 或 Serial）
void applyTransport(bool useWifi) {
  activeWifiTransport = useWifi;
  if (useWifi) {
    IPAddress parsed;
    if (!parsed.fromString(gConfig.agentIp)) {
      parsed = IPAddress(192, 168, 1, 100);
    }
    agentLocator.address = parsed;
    agentLocator.port = gConfig.agentPort;

    rmw_uros_set_custom_transport(
      MICROROS_TRANSPORTS_PACKET_MODE,
      &agentLocator,
      wifiTransportOpen,
      wifiTransportClose,
      wifiTransportWrite,
      wifiTransportRead
    );
  } else {
    rmw_uros_set_custom_transport(
      MICROROS_TRANSPORTS_FRAMING_MODE,
      &Serial,
      serialTransportOpen,
      serialTransportClose,
      serialTransportWrite,
      serialTransportRead
    );
  }
}

// ==================== micro-ROS 实体与消息 ====================
// 核心运行时上下文与调度器
rclc_support_t support;       // rclc 支持上下文（管理 rcl_context 与初始化选项）
rcl_allocator_t allocator;    // micro-ROS 内存分配器
rcl_node_t node;              // ROS 2 节点句柄（esp32s3_car_node）
rclc_executor_t executor;     // rclc 执行器，负责轮询并触发订阅回调

// 订阅者句柄（上限受 RMW_UXRCE_MAX_SUBSCRIPTIONS = 5 限制）
rcl_subscription_t cmdVelSub;    // /cmd_vel：标准 Twist 速度控制指令
rcl_subscription_t wheelCmdSub;  // /wheel_cmd：四轮目标转速指令 [FL, FR, RL, RR]
rcl_subscription_t motorCmdSub;  // /motor_cmd：文本/JSON/按键控制指令
rcl_subscription_t configSetSub; // /config_set：运行时参数配置与 NVS 操作指令
rcl_subscription_t wifiSetSub;   // /wifi_set：Wi-Fi SSID/密码/Agent 与传输切换指令

// 发布者句柄
rcl_publisher_t motorInfoPub;   // /motor_info：12 路浮点遥测（当前RPM/目标RPM/里程）
rcl_publisher_t motorStatusPub; // /motor_status：可读文本格式的电机运行状态
rcl_publisher_t configInfoPub;  // /config_info：当前全部 RobotConfig 参数（JSON）
rcl_publisher_t wifiStatusPub;  // /wifi_status：Wi-Fi 连接与传输链路状态（JSON）

// 订阅消息接收结构体（动态数组/字符串成员需在 initMessageBuffers 中绑定静态缓冲区）
geometry_msgs__msg__Twist cmdVelMsg;             // /cmd_vel 接收消息
std_msgs__msg__Float32MultiArray wheelCmdMsg;    // /wheel_cmd 接收消息
std_msgs__msg__String motorCmdMsg;               // /motor_cmd 接收消息
std_msgs__msg__String configSetMsg;              // /config_set 接收消息
std_msgs__msg__String wifiSetMsg;                // /wifi_set 接收消息

// 发布消息发送结构体
std_msgs__msg__Float32MultiArray motorInfoMsg;   // /motor_info 发送消息
std_msgs__msg__String motorStatusMsg;            // /motor_status 发送消息
std_msgs__msg__String configInfoMsg;             // /config_info 发送消息
std_msgs__msg__String wifiStatusMsg;             // /wifi_status 发送消息

float wheelCmdBuf[8] = {0};
char motorCmdBuf[128] = {0};
char configSetBuf[512] = {0};
char wifiSetBuf[256] = {0};

float motorInfoBuf[12] = {0};
char motorStatusBuf[128] = {0};
char configInfoBuf[640] = {0};
char wifiStatusBuf[320] = {0};

// 将静态收发缓冲区绑定到各 ROS 2 消息结构体，避免运行期动态内存分配
void initMessageBuffers() {
  memset(&cmdVelMsg, 0, sizeof(cmdVelMsg));

  memset(&wheelCmdMsg, 0, sizeof(wheelCmdMsg));
  wheelCmdMsg.data.data = wheelCmdBuf;
  wheelCmdMsg.data.size = 0;
  wheelCmdMsg.data.capacity = sizeof(wheelCmdBuf) / sizeof(wheelCmdBuf[0]);

  memset(&motorCmdMsg, 0, sizeof(motorCmdMsg));
  motorCmdMsg.data.data = motorCmdBuf;
  motorCmdMsg.data.size = 0;
  motorCmdMsg.data.capacity = sizeof(motorCmdBuf);

  memset(&configSetMsg, 0, sizeof(configSetMsg));
  configSetMsg.data.data = configSetBuf;
  configSetMsg.data.size = 0;
  configSetMsg.data.capacity = sizeof(configSetBuf);

  memset(&wifiSetMsg, 0, sizeof(wifiSetMsg));
  wifiSetMsg.data.data = wifiSetBuf;
  wifiSetMsg.data.size = 0;
  wifiSetMsg.data.capacity = sizeof(wifiSetBuf);

  memset(&motorInfoMsg, 0, sizeof(motorInfoMsg));
  motorInfoMsg.data.data = motorInfoBuf;
  motorInfoMsg.data.size = 12;
  motorInfoMsg.data.capacity = sizeof(motorInfoBuf) / sizeof(motorInfoBuf[0]);

  memset(&motorStatusMsg, 0, sizeof(motorStatusMsg));
  motorStatusMsg.data.data = motorStatusBuf;
  motorStatusMsg.data.size = 0;
  motorStatusMsg.data.capacity = sizeof(motorStatusBuf);

  memset(&configInfoMsg, 0, sizeof(configInfoMsg));
  configInfoMsg.data.data = configInfoBuf;
  configInfoMsg.data.size = 0;
  configInfoMsg.data.capacity = sizeof(configInfoBuf);

  memset(&wifiStatusMsg, 0, sizeof(wifiStatusMsg));
  wifiStatusMsg.data.data = wifiStatusBuf;
  wifiStatusMsg.data.size = 0;
  wifiStatusMsg.data.capacity = sizeof(wifiStatusBuf);
}

// ==================== 发布函数 ====================
// 打包四轮当前转速、目标转速与累计里程并发布到 /motor_info
void publishMotorInfo() {
  motorInfoBuf[0] = mFL.currentRPM;
  motorInfoBuf[1] = mFR.currentRPM;
  motorInfoBuf[2] = mRL.currentRPM;
  motorInfoBuf[3] = mRR.currentRPM;

  motorInfoBuf[4] = mFL.targetRPM;
  motorInfoBuf[5] = mFR.targetRPM;
  motorInfoBuf[6] = mRL.targetRPM;
  motorInfoBuf[7] = mRR.targetRPM;

  motorInfoBuf[8]  = mFL.dist();
  motorInfoBuf[9]  = mFR.dist();
  motorInfoBuf[10] = mRL.dist();
  motorInfoBuf[11] = mRR.dist();

  motorInfoMsg.data.size = 12;
  rcl_ret_t rc = rcl_publish(&motorInfoPub, &motorInfoMsg, NULL);
  (void)rc;
}

// 格式化四轮状态与任务标志字符串并发布到 /motor_status
void publishMotorStatus() {
  int n = snprintf(
    motorStatusBuf, sizeof(motorStatusBuf),
    "FL:%.1f/%.1f FR:%.1f/%.1f RL:%.1f/%.1f RR:%.1f/%.1f Task:%d",
    mFL.currentRPM, mFL.targetRPM,
    mFR.currentRPM, mFR.targetRPM,
    mRL.currentRPM, mRL.targetRPM,
    mRR.currentRPM, mRR.targetRPM,
    taskActive ? 1 : 0
  );
  if (n < 0) return;
  size_t len = static_cast<size_t>(n);
  if (len >= sizeof(motorStatusBuf)) len = sizeof(motorStatusBuf) - 1;
  motorStatusMsg.data.size = len;
  rcl_ret_t rc = rcl_publish(&motorStatusPub, &motorStatusMsg, NULL);
  (void)rc;
}

// 序列化当前配置 JSON 并发布到 /config_info
void publishConfigInfo() {
  size_t len = configToJson(configInfoBuf, sizeof(configInfoBuf));
  configInfoMsg.data.size = len;
  rcl_ret_t rc = rcl_publish(&configInfoPub, &configInfoMsg, NULL);
  (void)rc;
}

// 序列化当前 Wi-Fi 与传输状态 JSON 并发布到 /wifi_status
void publishWifiStatus() {
  size_t len = wifiStatusToJson(
    wifiStatusBuf,
    sizeof(wifiStatusBuf),
    agentState == AGENT_CONNECTED,
    activeWifiTransport
  );
  wifiStatusMsg.data.size = len;
  rcl_ret_t rc = rcl_publish(&wifiStatusPub, &wifiStatusMsg, NULL);
  (void)rc;
}

// ==================== 订阅回调 ====================
// /cmd_vel 订阅回调：将 Twist 线速度与角速度转换为全向轮控制指令
void cmdVelCallback(const void *msgin) {
  const auto *msg = static_cast<const geometry_msgs__msg__Twist *>(msgin);
  moveTwist((float)msg->linear.x, (float)msg->linear.y, (float)msg->angular.z);
}

// /wheel_cmd 订阅回调：直接设定四轮目标 RPM（需至少包含 4 个浮点值）
void wheelCmdCallback(const void *msgin) {
  const auto *msg = static_cast<const std_msgs__msg__Float32MultiArray *>(msgin);
  if (msg->data.size >= 4) {
    taskActive = false;
    setWheels(msg->data.data[0], msg->data.data[1], msg->data.data[2], msg->data.data[3]);
  }
}

// /motor_cmd 订阅回调：截断并补 '\0' 后交由 parseCmd 解析文本指令
void motorCmdCallback(const void *msgin) {
  const auto *msg = static_cast<const std_msgs__msg__String *>(msgin);
  size_t len = msg->data.size;
  if (len >= sizeof(motorCmdBuf)) {
    len = sizeof(motorCmdBuf) - 1;
  }
  motorCmdBuf[len] = '\0';
  parseCmd(String(motorCmdBuf));
}

// 根据配置应用结果执行 Wi-Fi 重连、状态回发及传输方式切换标记
void handleConfigResult(const ConfigApplyResult &res) {
  if (res.wifiChanged) {
    if (gConfig.wifiSsid[0] != '\0') {
      wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword);
    } else {
      wifiDisconnect();
    }
  }
  if (res.changed || res.requestGet) {
    publishConfigInfo();
    lastConfigPub = millis();
  }
  if (res.wifiChanged || res.transportChanged || res.requestGet) {
    publishWifiStatus();
    lastWifiPub = millis();
  }
  if (res.transportChanged || (gConfig.useWifiTransport != activeWifiTransport && res.changed)) {
    // 若当前处于串口回退模式而用户仅修改了 SSID/密码，保持串口不断线以便继续观察 /wifi_status；
    // 只有当明确要求切换传输方式或修改了目标传输参数时才切换
    if (res.transportChanged) {
      pendingTransportSwitch = true;
    }
  }
}

// /config_set 订阅回调：解析并应用配置变更，并按需触发传输切换
void configSetCallback(const void *msgin) {
  const auto *msg = static_cast<const std_msgs__msg__String *>(msgin);
  size_t len = msg->data.size;
  if (len >= sizeof(configSetBuf)) {
    len = sizeof(configSetBuf) - 1;
  }
  configSetBuf[len] = '\0';

  bool prevUseWifi = gConfig.useWifiTransport;
  ConfigApplyResult res;
  configApply(configSetBuf, &res);
  // 若配置要求使用 wifi 且当前正处于串口回退模式，且指令中显式包含了 transport/use_wifi，也应允许立即切回 Wi-Fi
  if (!res.transportChanged && gConfig.useWifiTransport != activeWifiTransport &&
      prevUseWifi == gConfig.useWifiTransport &&
      (strstr(configSetBuf, "transport") != nullptr || strstr(configSetBuf, "use_wifi") != nullptr)) {
    res.transportChanged = true;
  }
  handleConfigResult(res);
}

// /wifi_set 订阅回调：处理 Wi-Fi 快捷指令（status/connect/disconnect/wifi/serial）或参数配置
void wifiSetCallback(const void *msgin) {
  const auto *msg = static_cast<const std_msgs__msg__String *>(msgin);
  size_t len = msg->data.size;
  if (len >= sizeof(wifiSetBuf)) {
    len = sizeof(wifiSetBuf) - 1;
  }
  wifiSetBuf[len] = '\0';

  String s(wifiSetBuf);
  s.trim();
  String lower = s;
  lower.toLowerCase();

  if (lower == "status" || lower == "get") {
    publishWifiStatus();
    lastWifiPub = millis();
    return;
  }
  if (lower == "connect") {
    wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword);
    publishWifiStatus();
    lastWifiPub = millis();
    return;
  }
  if (lower == "disconnect") {
    wifiDisconnect();
    publishWifiStatus();
    lastWifiPub = millis();
    if (activeWifiTransport) {
      pendingTransportSwitch = true;
    }
    return;
  }
  if (lower == "wifi" || lower == "serial") {
    bool nextWifi = (lower == "wifi");
    bool changed = (gConfig.useWifiTransport != nextWifi);
    gConfig.useWifiTransport = nextWifi;
    if (changed) {
      configSave();
    }
    if (nextWifi != activeWifiTransport) {
      pendingTransportSwitch = true;
    }
    publishConfigInfo();
    publishWifiStatus();
    lastConfigPub = millis();
    lastWifiPub = millis();
    return;
  }

  ConfigApplyResult res;
  configApply(wifiSetBuf, &res);
  if (!res.transportChanged && gConfig.useWifiTransport != activeWifiTransport &&
      (strstr(wifiSetBuf, "transport") != nullptr || strstr(wifiSetBuf, "use_wifi") != nullptr)) {
    res.transportChanged = true;
  }
  // 通过 /wifi_set 修改传输方式时若未显式写 "save":false，也同步持久化到 NVS，防止断电重启后回退到串口模式
  if (res.transportChanged && strstr(wifiSetBuf, "save") == nullptr) {
    configSave();
  }
  handleConfigResult(res);
}

// ==================== micro-ROS 生命周期管理 ====================
// 销毁所有 micro-ROS 订阅者、发布者、执行器、节点与支持上下文
void destroyEntities() {
  if (rcl_context_is_valid(&support.context)) {
    rmw_context_t *rmw_context = rcl_context_get_rmw_context(&support.context);
    if (rmw_context != NULL) {
      (void)rmw_uros_set_context_entity_destroy_session_timeout(rmw_context, 0);
    }
  }

  rcl_ret_t rc = RCL_RET_OK;
  rc = rcl_subscription_fini(&cmdVelSub, &node);
  rc = rcl_subscription_fini(&wheelCmdSub, &node);
  rc = rcl_subscription_fini(&motorCmdSub, &node);
  rc = rcl_subscription_fini(&configSetSub, &node);
  rc = rcl_subscription_fini(&wifiSetSub, &node);
  rc = rcl_publisher_fini(&motorInfoPub, &node);
  rc = rcl_publisher_fini(&motorStatusPub, &node);
  rc = rcl_publisher_fini(&configInfoPub, &node);
  rc = rcl_publisher_fini(&wifiStatusPub, &node);
  rc = rclc_executor_fini(&executor);
  rc = rcl_node_fini(&node);
  rc = rclc_support_fini(&support);
  (void)rc;
}

// 初始化 micro-ROS 支持上下文、节点、发布者、订阅者与执行器
bool createEntities() {
  allocator = rcl_get_default_allocator();
  memset(&support, 0, sizeof(support));
  node = rcl_get_zero_initialized_node();
  executor = rclc_executor_get_zero_initialized_executor();
  cmdVelSub = rcl_get_zero_initialized_subscription();
  wheelCmdSub = rcl_get_zero_initialized_subscription();
  motorCmdSub = rcl_get_zero_initialized_subscription();
  configSetSub = rcl_get_zero_initialized_subscription();
  wifiSetSub = rcl_get_zero_initialized_subscription();
  motorInfoPub = rcl_get_zero_initialized_publisher();
  motorStatusPub = rcl_get_zero_initialized_publisher();
  configInfoPub = rcl_get_zero_initialized_publisher();
  wifiStatusPub = rcl_get_zero_initialized_publisher();

  if (rclc_support_init(&support, 0, NULL, &allocator) != RCL_RET_OK) {
    return false;
  }
  if (rclc_node_init_default(&node, NODE_NAME, "", &support) != RCL_RET_OK) {
    return false;
  }

  if (rclc_publisher_init_default(
        &motorInfoPub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, Float32MultiArray),
        "motor_info") != RCL_RET_OK) {
    return false;
  }
  if (rclc_publisher_init_default(
        &motorStatusPub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String),
        "motor_status") != RCL_RET_OK) {
    return false;
  }
  if (rclc_publisher_init_default(
        &configInfoPub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String),
        "config_info") != RCL_RET_OK) {
    return false;
  }
  if (rclc_publisher_init_default(
        &wifiStatusPub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String),
        "wifi_status") != RCL_RET_OK) {
    return false;
  }

  if (rclc_subscription_init_default(
        &cmdVelSub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(geometry_msgs, msg, Twist),
        "cmd_vel") != RCL_RET_OK) {
    return false;
  }
  if (rclc_subscription_init_default(
        &wheelCmdSub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, Float32MultiArray),
        "wheel_cmd") != RCL_RET_OK) {
    return false;
  }
  if (rclc_subscription_init_default(
        &motorCmdSub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String),
        "motor_cmd") != RCL_RET_OK) {
    return false;
  }
  if (rclc_subscription_init_default(
        &configSetSub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String),
        "config_set") != RCL_RET_OK) {
    return false;
  }
  if (rclc_subscription_init_default(
        &wifiSetSub, &node,
        ROSIDL_GET_MSG_TYPE_SUPPORT(std_msgs, msg, String),
        "wifi_set") != RCL_RET_OK) {
    return false;
  }

  if (rclc_executor_init(&executor, &support.context, 5, &allocator) != RCL_RET_OK) {
    return false;
  }
  if (rclc_executor_add_subscription(
        &executor, &cmdVelSub, &cmdVelMsg, &cmdVelCallback, ON_NEW_DATA) != RCL_RET_OK) {
    return false;
  }
  if (rclc_executor_add_subscription(
        &executor, &wheelCmdSub, &wheelCmdMsg, &wheelCmdCallback, ON_NEW_DATA) != RCL_RET_OK) {
    return false;
  }
  if (rclc_executor_add_subscription(
        &executor, &motorCmdSub, &motorCmdMsg, &motorCmdCallback, ON_NEW_DATA) != RCL_RET_OK) {
    return false;
  }
  if (rclc_executor_add_subscription(
        &executor, &configSetSub, &configSetMsg, &configSetCallback, ON_NEW_DATA) != RCL_RET_OK) {
    return false;
  }
  if (rclc_executor_add_subscription(
        &executor, &wifiSetSub, &wifiSetMsg, &wifiSetCallback, ON_NEW_DATA) != RCL_RET_OK) {
    return false;
  }

  return true;
}

// ==================== 故障恢复辅助 ====================
// 1) 未连接时，若串口收到非 XRCE 帧 (0x7E) 的纯文本指令 "serial" / "reset"
void checkSerialTextRecovery(unsigned long now) {
  if (agentState == AGENT_CONNECTED || !Serial.available()) {
    return;
  }
  if (Serial.peek() == XRCE_FRAME_START_BYTE) {
    return;
  }

  String serialCmd = Serial.readStringUntil('\n');
  serialCmd.trim();
  serialCmd.toLowerCase();
  if (serialCmd == "serial") {
    gConfig.useWifiTransport = false;
    configSave();
    applyTransport(false);
    agentState = WAITING_AGENT;
    lastPingCheck = now;
  } else if (serialCmd == "reset") {
    configReset();
    configSave();
    wifiDisconnect();
    applyTransport(false);
    agentState = WAITING_AGENT;
    lastPingCheck = now;
  }
}

// 2) 长按开发板 BOOT 键 (GPIO 0) 3 秒恢复默认配置并切回串口模式
void checkBootRecoveryButton(unsigned long now) {
  if (digitalRead(BOOT_BUTTON_PIN) == LOW) {
    if (bootPressedSince == 0) {
      bootPressedSince = now;
    } else if (!bootResetHandled && (now - bootPressedSince >= BOOT_HOLD_RESET_MS)) {
      bootResetHandled = true;
      stopAll();
      if (agentState == AGENT_CONNECTED) {
        destroyEntities();
      }
      configReset();
      configSave();
      wifiDisconnect();
      applyTransport(false);
      agentState = WAITING_AGENT;
      lastPingCheck = now;
    }
  } else {
    bootPressedSince = 0;
    bootResetHandled = false;
  }
}

// 在等待连接阶段探测 Agent（Wi-Fi 模式下优先探测 UDP，并按周期轮询串口兜底）
bool probeAgentOnWaiting(unsigned long now) {
  if (!gConfig.useWifiTransport) {
    applyTransport(false);
    return (rmw_uros_ping_agent(50, 1) == RMW_RET_OK);
  }

  // Wi-Fi 传输模式下：
  // 1) Wi-Fi 已连网时连续优先探测 Wi-Fi UDP（每 8 轮探测 1 次串口兜底），并放宽超时以应对首包 ARP 解析
  if (wifiIsConnected()) {
    bool trySerial = ((probeCycle++ % 8) == 7);
    if (!trySerial) {
      applyTransport(true);
      return (rmw_uros_ping_agent(400, 3) == RMW_RET_OK);
    }
    checkSerialTextRecovery(now);
    applyTransport(false);
    return (rmw_uros_ping_agent(50, 1) == RMW_RET_OK);
  }

  // 2) Wi-Fi 尚未连网时仅每 4 轮探测 1 次串口兜底，避免未接 USB 串口时频繁阻塞或干扰传输层状态
  checkSerialTextRecovery(now);
  if ((probeCycle++ % 4) == 0) {
    applyTransport(false);
    return (rmw_uros_ping_agent(50, 1) == RMW_RET_OK);
  }
  return false;
}

} // namespace

void rosInit() {
  pinMode(BOOT_BUTTON_PIN, INPUT_PULLUP);
  initMessageBuffers();
  applyTransport(gConfig.useWifiTransport);
  delay(500);
  agentState = WAITING_AGENT;
  probeCycle = 0;
  lastPingCheck = millis();
}

void rosSpin() {
  bool wifiStateChanged = wifiUpdate();
  unsigned long now = millis();

  checkBootRecoveryButton(now);

  // Wi-Fi 刚连上时立即重置探测周期并触发 Wi-Fi UDP 首轮探测
  if (wifiStateChanged && wifiIsConnected() && agentState == WAITING_AGENT && gConfig.useWifiTransport) {
    probeCycle = 0;
    lastPingCheck = now - PING_WAIT_INTERVAL_MS;
  }

  // 仅当当前激活传输确实是 Wi-Fi 且 Wi-Fi 断线时，安全停机并等待恢复
  if (activeWifiTransport && !wifiIsConnected()) {
    if (agentState == AGENT_CONNECTED) {
      stopAll();
      destroyEntities();
      probeCycle = 0;
      agentState = WAITING_AGENT;
    }
  }

  switch (agentState) {
    case WAITING_AGENT:
      checkSerialTextRecovery(now);
      if (now - lastPingCheck >= PING_WAIT_INTERVAL_MS) {
        lastPingCheck = now;
        if (probeAgentOnWaiting(now)) {
          agentState = AGENT_AVAILABLE;
        }
      }
      break;

    case AGENT_AVAILABLE:
      if (createEntities()) {
        pingFailCount = 0;
        lastPingCheck = now;
        lastInfoPub = now;
        lastStatusPub = now;
        lastConfigPub = now;
        lastWifiPub = now;
        agentState = AGENT_CONNECTED;
        publishConfigInfo();
        publishWifiStatus();
      } else {
        destroyEntities();
        agentState = WAITING_AGENT;
      }
      break;

    case AGENT_CONNECTED:
      rclc_executor_spin_some(&executor, RCL_MS_TO_NS(5));

      if (pendingTransportSwitch) {
        pendingTransportSwitch = false;
        stopAll();
        destroyEntities();
        applyTransport(gConfig.useWifiTransport);
        probeCycle = 0;
        agentState = WAITING_AGENT;
        lastPingCheck = now - PING_WAIT_INTERVAL_MS;
        break;
      }

      if (now - lastInfoPub >= gConfig.infoPubIntervalMs) {
        lastInfoPub = now;
        publishMotorInfo();
      }
      if (now - lastStatusPub >= gConfig.statusPubIntervalMs) {
        lastStatusPub = now;
        publishMotorStatus();
      }
      if (gConfig.configPubIntervalMs > 0 && (now - lastConfigPub >= gConfig.configPubIntervalMs)) {
        lastConfigPub = now;
        publishConfigInfo();
      }
      if (wifiStateChanged ||
          (gConfig.wifiPubIntervalMs > 0 && (now - lastWifiPub >= gConfig.wifiPubIntervalMs))) {
        lastWifiPub = now;
        publishWifiStatus();
      }
      if (now - lastPingCheck >= PING_CONN_INTERVAL_MS) {
        lastPingCheck = now;
        int pingTimeout = activeWifiTransport ? 300 : 50;
        uint8_t pingAttempts = activeWifiTransport ? 2 : 1;
        if (rmw_uros_ping_agent(pingTimeout, pingAttempts) == RMW_RET_OK) {
          pingFailCount = 0;
        } else if (++pingFailCount >= MAX_PING_FAILS) {
          agentState = AGENT_DISCONNECTED;
        }
      }
      break;

    case AGENT_DISCONNECTED:
      stopAll();
      destroyEntities();
      applyTransport(gConfig.useWifiTransport);
      probeCycle = 0;
      agentState = WAITING_AGENT;
      break;
  }
}

bool rosIsConnected() {
  return agentState == AGENT_CONNECTED;
}

void rosPublishConfig() {
  if (agentState == AGENT_CONNECTED) {
    publishConfigInfo();
    lastConfigPub = millis();
  }
}

void rosPublishWifiStatus() {
  if (agentState == AGENT_CONNECTED) {
    publishWifiStatus();
    lastWifiPub = millis();
  }
}
