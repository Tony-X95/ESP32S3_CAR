import { configApply, configSave, gConfig } from './config';
import {
  motors as simMotors,
  moveTwist as simMoveTwist,
  parseCmd as simParseCmd,
  poseTrail as simPoseTrail,
  resetArenaPose as simResetArenaPose,
  robotPose as simRobotPose,
  rpmHistory as simRpmHistory,
  setWheels as simSetWheels,
  startMove as simStartMove,
  stopAll as simStopAll,
  taskState as simTaskState,
} from './motorControl';
import { realityStore, type RealityMotorView } from './realityBridge';
import {
  getRosSnapshot as getSimRosSnapshot,
  injectRosTopic as injectSimRosTopic,
  publishConfigInfo,
  publishWifiStatus,
  rosSim,
  sendSerialRecoveryCommand as sendSimSerialRecovery,
  wifiConnect,
  type RosSnapshot,
} from './rosComm';

export type RuntimeMode = 'simulation' | 'reality';
export type TransportMode = 'serial' | 'wifi';

let currentRuntimeMode: RuntimeMode = 'simulation';

export function getRuntimeMode(): RuntimeMode {
  return currentRuntimeMode;
}

export function setRuntimeMode(nextMode: RuntimeMode): void {
  if (nextMode === currentRuntimeMode) return;
  if (nextMode === 'reality') {
    simStopAll();
    currentRuntimeMode = 'reality';
    realityStore.addLog(
      'SYS',
      'mode',
      'switch',
      'Switched console to Reality mode (ROSBridge WS / Web Serial)'
    );
  } else {
    realityStore.disconnectRosBridge();
    void realityStore.disconnectWebSerial();
    currentRuntimeMode = 'simulation';
    rosSim.addLog(
      'SYS',
      'mode',
      'switch',
      'Switched console to Simulation mode (local ESP32-S3 plant)',
      performance.now()
    );
  }
}

export function getConfiguredTransport(): TransportMode {
  return gConfig.useWifiTransport ? 'wifi' : 'serial';
}

export function switchTransportDirect(target: TransportMode): void {
  const nextWifi = target === 'wifi';
  const nowMs = performance.now();

  if (currentRuntimeMode === 'simulation') {
    const changed = gConfig.useWifiTransport !== nextWifi;
    gConfig.useWifiTransport = nextWifi;
    if (changed) {
      configSave();
    }

    if (nextWifi && gConfig.wifiSsid.trim().length > 0 && rosSim.wifiStatus !== 'CONNECTED') {
      wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword, nowMs);
    }

    if (rosSim.agentState === 'AGENT_CONNECTED') {
      if (nextWifi !== rosSim.activeWifiTransport) {
        rosSim.pendingTransportSwitch = true;
      }
      publishConfigInfo(nowMs);
      publishWifiStatus(nowMs);
    } else {
      rosSim.activeWifiTransport = nextWifi;
      rosSim.probeCycle = 0;
      rosSim.lastPingCheck = nowMs - 500;
      rosSim.addLog(
        'SYS',
        'transport',
        'switch',
        nextWifi && gConfig.wifiSsid.trim().length === 0
          ? 'Transport set to wifi (NVS saved). Configure Wi-Fi SSID to connect STA.'
          : `Transport switched directly to ${target} (NVS saved)`,
        nowMs
      );
    }
    return;
  }

  // Reality mode: dispatch directly to the real robot
  gConfig.useWifiTransport = nextWifi;
  if (realityStore.rosBridgeState === 'connected') {
    realityStore.publishRosBridge('/wifi_set', 'std_msgs/msg/String', { data: target });
  } else if (target === 'serial' && realityStore.webSerialState === 'connected') {
    void realityStore.sendWebSerialLine('serial');
  } else {
    realityStore.addLog(
      'SYS',
      'transport',
      'pending',
      `Target transport set to ${target}. Connect ROSBridge WebSocket (or USB Serial for "serial") to dispatch to hardware.`
    );
  }
}

export function dispatchStopAll(): void {
  if (currentRuntimeMode === 'simulation') {
    simStopAll();
    return;
  }
  realityStore.publishRosBridge('/cmd_vel', 'geometry_msgs/msg/Twist', {
    linear: { x: 0, y: 0, z: 0 },
    angular: { x: 0, y: 0, z: 0 },
  });
  realityStore.publishRosBridge('/motor_cmd', 'std_msgs/msg/String', { data: '0' });
}

export function dispatchTwist(lx: number, ly: number, az: number): void {
  if (currentRuntimeMode === 'simulation') {
    simMoveTwist(lx, ly, az);
    return;
  }
  realityStore.publishRosBridge('/cmd_vel', 'geometry_msgs/msg/Twist', {
    linear: { x: lx, y: ly, z: 0 },
    angular: { x: 0, y: 0, z: az },
  });
}

