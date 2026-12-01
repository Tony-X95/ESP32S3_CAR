import {
  configApply,
  configReset,
  configSave,
  configToJson,
  gConfig,
  type ConfigApplyResult,
} from './config';
import {
  mFL,
  mFR,
  mRL,
  mRR,
  moveTwist,
  parseCmd,
  setWheels,
  stopAll,
  taskState,
} from './motorControl';

export type AgentState =
  | 'WAITING_AGENT'
  | 'AGENT_AVAILABLE'
  | 'AGENT_CONNECTED'
  | 'AGENT_DISCONNECTED';

export type WifiStatusCode =
  | 'IDLE'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'DISCONNECTED'
  | 'NO_SSID';

export interface RosTopicEvent {
  id: number;
  timeMs: number;
  direction: 'PUB' | 'SUB' | 'SYS';
  topic: string;
  type: string;
  payload: string;
}

export interface RosSnapshot {
  agentState: AgentState;
  activeWifiTransport: boolean;
  wifiStatus: WifiStatusCode;
  wifiCode: number;
  wifiIp: string;
  wifiRssi: number;
  wifiMac: string;
  serialAgentOnline: boolean;
  udpAgentOnline: boolean;
  pingFailCount: number;
  bootHoldProgress: number; // 0..1
  motorInfo: number[];
  motorStatus: string;
  configInfoJson: string;
  wifiStatusJson: string;
  logs: RosTopicEvent[];
}

const PING_WAIT_INTERVAL_MS = 500;
const PING_CONN_INTERVAL_MS = 2000;
const MAX_PING_FAILS = 3;
const WIFI_RETRY_INTERVAL_MS = 10000;
const WIFI_CONNECT_LATENCY_MS = 700;
const BOOT_HOLD_RESET_MS = 3000;

class RosSimState {
  agentState: AgentState = 'WAITING_AGENT';
  activeWifiTransport = false;
  pendingTransportSwitch = false;
  probeCycle = 0;

  // Simulated external micro-ROS agents (user can toggle these in UI)
  serialAgentOnline = true;
  udpAgentOnline = true;

  // Simulated Wi-Fi STA state
  shouldConnectWifi = false;
  wifiStatus: WifiStatusCode = 'IDLE';
  lastWifiStatus: WifiStatusCode = 'IDLE';
  lastConnectAttemptMs = 0;
  wifiIp = '0.0.0.0';
  wifiRssi = 0;
  readonly wifiMac = '34:85:18:9A:4C:10';

  lastInfoPub = 0;
  lastStatusPub = 0;
  lastConfigPub = 0;
  lastWifiPub = 0;
  lastPingCheck = 0;
  pingFailCount = 0;

  bootPressedSince = 0;
  bootResetHandled = false;
  bootIsPressed = false;

  latestMotorInfo: number[] = new Array(12).fill(0);
  latestMotorStatus = 'FL:0.0/0.0 FR:0.0/0.0 RL:0.0/0.0 RR:0.0/0.0 Task:0';
  latestConfigInfo = '';
  latestWifiStatus = '';

  private logSeq = 1;
  logs: RosTopicEvent[] = [];

  addLog(
    direction: RosTopicEvent['direction'],
    topic: string,
    type: string,
    payload: string,
    nowMs: number
  ): void {
    this.logs.unshift({
      id: this.logSeq++,
      timeMs: nowMs,
      direction,
      topic,
      type,
      payload,
    });
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
  }
}

export const rosSim = new RosSimState();

function wifiStatusNumericCode(s: WifiStatusCode): number {
  switch (s) {
    case 'CONNECTED':
      return 3;
    case 'NO_SSID':
      return 1;
    case 'DISCONNECTED':
      return 6;
    default:
      return 0;
  }
}

export function wifiConnect(ssid: string, _password: string, nowMs = performance.now()): void {
  if (!ssid) {
    rosSim.shouldConnectWifi = false;
    rosSim.wifiStatus = 'IDLE';
    rosSim.wifiIp = '0.0.0.0';
    rosSim.wifiRssi = 0;
    return;
  }
  rosSim.shouldConnectWifi = true;
  rosSim.lastConnectAttemptMs = nowMs;
  rosSim.wifiStatus = 'CONNECTING';
  rosSim.wifiIp = '0.0.0.0';
  rosSim.wifiRssi = 0;
}

