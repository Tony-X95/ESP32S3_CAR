import { configApply, gConfig } from './config';
import type { RpmSample, RobotPose } from './motorControl';
import type { AgentState, RosSnapshot, RosTopicEvent, WifiStatusCode } from './rosComm';

interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
}

interface NavigatorWithSerial extends Navigator {
  serial?: {
    requestPort(): Promise<SerialPortLike>;
  };
}

export interface RealityMotorView {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  targetRPM: number;
  currentRPM: number;
  error: number;
  integral: number;
  pwmDuty: number;
  pwmCommand: number;
  dist(): number;
}

class RealityStore {
  rosBridgeUrl = 'ws://localhost:9090';
  rosBridgeState: 'disconnected' | 'connecting' | 'connected' | 'error' = 'disconnected';
  rosBridgeError: string | null = null;
  private ws: WebSocket | null = null;

  webSerialSupported =
    typeof navigator !== 'undefined' &&
    'serial' in navigator &&
    Boolean((navigator as NavigatorWithSerial).serial);
  webSerialState: 'disconnected' | 'connecting' | 'connected' | 'error' = 'disconnected';
  webSerialError: string | null = null;
  private serialPort: SerialPortLike | null = null;
  private serialReader: ReadableStreamDefaultReader<Uint8Array> | null = null;

  agentState: AgentState = 'WAITING_AGENT';
  activeWifiTransport = false;
  wifiStatus: WifiStatusCode = 'IDLE';
  wifiCode = 0;
  wifiIp = '0.0.0.0';
  wifiRssi = 0;
  wifiMac = '--:--:--:--:--:--';

  taskActive = false;
  taskRemaining = 0;

  motorDists: [number, number, number, number] = [0, 0, 0, 0];
  private prevDists: [number, number, number, number] | null = null;
  private startMs = performance.now();

  motors: [RealityMotorView, RealityMotorView, RealityMotorView, RealityMotorView];

  pose: RobotPose = {
    x: 0,
    y: 0,
    theta: 0,
    vx: 0,
    vy: 0,
    omega: 0,
  };
  poseTrail: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
  rpmHistory: RpmSample[] = [];
  private lastMotorInfoMs = 0;

  latestMotorInfo: number[] = new Array(12).fill(0);
  latestMotorStatus = 'Waiting for /motor_status from ROSBridge...';
  latestConfigInfo = '{}';
  latestWifiStatus = '{}';

  private logSeq = 1;
  logs: RosTopicEvent[] = [];

  constructor() {
    const makeMotor = (
      id: 'FL' | 'FR' | 'RL' | 'RR',
      idx: number
    ): RealityMotorView => ({
      id,
      targetRPM: 0,
      currentRPM: 0,
      error: 0,
      integral: 0,
      pwmDuty: 0,
      pwmCommand: 0,
      dist: () => this.motorDists[idx],
    });
    this.motors = [
      makeMotor('FL', 0),
      makeMotor('FR', 1),
      makeMotor('RL', 2),
      makeMotor('RR', 3),
    ];
  }

  addLog(
    direction: RosTopicEvent['direction'],
    topic: string,
    type: string,
    payload: string
  ): void {
    this.logs.unshift({
      id: this.logSeq++,
      timeMs: performance.now(),
      direction,
      topic,
      type,
      payload,
    });
    if (this.logs.length > 80) {
      this.logs.length = 80;
    }
  }

  resetPose(): void {
    this.pose.x = 0;
    this.pose.y = 0;
    this.pose.theta = 0;
    this.pose.vx = 0;
    this.pose.vy = 0;
    this.pose.omega = 0;
    this.prevDists = [...this.motorDists];
    this.poseTrail.length = 0;
    this.poseTrail.push({ x: 0, y: 0 });
    this.rpmHistory.length = 0;
  }