export function dispatchWheelCmd(fl: number, fr: number, rl: number, rr: number): void {
  if (currentRuntimeMode === 'simulation') {
    simTaskState.taskActive = false;
    simSetWheels(fl, fr, rl, rr);
    return;
  }
  realityStore.publishRosBridge('/wheel_cmd', 'std_msgs/msg/Float32MultiArray', {
    data: [fl, fr, rl, rr],
  });
}

export function dispatchMotorCmd(cmd: string): void {
  if (currentRuntimeMode === 'simulation') {
    simParseCmd(cmd);
    return;
  }
  realityStore.publishRosBridge('/motor_cmd', 'std_msgs/msg/String', { data: cmd });
}

export function dispatchDisplacementMove(dx: number, dy: number, vel: number): void {
  if (currentRuntimeMode === 'simulation') {
    simStartMove(dx, dy, vel);
    return;
  }
  const payload = JSON.stringify({ x: dx, y: dy, vel });
  realityStore.publishRosBridge('/motor_cmd', 'std_msgs/msg/String', { data: payload });
}

export function dispatchRosTopic(
  topic: '/cmd_vel' | '/wheel_cmd' | '/motor_cmd' | '/config_set' | '/wifi_set',
  rawPayload: string
): boolean {
  if (currentRuntimeMode === 'simulation') {
    return injectSimRosTopic(topic, rawPayload);
  }

  if (topic === '/cmd_vel') {
    try {
      const msg = JSON.parse(rawPayload) as {
        linear?: { x?: number; y?: number; z?: number };
        angular?: { x?: number; y?: number; z?: number };
      };
      return realityStore.publishRosBridge('/cmd_vel', 'geometry_msgs/msg/Twist', {
        linear: {
          x: msg.linear?.x ?? 0,
          y: msg.linear?.y ?? 0,
          z: msg.linear?.z ?? 0,
        },
        angular: {
          x: msg.angular?.x ?? 0,
          y: msg.angular?.y ?? 0,
          z: msg.angular?.z ?? 0,
        },
      });
    } catch {
      return false;
    }
  }

  if (topic === '/wheel_cmd') {
    try {
      const parsed = JSON.parse(rawPayload) as number[] | { data?: number[] };
      const data = Array.isArray(parsed) ? parsed : parsed.data;
      if (!data || data.length < 4) return false;
      return realityStore.publishRosBridge('/wheel_cmd', 'std_msgs/msg/Float32MultiArray', {
        data: data.slice(0, 4),
      });
    } catch {
      return false;
    }
  }

  return realityStore.publishRosBridge(topic, 'std_msgs/msg/String', { data: rawPayload });
}

export function dispatchConfigApply(cmd: string): boolean {
  if (currentRuntimeMode === 'simulation') {
    const { changed } = configApply(cmd);
    publishConfigInfo();
    return changed;
  }
  configApply(cmd);
  return realityStore.publishRosBridge('/config_set', 'std_msgs/msg/String', { data: cmd });
}

export function dispatchSerialRecovery(cmd: string): boolean {
  if (currentRuntimeMode === 'simulation') {
    return sendSimSerialRecovery(cmd);
  }
  void realityStore.sendWebSerialLine(cmd);
  return true;
}

export function dispatchResetPose(): void {
  if (currentRuntimeMode === 'simulation') {
    simResetArenaPose();
    return;
  }
  realityStore.resetPose();
}

export function getActiveMotors(): ReadonlyArray<RealityMotorView> {
  return currentRuntimeMode === 'simulation' ? simMotors : realityStore.motors;
}

export function getActivePose() {
  return currentRuntimeMode === 'simulation' ? simRobotPose : realityStore.pose;
}

export function getActivePoseTrail() {
  return currentRuntimeMode === 'simulation' ? simPoseTrail : realityStore.poseTrail;
}

export function getActiveRpmHistory() {
  return currentRuntimeMode === 'simulation' ? simRpmHistory : realityStore.rpmHistory;
}

export function getActiveTaskView(): { taskActive: boolean; remaining: number; tX: number; tY: number; curX: number; curY: number } {
  if (currentRuntimeMode === 'simulation') {
    return simTaskState;
  }
  return {
    taskActive: realityStore.taskActive,
    remaining: realityStore.taskRemaining,
    tX: 0,
    tY: 0,
    curX: 0,
    curY: 0,
  };
}

export function getActiveRosSnapshot(nowMs = performance.now()): RosSnapshot {
  return currentRuntimeMode === 'simulation'
    ? getSimRosSnapshot(nowMs)
    : realityStore.getSnapshot();
}