export function wifiDisconnect(): void {
  rosSim.shouldConnectWifi = false;
  rosSim.wifiStatus = 'DISCONNECTED';
  rosSim.wifiIp = '0.0.0.0';
  rosSim.wifiRssi = 0;
}

export function wifiIsConnected(): boolean {
  return rosSim.wifiStatus === 'CONNECTED';
}

function wifiUpdate(nowMs: number): boolean {
  if (rosSim.shouldConnectWifi && rosSim.wifiStatus === 'CONNECTING') {
    if (nowMs - rosSim.lastConnectAttemptMs >= WIFI_CONNECT_LATENCY_MS) {
      if (gConfig.wifiSsid.trim().length > 0) {
        rosSim.wifiStatus = 'CONNECTED';
        rosSim.wifiIp = '192.168.1.142';
        rosSim.wifiRssi = -48;
      } else {
        rosSim.wifiStatus = 'NO_SSID';
      }
    }
  } else if (
    rosSim.shouldConnectWifi &&
    rosSim.wifiStatus !== 'CONNECTED' &&
    gConfig.wifiSsid.length > 0 &&
    nowMs - rosSim.lastConnectAttemptMs >= WIFI_RETRY_INTERVAL_MS
  ) {
    wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword, nowMs);
  }

  if (rosSim.wifiStatus === 'CONNECTED') {
    // Subtle realistic RSSI jitter
    rosSim.wifiRssi = -48 + Math.round(Math.sin(nowMs / 2500) * 3);
  }

  const changed = rosSim.wifiStatus !== rosSim.lastWifiStatus;
  rosSim.lastWifiStatus = rosSim.wifiStatus;
  return changed;
}

export function wifiStatusToJson(): string {
  const connected = wifiIsConnected();
  return JSON.stringify({
    status: rosSim.wifiStatus,
    code: wifiStatusNumericCode(rosSim.wifiStatus),
    ssid: gConfig.wifiSsid,
    ip: connected ? rosSim.wifiIp : '0.0.0.0',
    rssi: connected ? rosSim.wifiRssi : 0,
    mac: rosSim.wifiMac,
    transport: gConfig.useWifiTransport ? 'wifi' : 'serial',
    active_transport: rosSim.activeWifiTransport ? 'wifi' : 'serial',
    agent_ip: gConfig.agentIp,
    agent_port: gConfig.agentPort,
    ros_connected: rosSim.agentState === 'AGENT_CONNECTED',
  });
}

function publishMotorInfo(nowMs: number, recordLog: boolean): void {
  const arr = [
    Number(mFL.currentRPM.toFixed(2)),
    Number(mFR.currentRPM.toFixed(2)),
    Number(mRL.currentRPM.toFixed(2)),
    Number(mRR.currentRPM.toFixed(2)),
    Number(mFL.targetRPM.toFixed(2)),
    Number(mFR.targetRPM.toFixed(2)),
    Number(mRL.targetRPM.toFixed(2)),
    Number(mRR.targetRPM.toFixed(2)),
    Number(mFL.dist().toFixed(4)),
    Number(mFR.dist().toFixed(4)),
    Number(mRL.dist().toFixed(4)),
    Number(mRR.dist().toFixed(4)),
  ];
  rosSim.latestMotorInfo = arr;
  if (recordLog) {
    rosSim.addLog(
      'PUB',
      '/motor_info',
      'std_msgs/Float32MultiArray',
      `[${arr.map((n) => n.toFixed(2)).join(', ')}]`,
      nowMs
    );
  }
}

function publishMotorStatus(nowMs: number, recordLog: boolean): void {
  const str = `FL:${mFL.currentRPM.toFixed(1)}/${mFL.targetRPM.toFixed(1)} FR:${mFR.currentRPM.toFixed(1)}/${mFR.targetRPM.toFixed(1)} RL:${mRL.currentRPM.toFixed(1)}/${mRL.targetRPM.toFixed(1)} RR:${mRR.currentRPM.toFixed(1)}/${mRR.targetRPM.toFixed(1)} Task:${taskState.taskActive ? 1 : 0}`;
  rosSim.latestMotorStatus = str;
  if (recordLog) {
    rosSim.addLog('PUB', '/motor_status', 'std_msgs/String', str, nowMs);
  }
}

