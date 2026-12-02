export interface RobotConfig {
  // Encoder & motor drive parameters
  pulsesPerRev: number;
  pwmDeadzone: number;
  pidIntervalMs: number;
  maxRpm: number;
  keyRpm: number;

  // Mecanum kinematics & heading stabilization parameters
  wheelDiameter: number;
  wheelCircum: number; // Derived: Math.PI * wheelDiameter
  lateralScale: number;
  robotRadius: number;
  topView: 'o_top' | 'x_top'; // Independent top-view wheel roller layout diagram
  latSign: number; // -1: O-top (X-ground), +1: X-top (O-ground)
  yawSign: number; // +1 or -1: turning torque sign
  yawKp: number; // Heading-hold closed-loop gain (0 = off)

  // Per-wheel motor & encoder polarity (0 = normal, 1 = inverted)
  invFl: number;
  invFr: number;
  invRl: number;
  invRr: number;
  encFl: number;
  encFr: number;
  encRl: number;
  encRr: number;

  // PID parameters
  kp: number;
  ki: number;
  kd: number;
  rpmFilterAlpha: number;
  integralLimit: number;

  // micro-ROS publish intervals (ms)
  infoPubIntervalMs: number;
  statusPubIntervalMs: number;
  configPubIntervalMs: number;
  wifiPubIntervalMs: number;

  // Wi-Fi & transport config
  wifiSsid: string;
  wifiPassword: string;
  agentIp: string;
  agentPort: number;
  useWifiTransport: boolean;
}

export interface ConfigApplyResult {
  changed: boolean;
  requestGet: boolean;
  wifiChanged: boolean;
  transportChanged: boolean;
}

export interface ConfigFieldMeta {
  name: keyof NumericConfigMap;
  alias: string;
  label: string;
  unit: string;
  group: 'encoder' | 'kinematics' | 'pid' | 'telemetry';
  type: 'float' | 'int' | 'ulong';
  minVal: number;
  maxVal: number;
  step: number;
  description: string;
}

type NumericConfigMap = {
  ppr: 'pulsesPerRev';
  deadzone: 'pwmDeadzone';
  pid_ms: 'pidIntervalMs';
  max_rpm: 'maxRpm';
  key_rpm: 'keyRpm';
  wheel_d: 'wheelDiameter';
  lat_scale: 'lateralScale';
  radius: 'robotRadius';
  lat_sign: 'latSign';
  yaw_sign: 'yawSign';
  yaw_kp: 'yawKp';
  inv_fl: 'invFl';
  inv_fr: 'invFr';
  inv_rl: 'invRl';
  inv_rr: 'invRr';
  enc_fl: 'encFl';
  enc_fr: 'encFr';
  enc_rl: 'encRl';
  enc_rr: 'encRr';
  kp: 'kp';
  ki: 'ki';
  kd: 'kd';
  alpha: 'rpmFilterAlpha';
  i_lim: 'integralLimit';
  info_ms: 'infoPubIntervalMs';
  status_ms: 'statusPubIntervalMs';
  cfg_ms: 'configPubIntervalMs';
  wifi_ms: 'wifiPubIntervalMs';
};

export const NVS_NAMESPACE = 'car_cfg';

export const CONFIG_FIELDS: Array<
  ConfigFieldMeta & { prop: NumericConfigMap[keyof NumericConfigMap] }