  connectRosBridge(url: string): void {
    const trimmed = url.trim();
    if (!trimmed) return;
    this.disconnectRosBridge();

    this.rosBridgeUrl = trimmed;
    this.rosBridgeState = 'connecting';
    this.rosBridgeError = null;
    this.addLog('SYS', 'ROSBridge', 'connect', `Connecting to ${trimmed}...`);

    try {
      const ws = new WebSocket(trimmed);
      this.ws = ws;

      ws.onopen = () => {
        if (this.ws !== ws) return;
        this.rosBridgeState = 'connected';
        this.rosBridgeError = null;
        this.addLog('SYS', 'ROSBridge', 'connected', `Connected to ${trimmed}`);

        const subs: Array<{ topic: string; type: string }> = [
          { topic: '/motor_info', type: 'std_msgs/msg/Float32MultiArray' },
          { topic: '/motor_status', type: 'std_msgs/msg/String' },
          { topic: '/config_info', type: 'std_msgs/msg/String' },
          { topic: '/wifi_status', type: 'std_msgs/msg/String' },
        ];
        for (const s of subs) {
          ws.send(JSON.stringify({ op: 'subscribe', topic: s.topic, type: s.type }));
        }
        // Request immediate config and wifi status snapshot from the ESP32-S3
        this.publishRosBridge('/config_set', 'std_msgs/msg/String', { data: 'get' }, false);
        this.publishRosBridge('/wifi_set', 'std_msgs/msg/String', { data: 'status' }, false);
      };

      ws.onmessage = (event) => {
        if (this.ws !== ws) return;
        this.handleRosBridgeMessage(String(event.data));
      };

      ws.onerror = () => {
        if (this.ws !== ws) return;
        this.rosBridgeState = 'error';
        this.rosBridgeError = 'WebSocket error (check rosbridge_server & mixed-content ws:// policy)';
        this.addLog('SYS', 'ROSBridge', 'error', this.rosBridgeError);
      };

      ws.onclose = () => {
        if (this.ws !== ws) return;
        this.ws = null;
        if (this.rosBridgeState !== 'error') {
          this.rosBridgeState = 'disconnected';
        }
        this.agentState = 'WAITING_AGENT';
        this.addLog('SYS', 'ROSBridge', 'closed', 'ROSBridge WebSocket disconnected');
      };
    } catch (err) {
      this.rosBridgeState = 'error';
      this.rosBridgeError = err instanceof Error ? err.message : 'Failed to open WebSocket';
      this.addLog('SYS', 'ROSBridge', 'error', this.rosBridgeError);
    }
  }