export function publishConfigInfo(nowMs = performance.now()): void {
  const json = configToJson();
  rosSim.latestConfigInfo = json;
  if (rosSim.agentState === 'AGENT_CONNECTED') {
    rosSim.addLog('PUB', '/config_info', 'std_msgs/String', json, nowMs);
  }
}

export function publishWifiStatus(nowMs = performance.now()): void {
  const json = wifiStatusToJson();
  rosSim.latestWifiStatus = json;
  if (rosSim.agentState === 'AGENT_CONNECTED') {
    rosSim.addLog('PUB', '/wifi_status', 'std_msgs/String', json, nowMs);
  }
}

function applyTransport(useWifi: boolean): void {
  rosSim.activeWifiTransport = useWifi;
}

function pingAgent(): boolean {
  if (rosSim.activeWifiTransport) {
    return wifiIsConnected() && rosSim.udpAgentOnline;
  }
  return rosSim.serialAgentOnline;
}

function probeAgentOnWaiting(): boolean {
  if (!gConfig.useWifiTransport) {
    applyTransport(false);
    return pingAgent();
  }
  if (wifiIsConnected()) {
    const trySerial = rosSim.probeCycle++ % 8 === 7;
    if (!trySerial) {
      applyTransport(true);
      return pingAgent();
    }
    applyTransport(false);
    return pingAgent();
  }
  if (rosSim.probeCycle++ % 4 === 0) {
    applyTransport(false);
    return pingAgent();
  }
  return false;
}

function handleConfigResult(res: ConfigApplyResult, nowMs: number): void {
  if (res.wifiChanged) {
    if (gConfig.wifiSsid.length > 0) {
      wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword, nowMs);
    } else {
      wifiDisconnect();
    }
  }
  if (res.changed || res.requestGet) {
    publishConfigInfo(nowMs);
    rosSim.lastConfigPub = nowMs;
  }
  if (res.wifiChanged || res.transportChanged || res.requestGet) {
    publishWifiStatus(nowMs);
    rosSim.lastWifiPub = nowMs;
  }
  if (res.transportChanged) {
    rosSim.pendingTransportSwitch = true;
  }
}

export function rosInit(nowMs: number): void {
  if (gConfig.wifiSsid.length > 0) {
    wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword, nowMs);
  } else {
    rosSim.wifiStatus = 'IDLE';
  }
  applyTransport(gConfig.useWifiTransport);
  rosSim.agentState = 'WAITING_AGENT';
  rosSim.lastPingCheck = nowMs;
  rosSim.latestConfigInfo = configToJson();
  rosSim.latestWifiStatus = wifiStatusToJson();
  rosSim.addLog(
    'SYS',
    'esp32s3_car_node',
    'boot',
    `Initialized (${gConfig.useWifiTransport ? 'wifi' : 'serial'} transport)`,
    nowMs
  );
}

export function setBootButtonPressed(pressed: boolean, nowMs = performance.now()): void {
  rosSim.bootIsPressed = pressed;
  if (!pressed) {
    rosSim.bootPressedSince = 0;
    rosSim.bootResetHandled = false;
  } else if (rosSim.bootPressedSince === 0) {
    rosSim.bootPressedSince = nowMs;
  }
}

export function sendSerialRecoveryCommand(cmdRaw: string, nowMs = performance.now()): boolean {
  if (rosSim.agentState === 'AGENT_CONNECTED') return false;
  const cmd = cmdRaw.trim().toLowerCase();
  if (cmd === 'serial') {
    gConfig.useWifiTransport = false;
    configSave();
    applyTransport(false);
    rosSim.agentState = 'WAITING_AGENT';
    rosSim.lastPingCheck = nowMs;
    rosSim.addLog('SYS', 'USB Serial', 'recovery', 'Switched transport to serial mode', nowMs);
    return true;
  }
  if (cmd === 'reset') {
    configReset();
    configSave();
    wifiDisconnect();
    applyTransport(false);
    rosSim.agentState = 'WAITING_AGENT';
    rosSim.lastPingCheck = nowMs;
    rosSim.latestConfigInfo = configToJson();
    rosSim.latestWifiStatus = wifiStatusToJson();
    rosSim.addLog('SYS', 'USB Serial', 'recovery', 'Reset NVS defaults and switched to serial', nowMs);
    return true;
  }
  return false;
}