> = [
  {
    name: 'ppr',
    alias: 'pulses_per_rev',
    prop: 'pulsesPerRev',
    label: 'Pulses / Rev',
    unit: 'ppr',
    group: 'encoder',
    type: 'float',
    minVal: 1,
    maxVal: 100000,
    step: 1,
    description: 'Encoder pulses per wheel revolution',
  },
  {
    name: 'deadzone',
    alias: 'pwm_deadzone',
    prop: 'pwmDeadzone',
    label: 'PWM Deadzone',
    unit: 'duty',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 255,
    step: 1,
    description: 'Minimum 8-bit PWM deadzone offset',
  },
  {
    name: 'pid_ms',
    alias: 'pid_interval_ms',
    prop: 'pidIntervalMs',
    label: 'PID Interval',
    unit: 'ms',
    group: 'encoder',
    type: 'ulong',
    minVal: 1,
    maxVal: 1000,
    step: 1,
    description: 'PID & displacement task update period',
  },
  {
    name: 'max_rpm',
    alias: 'max_rpm',
    prop: 'maxRpm',
    label: 'Max Wheel RPM',
    unit: 'rpm',
    group: 'encoder',
    type: 'float',
    minVal: 1,
    maxVal: 1000,
    step: 1,
    description: 'Maximum allowed wheel RPM ceiling',
  },
  {
    name: 'key_rpm',
    alias: 'key_rpm',
    prop: 'keyRpm',
    label: 'Key / Task RPM',
    unit: 'rpm',
    group: 'encoder',
    type: 'float',
    minVal: 1,
    maxVal: 1000,
    step: 1,
    description: 'Default RPM for keyboard & displacement commands',
  },
  {
    name: 'wheel_d',
    alias: 'wheel_diameter',
    prop: 'wheelDiameter',
    label: 'Wheel Diameter',
    unit: 'm',
    group: 'kinematics',
    type: 'float',
    minVal: 0.01,
    maxVal: 1.0,
    step: 0.001,
    description: 'Mecanum wheel outer diameter (recomputes circumference)',
  },
  {
    name: 'lat_scale',
    alias: 'lateral_scale',
    prop: 'lateralScale',
    label: 'Lateral Scale',
    unit: 'ratio',
    group: 'kinematics',
    type: 'float',
    minVal: 0.1,
    maxVal: 5.0,
    step: 0.01,
    description: 'Lateral odometry/displacement slip compensation factor',
  },
  {
    name: 'radius',
    alias: 'robot_radius',
    prop: 'robotRadius',
    label: 'Robot Radius (Lx+Ly)',
    unit: 'm',
    group: 'kinematics',
    type: 'float',
    minVal: 0.01,
    maxVal: 2.0,
    step: 0.005,
    description: 'Effective turning radius for angular.z scaling',
  },
  {
    name: 'lat_sign',
    alias: 'lateral_sign',
    prop: 'latSign',
    label: 'Lateral Sign',
    unit: '±1',
    group: 'kinematics',
    type: 'int',
    minVal: -1,
    maxVal: 1,
    step: 2,
    description: '-1 for O-top (X-ground), +1 for X-top (O-ground)',
  },
  {
    name: 'yaw_sign',
    alias: 'turn_sign',
    prop: 'yawSign',
    label: 'Yaw Torque Sign',
    unit: '±1',
    group: 'kinematics',
    type: 'int',
    minVal: -1,
    maxVal: 1,
    step: 2,
    description: 'Turning torque direction (+1 standard CCW/CW, -1 inverted)',
  },
  {
    name: 'yaw_kp',
    alias: 'heading_kp',
    prop: 'yawKp',
    label: 'Heading Hold Kp',
    unit: '1/s',
    group: 'kinematics',
    type: 'float',
    minVal: 0,
    maxVal: 20,
    step: 0.1,
    description: 'Closed-loop yaw drift suppression gain (0 = off)',
  },
  {
    name: 'inv_fl',
    alias: 'fl_inv',
    prop: 'invFl',
    label: 'FL Motor Polarity',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Invert Front-Left motor & encoder polarity',
  },
  {
    name: 'inv_fr',
    alias: 'fr_inv',
    prop: 'invFr',
    label: 'FR Motor Polarity',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Invert Front-Right motor & encoder polarity',
  },
  {
    name: 'inv_rl',
    alias: 'rl_inv',
    prop: 'invRl',
    label: 'RL Motor Polarity',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Invert Rear-Left motor & encoder polarity',
  },
  {
    name: 'inv_rr',
    alias: 'rr_inv',
    prop: 'invRr',
    label: 'RR Motor Polarity',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Invert Rear-Right motor & encoder polarity',
  },
  {
    name: 'enc_fl',
    alias: 'fl_enc_inv',
    prop: 'encFl',
    label: 'FL Encoder Flip',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Flip Front-Left encoder direction only',
  },
  {
    name: 'enc_fr',
    alias: 'fr_enc_inv',
    prop: 'encFr',
    label: 'FR Encoder Flip',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Flip Front-Right encoder direction only',
  },
  {
    name: 'enc_rl',
    alias: 'rl_enc_inv',
    prop: 'encRl',
    label: 'RL Encoder Flip',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Flip Rear-Left encoder direction only',
  },
  {
    name: 'enc_rr',
    alias: 'rr_enc_inv',
    prop: 'encRr',
    label: 'RR Encoder Flip',
    unit: '0/1',
    group: 'encoder',
    type: 'int',
    minVal: 0,
    maxVal: 1,
    step: 1,
    description: 'Flip Rear-Right encoder direction only',
  },
  {
    name: 'kp',
    alias: 'kp',
    prop: 'kp',
    label: 'Proportional (Kp)',
    unit: '',
    group: 'pid',
    type: 'float',
    minVal: 0,
    maxVal: 100,
    step: 0.05,
    description: 'PID proportional gain',
  },
  {
    name: 'ki',
    alias: 'ki',
    prop: 'ki',
    label: 'Integral (Ki)',
    unit: '',
    group: 'pid',
    type: 'float',
    minVal: 0,
    maxVal: 100,
    step: 0.05,
    description: 'PID integral gain',
  },
  {
    name: 'kd',
    alias: 'kd',
    prop: 'kd',
    label: 'Derivative (Kd)',
    unit: '',
    group: 'pid',
    type: 'float',
    minVal: 0,
    maxVal: 100,
    step: 0.01,
    description: 'PID derivative gain',
  },
  {
    name: 'alpha',
    alias: 'rpm_filter_alpha',
    prop: 'rpmFilterAlpha',
    label: 'RPM Filter Alpha',
    unit: '',
    group: 'pid',
    type: 'float',
    minVal: 0.01,
    maxVal: 1.0,
    step: 0.01,
    description: 'Low-pass filter coefficient on raw encoder RPM',
  },
  {
    name: 'i_lim',
    alias: 'integral_limit',
    prop: 'integralLimit',
    label: 'Integral Clamp',
    unit: '',
    group: 'pid',
    type: 'float',
    minVal: 0,
    maxVal: 1000,
    step: 5,
    description: 'PID integral anti-windup clamp',
  },
  {
    name: 'info_ms',
    alias: 'info_pub_ms',
    prop: 'infoPubIntervalMs',
    label: '/motor_info Rate',
    unit: 'ms',
    group: 'telemetry',
    type: 'ulong',
    minVal: 10,
    maxVal: 10000,
    step: 10,
    description: 'Publish interval for /motor_info (Float32MultiArray[12])',
  },
  {
    name: 'status_ms',
    alias: 'status_pub_ms',
    prop: 'statusPubIntervalMs',
    label: '/motor_status Rate',
    unit: 'ms',
    group: 'telemetry',
    type: 'ulong',
    minVal: 20,
    maxVal: 10000,
    step: 10,
    description: 'Publish interval for /motor_status string',
  },
  {
    name: 'cfg_ms',
    alias: 'config_pub_ms',
    prop: 'configPubIntervalMs',
    label: '/config_info Rate',
    unit: 'ms',
    group: 'telemetry',
    type: 'ulong',
    minVal: 0,
    maxVal: 60000,
    step: 100,
    description: 'Periodic /config_info publish interval (0 = on-demand only)',
  },
  {
    name: 'wifi_ms',
    alias: 'wifi_pub_ms',
    prop: 'wifiPubIntervalMs',
    label: '/wifi_status Rate',
    unit: 'ms',
    group: 'telemetry',
    type: 'ulong',
    minVal: 0,
    maxVal: 60000,
    step: 100,
    description: 'Periodic /wifi_status publish interval (0 = on-demand/state-change)',
  },
];