  disconnectRosBridge(): void {
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.close();
    }
    this.rosBridgeState = 'disconnected';
    this.rosBridgeError = null;
    this.agentState = 'WAITING_AGENT';
  }

  publishRosBridge(
    topic: string,
    type: string,
    msg: Record<string, unknown>,
    recordLog = true
  ): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (recordLog) {
        this.addLog('SYS', topic, 'dropped', 'Not connected to ROSBridge WebSocket');
      }
      return false;
    }
    this.ws.send(JSON.stringify({ op: 'publish', topic, type, msg }));
    if (recordLog) {
      this.addLog('SUB', topic, type, JSON.stringify(msg));
    }
    return true;
  }

  private handleRosBridgeMessage(raw: string): void {
    try {
      const frame = JSON.parse(raw) as {
        op?: string;
        topic?: string;
        msg?: Record<string, unknown>;
      };
      if (frame.op !== 'publish' || !frame.topic || !frame.msg) return;

      if (frame.topic === '/motor_info') {
        const data = frame.msg.data;
        if (Array.isArray(data) && data.length >= 12) {
          const nums = data.slice(0, 12).map((v) => Number(v) || 0);
          this.latestMotorInfo = nums;
          const now = performance.now();
          const dt = this.lastMotorInfoMs > 0 ? Math.max(0.01, (now - this.lastMotorInfoMs) / 1000) : 0.05;
          this.lastMotorInfoMs = now;

          for (let i = 0; i < 4; i++) {
            this.motors[i].currentRPM = nums[i];
            this.motors[i].targetRPM = nums[i + 4];
            this.motors[i].error = nums[i + 4] - nums[i];
            this.motorDists[i] = nums[i + 8];
          }

          if (this.prevDists) {
            const dd1 = this.motorDists[0] - this.prevDists[0];
            const dd2 = this.motorDists[1] - this.prevDists[1];
            const dd3 = this.motorDists[2] - this.prevDists[2];
            const dd4 = this.motorDists[3] - this.prevDists[3];

            const dBodyY = (dd1 + dd2 + dd3 + dd4) / 4;
            const dBodyX = (gConfig.latSign * (dd1 - dd2 - dd3 + dd4)) / 4 / gConfig.lateralScale;
            const dTheta = (gConfig.yawSign * (-dd1 + dd2 - dd3 + dd4)) / 4 / Math.max(0.01, gConfig.robotRadius);

            const midTheta = this.pose.theta + dTheta * 0.5;
            const cosT = Math.cos(midTheta);
            const sinT = Math.sin(midTheta);

            this.pose.x += dBodyX * cosT - dBodyY * sinT;
            this.pose.y += dBodyX * sinT + dBodyY * cosT;
            this.pose.theta += dTheta;
            this.pose.vx = dBodyX / dt;
            this.pose.vy = dBodyY / dt;
            this.pose.omega = dTheta / dt;

            const last = this.poseTrail[this.poseTrail.length - 1];
            if (!last || Math.hypot(this.pose.x - last.x, this.pose.y - last.y) >= 0.015) {
              this.poseTrail.push({ x: this.pose.x, y: this.pose.y });
              if (this.poseTrail.length > 600) this.poseTrail.shift();
            }
          }
          this.prevDists = [...this.motorDists];

          this.rpmHistory.push({
            t: (now - this.startMs) / 1000,
            fl: nums[0],
            fr: nums[1],
            rl: nums[2],
            rr: nums[3],
            flTarget: nums[4],
            frTarget: nums[5],
            rlTarget: nums[6],
            rrTarget: nums[7],
          });
          if (this.rpmHistory.length > 180) this.rpmHistory.shift();
        }
        return;
      }

      if (frame.topic === '/motor_status') {
        const text = typeof frame.msg.data === 'string' ? frame.msg.data : '';
        this.latestMotorStatus = text;
        const m = text.match(/Task:(\d)/);
        if (m) {
          this.taskActive = m[1] === '1';
        }
        return;
      }

      if (frame.topic === '/config_info') {
        const jsonStr = typeof frame.msg.data === 'string' ? frame.msg.data : '';
        this.latestConfigInfo = jsonStr;
        if (jsonStr) {
          configApply(jsonStr);
          this.addLog('PUB', '/config_info', 'std_msgs/String', jsonStr);
        }
        return;
      }

      if (frame.topic === '/wifi_status') {
        const jsonStr = typeof frame.msg.data === 'string' ? frame.msg.data : '';
        this.latestWifiStatus = jsonStr;
        try {
          const obj = JSON.parse(jsonStr) as {
            status?: WifiStatusCode;
            code?: number;
            ssid?: string;
            ip?: string;
            rssi?: number;
            mac?: string;
            transport?: 'wifi' | 'serial';
            active_transport?: 'wifi' | 'serial';
            agent_ip?: string;
            agent_port?: number;
            ros_connected?: boolean;
          };
          if (obj.status) this.wifiStatus = obj.status;
          if (typeof obj.code === 'number') this.wifiCode = obj.code;
          if (typeof obj.ip === 'string') this.wifiIp = obj.ip;
          if (typeof obj.rssi === 'number') this.wifiRssi = obj.rssi;
          if (typeof obj.mac === 'string') this.wifiMac = obj.mac;
          if (obj.active_transport) {
            this.activeWifiTransport = obj.active_transport === 'wifi';
          }
          if (obj.transport) {
            gConfig.useWifiTransport = obj.transport === 'wifi';
          }
          if (typeof obj.ssid === 'string') gConfig.wifiSsid = obj.ssid;
          if (typeof obj.agent_ip === 'string') gConfig.agentIp = obj.agent_ip;
          if (typeof obj.agent_port === 'number') gConfig.agentPort = obj.agent_port;
          this.agentState = obj.ros_connected ? 'AGENT_CONNECTED' : 'WAITING_AGENT';
          this.addLog('PUB', '/wifi_status', 'std_msgs/String', jsonStr);
        } catch {
          // ignore malformed json
        }
      }
    } catch {
      // ignore invalid frames
    }
  }

  async connectWebSerial(baudRate = 115200): Promise<void> {
    const nav = navigator as NavigatorWithSerial;
    if (!nav.serial) {
      this.webSerialState = 'error';
      this.webSerialError = 'Web Serial API requires Chrome/Edge over HTTPS or localhost';
      this.addLog('SYS', 'USB Serial', 'error', this.webSerialError);
      return;
    }

    try {
      await this.disconnectWebSerial();
      this.webSerialState = 'connecting';
      this.webSerialError = null;
      const port = await nav.serial.requestPort();
      await port.open({ baudRate });
      this.serialPort = port;
      this.webSerialState = 'connected';
      this.addLog('SYS', 'USB Serial', 'connected', `Opened USB Serial port at ${baudRate} baud`);
      void this.readSerialLoop(port);
    } catch (err) {
      this.webSerialState = 'error';
      this.webSerialError = err instanceof Error ? err.message : 'Serial port open cancelled or failed';
      this.addLog('SYS', 'USB Serial', 'error', this.webSerialError);
    }
  }

  private async readSerialLoop(port: SerialPortLike): Promise<void> {
    if (!port.readable) return;
    const reader = port.readable.getReader();
    this.serialReader = reader;
    const decoder = new TextDecoder();
    let xrceCount = 0;

    try {
      while (this.serialPort === port) {
        const { value, done } = await reader.read();
        if (done) break;
        if (!value || value.length === 0) continue;

        if (value[0] === 0x7e) {
          xrceCount++;
          if (xrceCount % 25 === 1) {
            this.addLog('PUB', 'USB Serial', 'xrce', `Receiving XRCE-DDS binary frames (${value.length} B)`);
          }
        } else {
          const text = decoder.decode(value, { stream: true }).trim();
          if (text) {
            this.addLog('PUB', 'USB Serial', 'uart', text);
          }
        }
      }
    } catch {
      // reader cancelled or port closed
    } finally {
      reader.releaseLock();
      if (this.serialReader === reader) {
        this.serialReader = null;
      }
    }
  }

  async sendWebSerialLine(cmd: string): Promise<boolean> {
    if (!this.serialPort || !this.serialPort.writable) {
      this.addLog('SYS', 'USB Serial', 'dropped', 'USB Serial port is not connected');
      return false;
    }
    const writer = this.serialPort.writable.getWriter();
    try {
      const bytes = new TextEncoder().encode(`${cmd.trim()}\n`);
      await writer.write(bytes);
      this.addLog('SUB', 'USB Serial', 'uart', cmd.trim());
      return true;
    } finally {
      writer.releaseLock();
    }
  }

  async disconnectWebSerial(): Promise<void> {
    if (this.serialReader) {
      try {
        await this.serialReader.cancel();
      } catch {
        // ignore
      }
      this.serialReader = null;
    }
    if (this.serialPort) {
      try {
        await this.serialPort.close();
      } catch {
        // ignore
      }
      this.serialPort = null;
    }
    this.webSerialState = 'disconnected';
  }

  getSnapshot(): RosSnapshot {
    return {
      agentState: this.agentState,
      activeWifiTransport: this.activeWifiTransport,
      wifiStatus: this.wifiStatus,
      wifiCode: this.wifiCode,
      wifiIp: this.wifiIp,
      wifiRssi: this.wifiRssi,
      wifiMac: this.wifiMac,
      serialAgentOnline: this.webSerialState === 'connected',
      udpAgentOnline: this.rosBridgeState === 'connected',
      pingFailCount: 0,
      bootHoldProgress: 0,
      motorInfo: [...this.latestMotorInfo],
      motorStatus: this.latestMotorStatus,
      configInfoJson: this.latestConfigInfo,
      wifiStatusJson: this.latestWifiStatus,
      logs: [...this.logs],
    };
  }
}

export const realityStore = new RealityStore();