export function injectRosTopic(
  topic: '/cmd_vel' | '/wheel_cmd' | '/motor_cmd' | '/config_set' | '/wifi_set',
  rawPayload: string,
  nowMs = performance.now()
): boolean {
  if (rosSim.agentState !== 'AGENT_CONNECTED') {
    rosSim.addLog(
      'SYS',
      topic,
      'dropped',
      'Ignored: micro-ROS agent is not connected',
      nowMs
    );
    return false;
  }

  if (topic === '/cmd_vel') {
    try {
      const msg = JSON.parse(rawPayload) as {
        linear?: { x?: number; y?: number; z?: number };
        angular?: { x?: number; y?: number; z?: number };
        x?: number;
        y?: number;
        z?: number;
      };
      const lx = msg.linear?.x ?? msg.x ?? 0;
      const ly = msg.linear?.y ?? msg.y ?? 0;
      const az = msg.angular?.z ?? msg.z ?? 0;
      rosSim.addLog(
        'SUB',
        '/cmd_vel',
        'geometry_msgs/Twist',
        `linear:(${lx.toFixed(2)}, ${ly.toFixed(2)}, 0) angular:(0, 0, ${az.toFixed(2)})`,
        nowMs
      );
      moveTwist(lx, ly, az);
      return true;
    } catch {
      return false;
    }
  }

  if (topic === '/wheel_cmd') {
    try {
      const parsed = JSON.parse(rawPayload) as number[] | { data?: number[] };
      const arr = Array.isArray(parsed) ? parsed : parsed.data;
      if (!arr || arr.length < 4) return false;
      rosSim.addLog(
        'SUB',
        '/wheel_cmd',
        'std_msgs/Float32MultiArray',
        `[${arr.slice(0, 4).map((n) => Number(n).toFixed(1)).join(', ')}]`,
        nowMs
      );
      taskState.taskActive = false;
      setWheels(arr[0], arr[1], arr[2], arr[3]);
      return true;
    } catch {
      return false;
    }
  }

  if (topic === '/motor_cmd') {
    rosSim.addLog('SUB', '/motor_cmd', 'std_msgs/String', rawPayload, nowMs);
    return parseCmd(rawPayload);
  }

  if (topic === '/config_set') {
    rosSim.addLog('SUB', '/config_set', 'std_msgs/String', rawPayload, nowMs);
    const prevUseWifi = gConfig.useWifiTransport;
    const { result } = configApply(rawPayload);
    if (
      !result.transportChanged &&
      gConfig.useWifiTransport !== rosSim.activeWifiTransport &&
      prevUseWifi === gConfig.useWifiTransport &&
      (rawPayload.includes('transport') || rawPayload.includes('use_wifi'))
    ) {
      result.transportChanged = true;
    }
    handleConfigResult(result, nowMs);
    return true;
  }

  if (topic === '/wifi_set') {
    rosSim.addLog('SUB', '/wifi_set', 'std_msgs/String', rawPayload, nowMs);
    const s = rawPayload.trim();
    const lower = s.toLowerCase();
    if (lower === 'status' || lower === 'get') {
      publishWifiStatus(nowMs);
      rosSim.lastWifiPub = nowMs;
      return true;
    }
    if (lower === 'connect') {
      wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword, nowMs);
      publishWifiStatus(nowMs);
      rosSim.lastWifiPub = nowMs;
      return true;
    }
    if (lower === 'disconnect') {
      wifiDisconnect();
      publishWifiStatus(nowMs);
      rosSim.lastWifiPub = nowMs;
      if (rosSim.activeWifiTransport) {
        rosSim.pendingTransportSwitch = true;
      }
      return true;
    }
    if (lower === 'wifi' || lower === 'serial') {
      const nextWifi = lower === 'wifi';
      const changed = gConfig.useWifiTransport !== nextWifi;
      gConfig.useWifiTransport = nextWifi;
      if (changed) {
        configSave();
      }
      if (nextWifi !== rosSim.activeWifiTransport) {
        rosSim.pendingTransportSwitch = true;
      }
      publishConfigInfo(nowMs);
      publishWifiStatus(nowMs);
      rosSim.lastConfigPub = nowMs;
      rosSim.lastWifiPub = nowMs;
      return true;
    }
    const { result } = configApply(rawPayload);
    if (
      !result.transportChanged &&
      gConfig.useWifiTransport !== rosSim.activeWifiTransport &&
      (rawPayload.includes('transport') || rawPayload.includes('use_wifi'))
    ) {
      result.transportChanged = true;
    }
    if (result.transportChanged && !rawPayload.includes('save')) {
      configSave();
    }
    handleConfigResult(result, nowMs);
    return true;
  }

  return false;
}