export function constrain(val: number, min: number, max: number): number {
  if (Number.isNaN(val)) return min;
  return Math.min(max, Math.max(min, val));
}

export function isValidIpv4(ip: string): boolean {
  const parts = ip.trim().split('.');
  if (parts.length !== 4) return false;
  return parts.every((p) => {
    if (!/^\d+$/.test(p)) return false;
    const n = Number(p);
    return n >= 0 && n <= 255;
  });
}

export function createDefaultConfig(): RobotConfig {
  const cfg: RobotConfig = {
    pulsesPerRev: 616.0,
    pwmDeadzone: 15,
    pidIntervalMs: 20,
    maxRpm: 135.0,
    keyRpm: 80.0,

    wheelDiameter: 0.08,
    wheelCircum: Math.PI * 0.08,
    lateralScale: 1.05,
    robotRadius: 0.18,
    topView: 'o_top',
    latSign: -1,
    yawSign: 1,
    yawKp: 0.0,

    invFl: 0,
    invFr: 1,
    invRl: 1,
    invRr: 1,
    encFl: 0,
    encFr: 0,
    encRl: 0,
    encRr: 0,

    kp: 1.2,
    ki: 1.8,
    kd: 0.05,
    rpmFilterAlpha: 0.25,
    integralLimit: 130.0,

    infoPubIntervalMs: 50,
    statusPubIntervalMs: 250,
    configPubIntervalMs: 2000,
    wifiPubIntervalMs: 1000,

    wifiSsid: '',
    wifiPassword: '',
    agentIp: '192.168.1.100',
    agentPort: 8888,
    useWifiTransport: false,
  };
  return syncDerived(cfg);
}