export function rosSpin(nowMs: number): void {
  const wifiStateChanged = wifiUpdate(nowMs);

  // Check 3s GPIO 0 BOOT button recovery
  if (rosSim.bootIsPressed) {
    if (rosSim.bootPressedSince === 0) {
      rosSim.bootPressedSince = nowMs;
    } else if (
      !rosSim.bootResetHandled &&
      nowMs - rosSim.bootPressedSince >= BOOT_HOLD_RESET_MS
    ) {
      rosSim.bootResetHandled = true;
      stopAll();
      configReset();
      configSave();
      wifiDisconnect();
      applyTransport(false);
      rosSim.agentState = 'WAITING_AGENT';
      rosSim.lastPingCheck = nowMs;
      rosSim.latestConfigInfo = configToJson();
      rosSim.latestWifiStatus = wifiStatusToJson();
      rosSim.addLog(
        'SYS',
        'GPIO 0 BOOT',
        'reset',
        'Held 3s: reset NVS defaults, disconnected Wi-Fi, switched to serial',
        nowMs
      );
    }
  }

  // Immediately reset probe cycle and trigger UDP probe once Wi-Fi connects
  if (
    wifiStateChanged &&
    wifiIsConnected() &&
    rosSim.agentState === 'WAITING_AGENT' &&
    gConfig.useWifiTransport
  ) {
    rosSim.probeCycle = 0;
    rosSim.lastPingCheck = nowMs - PING_WAIT_INTERVAL_MS;
  }

  // Safety stop when active Wi-Fi transport loses Wi-Fi link
  if (rosSim.activeWifiTransport && !wifiIsConnected()) {
    if (rosSim.agentState === 'AGENT_CONNECTED') {
      stopAll();
      rosSim.probeCycle = 0;
      rosSim.agentState = 'WAITING_AGENT';
      rosSim.addLog(
        'SYS',
        'esp32s3_car_node',
        'safety_stop',
        'Wi-Fi link lost during active Wi-Fi transport — stopAll()',
        nowMs
      );
    }
  }

  switch (rosSim.agentState) {
    case 'WAITING_AGENT':
      if (nowMs - rosSim.lastPingCheck >= PING_WAIT_INTERVAL_MS) {
        rosSim.lastPingCheck = nowMs;
        if (probeAgentOnWaiting()) {
          rosSim.agentState = 'AGENT_AVAILABLE';
          rosSim.addLog(
            'SYS',
            'micro-ROS Agent',
            'probe',
            `Agent discovered via ${rosSim.activeWifiTransport ? 'wifi (UDP)' : 'serial (115200)'}`,
            nowMs
          );
        }
      }
      break;

    case 'AGENT_AVAILABLE':
      rosSim.pingFailCount = 0;
      rosSim.lastPingCheck = nowMs;
      rosSim.lastInfoPub = nowMs;
      rosSim.lastStatusPub = nowMs;
      rosSim.lastConfigPub = nowMs;
      rosSim.lastWifiPub = nowMs;
      rosSim.agentState = 'AGENT_CONNECTED';
      publishConfigInfo(nowMs);
      publishWifiStatus(nowMs);
      rosSim.addLog(
        'SYS',
        'esp32s3_car_node',
        'connected',
        'Created 4 publishers & 5 subscriptions',
        nowMs
      );
      break;

    case 'AGENT_CONNECTED':
      if (rosSim.pendingTransportSwitch) {
        rosSim.pendingTransportSwitch = false;
        stopAll();
        applyTransport(gConfig.useWifiTransport);
        rosSim.probeCycle = 0;
        rosSim.agentState = 'WAITING_AGENT';
        rosSim.lastPingCheck = nowMs;
        rosSim.addLog(
          'SYS',
          'transport',
          'switch',
          `Switching transport to ${gConfig.useWifiTransport ? 'wifi' : 'serial'} — stopAll()`,
          nowMs
        );
        break;
      }

      if (nowMs - rosSim.lastInfoPub >= gConfig.infoPubIntervalMs) {
        rosSim.lastInfoPub = nowMs;
        // Keep array live at info_ms without spamming topic log every 50ms
        publishMotorInfo(nowMs, false);
      }
      if (nowMs - rosSim.lastStatusPub >= gConfig.statusPubIntervalMs) {
        rosSim.lastStatusPub = nowMs;
        publishMotorStatus(nowMs, false);
      }
      if (
        gConfig.configPubIntervalMs > 0 &&
        nowMs - rosSim.lastConfigPub >= gConfig.configPubIntervalMs
      ) {
        rosSim.lastConfigPub = nowMs;
        rosSim.latestConfigInfo = configToJson();
      }
      if (
        wifiStateChanged ||
        (gConfig.wifiPubIntervalMs > 0 &&
          nowMs - rosSim.lastWifiPub >= gConfig.wifiPubIntervalMs)
      ) {
        rosSim.lastWifiPub = nowMs;
        rosSim.latestWifiStatus = wifiStatusToJson();
        if (wifiStateChanged) {
          publishWifiStatus(nowMs);
        }
      }

      if (nowMs - rosSim.lastPingCheck >= PING_CONN_INTERVAL_MS) {
        rosSim.lastPingCheck = nowMs;
        if (pingAgent()) {
          rosSim.pingFailCount = 0;
        } else if (++rosSim.pingFailCount >= MAX_PING_FAILS) {
          rosSim.agentState = 'AGENT_DISCONNECTED';
        }
      }
      break;

    case 'AGENT_DISCONNECTED':
      stopAll();
      applyTransport(gConfig.useWifiTransport);
      rosSim.probeCycle = 0;
      rosSim.agentState = 'WAITING_AGENT';
      rosSim.addLog(
        'SYS',
        'micro-ROS Agent',
        'disconnected',
        '3 consecutive ping failures — stopAll() & waiting for agent',
        nowMs
      );
      break;
  }
}

export function getRosSnapshot(nowMs = performance.now()): RosSnapshot {
  const bootHoldProgress =
    rosSim.bootIsPressed && rosSim.bootPressedSince > 0
      ? Math.min(1, (nowMs - rosSim.bootPressedSince) / BOOT_HOLD_RESET_MS)
      : 0;

  return {
    agentState: rosSim.agentState,
    activeWifiTransport: rosSim.activeWifiTransport,
    wifiStatus: rosSim.wifiStatus,
    wifiCode: wifiStatusNumericCode(rosSim.wifiStatus),
    wifiIp: wifiIsConnected() ? rosSim.wifiIp : '0.0.0.0',
    wifiRssi: wifiIsConnected() ? rosSim.wifiRssi : 0,
    wifiMac: rosSim.wifiMac,
    serialAgentOnline: rosSim.serialAgentOnline,
    udpAgentOnline: rosSim.udpAgentOnline,
    pingFailCount: rosSim.pingFailCount,
    bootHoldProgress,
    motorInfo: [...rosSim.latestMotorInfo],
    motorStatus: rosSim.latestMotorStatus,
    configInfoJson: rosSim.latestConfigInfo,
    wifiStatusJson: rosSim.latestWifiStatus,
    logs: [...rosSim.logs],
  };
}