export function syncDerived(cfg: RobotConfig): RobotConfig {
  cfg.wheelCircum = Math.PI * cfg.wheelDiameter;
  if (cfg.keyRpm > cfg.maxRpm) {
    cfg.keyRpm = cfg.maxRpm;
  }
  cfg.topView = cfg.topView === 'x_top' ? 'x_top' : 'o_top';
  cfg.latSign = cfg.latSign < 0 ? -1 : 1;
  cfg.yawSign = cfg.yawSign < 0 ? -1 : 1;
  cfg.invFl = cfg.invFl ? 1 : 0;
  cfg.invFr = cfg.invFr ? 1 : 0;
  cfg.invRl = cfg.invRl ? 1 : 0;
  cfg.invRr = cfg.invRr ? 1 : 0;
  cfg.encFl = cfg.encFl ? 1 : 0;
  cfg.encFr = cfg.encFr ? 1 : 0;
  cfg.encRl = cfg.encRl ? 1 : 0;
  cfg.encRr = cfg.encRr ? 1 : 0;
  return cfg;
}

export const gConfig: RobotConfig = createDefaultConfig();

export function configReset(): void {
  Object.assign(gConfig, createDefaultConfig());
}

export function configLoad(): boolean {
  try {
    const raw = window.localStorage.getItem(NVS_NAMESPACE);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<RobotConfig>;
    for (const f of CONFIG_FIELDS) {
      const val = parsed[f.prop];
      if (typeof val === 'number' && Number.isFinite(val)) {
        const clamped = constrain(val, f.minVal, f.maxVal);
        (gConfig[f.prop] as number) =
          f.type === 'float' ? clamped : Math.round(clamped);
      }
    }
    if (typeof parsed.wifiSsid === 'string') {
      gConfig.wifiSsid = parsed.wifiSsid.slice(0, 32);
    }
    if (typeof parsed.wifiPassword === 'string') {
      gConfig.wifiPassword = parsed.wifiPassword.slice(0, 64);
    }
    if (typeof parsed.agentIp === 'string' && isValidIpv4(parsed.agentIp)) {
      gConfig.agentIp = parsed.agentIp.trim();
    }
    if (typeof parsed.agentPort === 'number' && Number.isFinite(parsed.agentPort)) {
      gConfig.agentPort = Math.round(constrain(parsed.agentPort, 1, 65535));
    }
    if (parsed.topView === 'x_top' || parsed.topView === 'o_top') {
      gConfig.topView = parsed.topView;
    }
    if (typeof parsed.useWifiTransport === 'boolean') {
      gConfig.useWifiTransport = parsed.useWifiTransport;
    }
    syncDerived(gConfig);
    return true;
  } catch {
    return false;
  }
}

export function configSave(): boolean {
  try {
    window.localStorage.setItem(NVS_NAMESPACE, JSON.stringify(gConfig));
    return true;
  } catch {
    return false;
  }
}

export function hasSavedNvsConfig(): boolean {
  try {
    return window.localStorage.getItem(NVS_NAMESPACE) !== null;
  } catch {
    return false;
  }
}

export function configInit(): void {
  configReset();
  configLoad();
}

function cleanToken(tok: string): string {
  let out = tok.trim();
  if (
    out.length >= 2 &&
    ((out.startsWith('"') && out.endsWith('"')) ||
      (out.startsWith("'") && out.endsWith("'")))
  ) {
    out = out.slice(1, -1);
    out = out.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }
  return out;
}

function isTruthy(val: string): boolean {
  const v = val.trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

function isFalsy(val: string): boolean {
  const v = val.trim().toLowerCase();
  return v === '0' || v === 'false' || v === 'no' || v === 'off';
}

function findKeyValueSeparator(pair: string): number {
  let quote = '';
  let escaped = false;
  for (let i = 0; i < pair.length; i++) {
    const c = pair[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (c === '\\' && quote !== '') {
      escaped = true;
      continue;
    }
    if (c === '"' || c === "'") {
      if (quote === '') quote = c;
      else if (quote === c) quote = '';
      continue;
    }
    if (quote === '' && (c === ':' || c === '=')) {
      return i;
    }
  }
  return -1;
}

function splitTopLevelPairs(src: string): string[] {
  const pairs: string[] = [];
  let quote = '';
  let escaped = false;
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (c === '\\' && quote !== '') {
      escaped = true;
      continue;
    }
    if (c === '"' || c === "'") {
      if (quote === '') quote = c;
      else if (quote === c) quote = '';
      continue;
    }
    if (quote === '' && c === ',') {
      pairs.push(src.slice(start, i));
      start = i + 1;
    }
  }
  pairs.push(src.slice(start));
  return pairs;
}

function applyNumericField(key: string, valRaw: string): boolean {
  for (const f of CONFIG_FIELDS) {
    if (key === f.name || key === f.alias) {
      const parsed = Number.parseFloat(valRaw);
      const num = Number.isFinite(parsed) ? parsed : 0;
      const clamped = constrain(num, f.minVal, f.maxVal);
      (gConfig[f.prop] as number) =
        f.type === 'float' ? clamped : Math.round(clamped);
      return true;
    }
  }
  return false;
}

export function configApply(cmd: string): {
  changed: boolean;
  result: ConfigApplyResult;
} {
  const localRes: ConfigApplyResult = {
    changed: false,
    requestGet: false,
    wifiChanged: false,
    transportChanged: false,
  };

  let s = cmd.trim();
  if (!s) {
    return { changed: false, result: localRes };
  }

  const lower = s.toLowerCase();
  if (lower === 'get') {
    localRes.requestGet = true;
    return { changed: false, result: localRes };
  }
  if (lower === 'reset') {
    const prevWifi = gConfig.useWifiTransport;
    configReset();
    localRes.changed = true;
    localRes.requestGet = true;
    localRes.wifiChanged = true;
    localRes.transportChanged = prevWifi !== gConfig.useWifiTransport;
    return { changed: true, result: localRes };
  }
  if (lower === 'save') {
    configSave();
    localRes.requestGet = true;
    return { changed: false, result: localRes };
  }
  if (lower === 'load') {
    const prevWifi = gConfig.useWifiTransport;
    const ok = configLoad();
    localRes.changed = ok;
    localRes.requestGet = true;
    localRes.wifiChanged = ok;
    localRes.transportChanged = prevWifi !== gConfig.useWifiTransport;
    return { changed: ok, result: localRes };
  }

  if (s.startsWith('{') && s.endsWith('}')) {
    s = s.slice(1, -1);
  }

  let wantSave = false;
  for (const pair of splitTopLevelPairs(s)) {
    const sep = findKeyValueSeparator(pair);
    if (sep === -1) continue;

    const key = cleanToken(pair.slice(0, sep));
    const val = cleanToken(pair.slice(sep + 1));
    const keyLower = key.toLowerCase();

    if (keyLower === 'reset' && isTruthy(val)) {
      const prevWifi = gConfig.useWifiTransport;
      configReset();
      localRes.changed = true;
      localRes.wifiChanged = true;
      if (prevWifi !== gConfig.useWifiTransport) localRes.transportChanged = true;
    } else if (keyLower === 'load' && isTruthy(val)) {
      const prevWifi = gConfig.useWifiTransport;
      if (configLoad()) {
        localRes.changed = true;
        localRes.wifiChanged = true;
        if (prevWifi !== gConfig.useWifiTransport) localRes.transportChanged = true;
      }
    } else if (keyLower === 'save' && isTruthy(val)) {
      wantSave = true;
    } else if (keyLower === 'get' && isTruthy(val)) {
      localRes.requestGet = true;
    } else if (keyLower === 'cmd') {
      const vLower = val.trim().toLowerCase();
      if (vLower === 'reset') {
        const prevWifi = gConfig.useWifiTransport;
        configReset();
        localRes.changed = true;
        localRes.wifiChanged = true;
        if (prevWifi !== gConfig.useWifiTransport) localRes.transportChanged = true;
      } else if (vLower === 'load') {
        const prevWifi = gConfig.useWifiTransport;
        if (configLoad()) {
          localRes.changed = true;
          localRes.wifiChanged = true;
          if (prevWifi !== gConfig.useWifiTransport) localRes.transportChanged = true;
        }
      } else if (vLower === 'save') {
        wantSave = true;
      } else if (vLower === 'get') {
        localRes.requestGet = true;
      }
    } else if (keyLower === 'ssid' || keyLower === 'wifi_ssid') {
      gConfig.wifiSsid = val.slice(0, 32);
      localRes.changed = true;
      localRes.wifiChanged = true;
    } else if (
      keyLower === 'password' ||
      keyLower === 'pwd' ||
      keyLower === 'psk' ||
      keyLower === 'wifi_password'
    ) {
      gConfig.wifiPassword = val.slice(0, 64);
      localRes.changed = true;
      localRes.wifiChanged = true;
    } else if (keyLower === 'agent_ip') {
      const ipStr = val.trim();
      if (isValidIpv4(ipStr)) {
        const ipDiff = gConfig.agentIp !== ipStr;
        gConfig.agentIp = ipStr;
        localRes.changed = true;
        if (ipDiff && gConfig.useWifiTransport) {
          localRes.transportChanged = true;
        }
      }
    } else if (keyLower === 'agent_port') {
      const port = Number.parseInt(val, 10);
      if (Number.isFinite(port) && port >= 1 && port <= 65535) {
        const portDiff = gConfig.agentPort !== port;
        gConfig.agentPort = port;
        localRes.changed = true;
        if (portDiff && gConfig.useWifiTransport) {
          localRes.transportChanged = true;
        }
      }
    } else if (keyLower === 'transport') {
      const vLower = val.trim().toLowerCase();
      if (vLower === 'wifi' || vLower === 'udp') {
        if (!gConfig.useWifiTransport) localRes.transportChanged = true;
        gConfig.useWifiTransport = true;
        localRes.changed = true;
      } else if (vLower === 'serial' || vLower === 'uart') {
        if (gConfig.useWifiTransport) localRes.transportChanged = true;
        gConfig.useWifiTransport = false;
        localRes.changed = true;
      }
    } else if (keyLower === 'use_wifi') {
      const next = isTruthy(val);
      if (next || isFalsy(val)) {
        if (next !== gConfig.useWifiTransport) localRes.transportChanged = true;
        gConfig.useWifiTransport = next;
        localRes.changed = true;
      }
    } else if (keyLower === 'top_view') {
      const vLower = val.trim().toLowerCase();
      if (vLower === 'o_ground' || vLower === 'x_top' || vLower === 'o' || vLower === '1') {
        gConfig.topView = 'x_top';
        localRes.changed = true;
      } else if (vLower === 'x_ground' || vLower === 'o_top' || vLower === 'x' || vLower === '0') {
        gConfig.topView = 'o_top';
        localRes.changed = true;
      }
    } else if (keyLower === 'mecanum' || keyLower === 'wheel_layout') {
      const vLower = val.trim().toLowerCase();
      const sLower = s.toLowerCase();
      const hasExplicitSign =
        sLower.includes('lat_sign') ||
        sLower.includes('lateral_sign') ||
        sLower.includes('yaw_sign') ||
        sLower.includes('turn_sign');
      if (!hasExplicitSign) {
        if (vLower === 'o_ground' || vLower === 'x_top' || vLower === 'o' || vLower === '1') {
          gConfig.topView = 'x_top';
          gConfig.latSign = 1;
          localRes.changed = true;
        } else if (vLower === 'x_ground' || vLower === 'o_top' || vLower === 'x' || vLower === '0') {
          gConfig.topView = 'o_top';
          gConfig.latSign = -1;
          localRes.changed = true;
        }
      }
    } else if (applyNumericField(keyLower, val)) {
      localRes.changed = true;
    }
  }

  if (localRes.changed) {
    syncDerived(gConfig);
    localRes.requestGet = true;
  }
  if (wantSave) {
    configSave();
    localRes.requestGet = true;
  }

  return { changed: localRes.changed, result: localRes };
}

export function configToJson(): string {
  return JSON.stringify({
    ppr: Number(gConfig.pulsesPerRev.toFixed(1)),
    deadzone: gConfig.pwmDeadzone,
    pid_ms: gConfig.pidIntervalMs,
    max_rpm: Number(gConfig.maxRpm.toFixed(1)),
    key_rpm: Number(gConfig.keyRpm.toFixed(1)),
    wheel_d: Number(gConfig.wheelDiameter.toFixed(4)),
    lat_scale: Number(gConfig.lateralScale.toFixed(3)),
    radius: Number(gConfig.robotRadius.toFixed(3)),
    lat_sign: gConfig.latSign,
    yaw_sign: gConfig.yawSign,
    yaw_kp: Number(gConfig.yawKp.toFixed(2)),
    top_view: gConfig.topView,
    mecanum: gConfig.topView,
    inv_fl: gConfig.invFl,
    inv_fr: gConfig.invFr,
    inv_rl: gConfig.invRl,
    inv_rr: gConfig.invRr,
    enc_fl: gConfig.encFl,
    enc_fr: gConfig.encFr,
    enc_rl: gConfig.encRl,
    enc_rr: gConfig.encRr,
    kp: Number(gConfig.kp.toFixed(3)),
    ki: Number(gConfig.ki.toFixed(3)),
    kd: Number(gConfig.kd.toFixed(3)),
    alpha: Number(gConfig.rpmFilterAlpha.toFixed(2)),
    i_lim: Number(gConfig.integralLimit.toFixed(1)),
    info_ms: gConfig.infoPubIntervalMs,
    status_ms: gConfig.statusPubIntervalMs,
    cfg_ms: gConfig.configPubIntervalMs,
    wifi_ms: gConfig.wifiPubIntervalMs,
    ssid: gConfig.wifiSsid,
    has_pwd: gConfig.wifiPassword.length > 0,
    agent_ip: gConfig.agentIp,
    agent_port: gConfig.agentPort,
    transport: gConfig.useWifiTransport ? 'wifi' : 'serial',
  });
}
