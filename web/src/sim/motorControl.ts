import { constrain, gConfig } from './config';

export interface MotorPinout {
  id: 'FL' | 'FR' | 'RL' | 'RR';
  label: string;
  in1: number;
  in2: number;
  pwm: number;
  encA: number;
  encB: number;
  inv: boolean;
}

export const MOTOR_PINOUTS: MotorPinout[] = [
  { id: 'FL', label: 'Front-Left (mFL)', in1: 4, in2: 5, pwm: 6, encA: 7, encB: 15, inv: false },
  { id: 'FR', label: 'Front-Right (mFR)', in1: 16, in2: 17, pwm: 18, encA: 8, encB: 9, inv: true },
  { id: 'RL', label: 'Rear-Left (mRL)', in1: 10, in2: 11, pwm: 12, encA: 13, encB: 14, inv: true },
  { id: 'RR', label: 'Rear-Right (mRR)', in1: 21, in2: 47, pwm: 48, encA: 1, encB: 2, inv: true },
];

export class Motor {
  readonly id: 'FL' | 'FR' | 'RL' | 'RR';
  readonly in1: number;
  readonly in2: number;
  readonly pwm: number;
  readonly encA: number;
  readonly encB: number;
  inv: boolean;
  encInv = false;

  targetRPM = 0;
  currentRPM = 0;
  error = 0;
  lastError = 0;
  integral = 0;
  pulses = 0;
  lastPulses = 0;
  pwmCommand = 0; // signed -255..255 for telemetry visualization
  pwmDuty = 0; // 0..255 hardware LEDC duty

  // Simulated DC motor physical state (not directly exposed to firmware logic)
  private physicalRPM = 0;
  private pulseAccumulator = 0;

  constructor(pinout: MotorPinout) {
    this.id = pinout.id;
    this.in1 = pinout.in1;
    this.in2 = pinout.in2;
    this.pwm = pinout.pwm;
    this.encA = pinout.encA;
    this.encB = pinout.encB;
    this.inv = pinout.inv;
  }

  setTarget(rpm: number): void {
    const t = constrain(rpm, -gConfig.maxRpm, gConfig.maxRpm);
    if (Math.abs(t) < 0.1 || t * this.targetRPM < 0) {
      this.integral = 0;
      this.lastError = 0;
    }
    this.targetRPM = t;
  }

  drive(val: number): void {
    if (Math.abs(this.targetRPM) < 0.1) {
      this.pwmCommand = 0;
      this.pwmDuty = 0;
      return;
    }
    const d = this.inv ? -val : val;
    if (d > 0) {
      this.pwmDuty = Math.round(constrain(d + gConfig.pwmDeadzone, 0, 255));
      this.pwmCommand = this.inv ? -this.pwmDuty : this.pwmDuty;
    } else if (d < 0) {
      this.pwmDuty = Math.round(constrain(-d + gConfig.pwmDeadzone, 0, 255));
      this.pwmCommand = this.inv ? this.pwmDuty : -this.pwmDuty;
    } else {
      this.pwmDuty = 0;
      this.pwmCommand = 0;
    }
  }

  private stepPlant(dt: number): void {
    // Physical DC motor response to H-bridge PWM & deadzone
    // If targetRPM is 0, drive sets IN1=LOW, IN2=LOW (coasting brake)
    let effectiveDrive = 0;
    if (Math.abs(this.targetRPM) >= 0.1) {
      const sign = this.pwmCommand >= 0 ? 1 : -1;
      const mag = Math.max(0, Math.abs(this.pwmCommand) - gConfig.pwmDeadzone);
      // Scale ~240 effective PWM span to ~1.35 * maxRpm steady-state unloaded speed
      const maxNoLoadRpm = Math.max(150, gConfig.maxRpm * 1.35);
      effectiveDrive = sign * (mag / (255 - Math.min(240, gConfig.pwmDeadzone))) * maxNoLoadRpm;
    }

    // First-order electro-mechanical time constant (~0.09s)
    const tau = 0.09;
    const alphaPlant = 1 - Math.exp(-dt / tau);
    this.physicalRPM += (effectiveDrive - this.physicalRPM) * alphaPlant;

    if (Math.abs(this.physicalRPM) < 0.05 && Math.abs(this.targetRPM) < 0.1) {
      this.physicalRPM = 0;
    }

    // Generate integer quadrature pulses matching firmware ISR direction & inv sign
    const logicalPulsesFloat = (this.physicalRPM / 60) * gConfig.pulsesPerRev * dt;
    const rawSignedPulsesFloat = this.inv ? -logicalPulsesFloat : logicalPulsesFloat;
    this.pulseAccumulator += rawSignedPulsesFloat;
    const deltaPulses = Math.trunc(this.pulseAccumulator);
    this.pulseAccumulator -= deltaPulses;
    this.pulses += deltaPulses;
  }

  update(dt: number): void {
    if (dt <= 0) return;

    this.stepPlant(dt);

    const cur = this.pulses;
    let dp = cur - this.lastPulses;
    this.lastPulses = cur;
    if (this.inv !== this.encInv) dp = -dp;

    const raw = (dp / gConfig.pulsesPerRev) / dt * 60;
    const alpha = gConfig.rpmFilterAlpha;
    this.currentRPM = (1 - alpha) * this.currentRPM + alpha * raw;

    this.error = this.targetRPM - this.currentRPM;
    this.integral = constrain(
      this.integral + this.error * dt,
      -gConfig.integralLimit,
      gConfig.integralLimit
    );
    const deriv = (this.error - this.lastError) / dt;
    this.lastError = this.error;

    this.drive(Math.trunc(gConfig.kp * this.error + gConfig.ki * this.integral + gConfig.kd * deriv));
  }

  dist(): number {
    let p = this.pulses;
    if (this.inv !== this.encInv) p = -p;
    return (p / gConfig.pulsesPerRev) * gConfig.wheelCircum;
  }

  reset(): void {
    this.targetRPM = 0;
    this.currentRPM = 0;
    this.error = 0;
    this.lastError = 0;
    this.integral = 0;
    this.pulses = 0;
    this.lastPulses = 0;
    this.pwmCommand = 0;
    this.pwmDuty = 0;
    this.physicalRPM = 0;
    this.pulseAccumulator = 0;
  }
}

export interface RobotPose {
  x: number; // world meters (+X = right/east in top-down view, or ROS world)
  y: number; // world meters (+Y = forward/north)
  theta: number; // heading radians (0 = facing +Y)
  vx: number; // body right velocity m/s
  vy: number; // body forward velocity m/s
  omega: number; // angular velocity rad/s CCW
}

export interface RpmSample {
  t: number;
  fl: number;
  fr: number;
  rl: number;
  rr: number;
  flTarget: number;
  frTarget: number;
  rlTarget: number;
  rrTarget: number;
}

export const mFL = new Motor(MOTOR_PINOUTS[0]);
export const mFR = new Motor(MOTOR_PINOUTS[1]);
export const mRL = new Motor(MOTOR_PINOUTS[2]);
export const mRR = new Motor(MOTOR_PINOUTS[3]);

export const motors = [mFL, mFR, mRL, mRR] as const;

export const taskState = {
  taskActive: false,
  tX: 0,
  tY: 0,
  tVel: 0,
  sFL: 0,
  sFR: 0,
  sRL: 0,
  sRR: 0,
  curX: 0,
  curY: 0,
  remaining: 0,
};

export const robotPose: RobotPose = {
  x: 0,
  y: 0,
  theta: 0,
  vx: 0,
  vy: 0,
  omega: 0,
};

export const poseTrail: Array<{ x: number; y: number }> = [{ x: 0, y: 0 }];
export const rpmHistory: RpmSample[] = [];

let prevDistFL = 0;
let prevDistFR = 0;
let prevDistRL = 0;
let prevDistRR = 0;
let tPid = 0;
let simStartMs = 0;

let yawHoldActive = false;
let holdVx = 0;
let holdVy = 0;
let holdFL = 0;
let holdFR = 0;
let holdRL = 0;
let holdRR = 0;

function computeYawCorrection(
  refFL: number,
  refFR: number,
  refRL: number,
  refRR: number,
  maxCorrRpm: number
): number {
  if (gConfig.yawKp <= 0 || gConfig.wheelCircum <= 0.001) return 0;
  const d1 = mFL.dist() - refFL;
  const d2 = mFR.dist() - refFR;
  const d3 = mRL.dist() - refRL;
  const d4 = mRR.dist() - refRR;
  const errYawDist = (gConfig.yawSign * (-d1 + d2 - d3 + d4)) / 4;
  const errYawRpm = (errYawDist / gConfig.wheelCircum) * 60;
  return constrain(-gConfig.yawKp * errYawRpm, -maxCorrRpm, maxCorrRpm);
}

export function setWheels(fl: number, fr: number, rl: number, rr: number): void {
  const m = Math.max(Math.abs(fl), Math.abs(fr), Math.abs(rl), Math.abs(rr));
  if (m > gConfig.maxRpm && m > 0) {
    const s = gConfig.maxRpm / m;
    fl *= s;
    fr *= s;
    rl *= s;
    rr *= s;
  }
  mFL.setTarget(fl);
  mFR.setTarget(fr);
  mRL.setTarget(rl);
  mRR.setTarget(rr);
}

export function stopAll(): void {
  taskState.taskActive = false;
  yawHoldActive = false;
  setWheels(0, 0, 0, 0);
}

export function moveOmni(vx: number, vy: number, vw: number): void {
  const lx = vx * gConfig.latSign;
  const lw = vw * gConfig.yawSign;
  setWheels(vy + lx - lw, vy - lx + lw, vy - lx - lw, vy + lx + lw);
}

export function moveTwist(linearX: number, linearY: number, angularZ: number): void {
  taskState.taskActive = false;
  if (Math.abs(linearX) < 1e-4 && Math.abs(linearY) < 1e-4 && Math.abs(angularZ) < 1e-4) {
    stopAll();
    return;
  }
  // ROS REP-103: linear.x = forward(+), linear.y = left(+), angular.z = CCW(+)
  // moveOmni:    vy = forward(+), vx = right(+), vw = CCW(+)
  const msToRpm = 60 / gConfig.wheelCircum;
  const vy = linearX * msToRpm;
  const vx = -linearY * msToRpm;
  const vw = angularZ * gConfig.robotRadius * msToRpm;

  if (Math.abs(angularZ) < 1e-4 && gConfig.yawKp > 0) {
    if (!yawHoldActive) {
      holdFL = mFL.dist();
      holdFR = mFR.dist();
      holdRL = mRL.dist();
      holdRR = mRR.dist();
      yawHoldActive = true;
    }
    holdVx = vx;
    holdVy = vy;
    const spdRef = Math.max(Math.abs(vx), Math.abs(vy));
    const vwCorr = computeYawCorrection(
      holdFL,
      holdFR,
      holdRL,
      holdRR,
      Math.max(15, spdRef * 0.4)
    );
    moveOmni(vx, vy, vwCorr);
  } else {
    yawHoldActive = false;
    moveOmni(vx, vy, vw);
  }
}

export function startMove(dx: number, dy: number, vIn: number): void {
  const dist = Math.hypot(dx, dy);
  if (dist < 0.005) return;
  const rpm =
    Math.abs(vIn) <= 1.5
      ? (Math.abs(vIn) / gConfig.wheelCircum) * 60
      : Math.abs(vIn);
  taskState.tVel = constrain(rpm, 20, gConfig.maxRpm);
  taskState.tX = dx;
  taskState.tY = dy;
  taskState.sFL = mFL.dist();
  taskState.sFR = mFR.dist();
  taskState.sRL = mRL.dist();
  taskState.sRR = mRR.dist();
  taskState.curX = 0;
  taskState.curY = 0;
  taskState.remaining = dist;
  yawHoldActive = false;
  taskState.taskActive = true;
  moveOmni((dx / dist) * taskState.tVel, (dy / dist) * taskState.tVel, 0);
}

export function updateMove(): void {
  if (!taskState.taskActive) return;
  const d1 = mFL.dist() - taskState.sFL;
  const d2 = mFR.dist() - taskState.sFR;
  const d3 = mRL.dist() - taskState.sRL;
  const d4 = mRR.dist() - taskState.sRR;
  const curY = (d1 + d2 + d3 + d4) / 4;
  const curX = (gConfig.latSign * (d1 - d2 - d3 + d4)) / 4 / gConfig.lateralScale;

  taskState.curX = curX;
  taskState.curY = curY;

  const rx = taskState.tX - curX;
  const ry = taskState.tY - curY;
  const rem = Math.hypot(rx, ry);
  taskState.remaining = rem;
  const tot = Math.hypot(taskState.tX, taskState.tY);
  if (rem <= 0.01 || Math.hypot(curX, curY) >= tot) {
    stopAll();
    return;
  }
  const spd =
    taskState.tVel * (rem < 0.15 ? constrain(rem / 0.15, 0.35, 1.0) : 1.0);
  const vwCorr = computeYawCorrection(
    taskState.sFL,
    taskState.sFR,
    taskState.sRL,
    taskState.sRR,
    spd * 0.4
  );
  moveOmni((rx / rem) * spd, (ry / rem) * spd, vwCorr);
}

export function parseCmd(cmdRaw: string): boolean {
  const cmd = cmdRaw.trim();
  if (!cmd) return false;

  if (cmd.startsWith('{')) {
    try {
      const obj = JSON.parse(cmd) as { x?: number; y?: number; vel?: number };
      const x = typeof obj.x === 'number' ? obj.x : 0;
      const y = typeof obj.y === 'number' ? obj.y : 0;
      const v = typeof obj.vel === 'number' ? obj.vel : gConfig.keyRpm;
      startMove(x, y, v);
      return true;
    } catch {
      const extract = (key: string, def: number): number => {
        const re = new RegExp(`"${key}"\\s*:\\s*(-?\\d+(?:\\.\\d+)?)`);
        const m = cmd.match(re);
        return m ? Number.parseFloat(m[1]) : def;
      };
      startMove(extract('x', 0), extract('y', 0), extract('vel', gConfig.keyRpm));
      return true;
    }
  }

  if (cmd.length === 1) {
    taskState.taskActive = false;
    const k = cmd.toUpperCase();
    const v = gConfig.keyRpm;
    const d = v * 0.7071;
    if (k === '0') {
      stopAll();
      return true;
    }
    if (k === 'S') {
      yawHoldActive = false;
      moveOmni(0, 0, v * 0.8);
      return true;
    }
    if (k === 'R') {
      yawHoldActive = false;
      moveOmni(0, 0, -v * 0.8);
      return true;
    }
    let vx = 0;
    let vy = 0;
    if (k === 'W') { vx = 0; vy = v; }
    else if (k === 'X') { vx = 0; vy = -v; }
    else if (k === 'A') { vx = -v; vy = 0; }
    else if (k === 'D') { vx = v; vy = 0; }
    else if (k === 'Q') { vx = -d; vy = d; }
    else if (k === 'E') { vx = d; vy = d; }
    else if (k === 'Z') { vx = -d; vy = -d; }
    else if (k === 'C') { vx = d; vy = -d; }
    else return false;

    if (gConfig.yawKp > 0) {
      if (!yawHoldActive) {
        holdFL = mFL.dist();
        holdFR = mFR.dist();
        holdRL = mRL.dist();
        holdRR = mRR.dist();
        yawHoldActive = true;
      }
      holdVx = vx;
      holdVy = vy;
      const vwCorr = computeYawCorrection(
        holdFL,
        holdFR,
        holdRL,
        holdRR,
        Math.max(15, v * 0.4)
      );
      moveOmni(vx, vy, vwCorr);
    } else {
      yawHoldActive = false;
      moveOmni(vx, vy, 0);
    }
    return true;
  }

  const parts = cmd.split(',');
  if (parts.length >= 4) {
    const vals = parts.slice(0, 4).map((p) => Number.parseFloat(p.trim()));
    if (vals.every((n) => Number.isFinite(n))) {
      taskState.taskActive = false;
      yawHoldActive = false;
      setWheels(vals[0], vals[1], vals[2], vals[3]);
      return true;
    }
  }
  return false;
}

function integratePose(dt: number): void {
  const d1 = mFL.dist();
  const d2 = mFR.dist();
  const d3 = mRL.dist();
  const d4 = mRR.dist();

  const dd1 = d1 - prevDistFL;
  const dd2 = d2 - prevDistFR;
  const dd3 = d3 - prevDistRL;
  const dd4 = d4 - prevDistRR;

  prevDistFL = d1;
  prevDistFR = d2;
  prevDistRL = d3;
  prevDistRR = d4;

  // Body-frame incremental displacements matching firmware kinematics + latSign/yawSign:
  const dBodyY = (dd1 + dd2 + dd3 + dd4) / 4; // forward (+)
  const dBodyX = (gConfig.latSign * (dd1 - dd2 - dd3 + dd4)) / 4 / gConfig.lateralScale; // right (+)
  const dTheta = (gConfig.yawSign * (-dd1 + dd2 - dd3 + dd4)) / 4 / Math.max(0.01, gConfig.robotRadius); // CCW (+)

  const midTheta = robotPose.theta + dTheta * 0.5;
  const cosT = Math.cos(midTheta);
  const sinT = Math.sin(midTheta);

  robotPose.x += dBodyX * cosT - dBodyY * sinT;
  robotPose.y += dBodyX * sinT + dBodyY * cosT;
  robotPose.theta += dTheta;
  robotPose.vx = dBodyX / dt;
  robotPose.vy = dBodyY / dt;
  robotPose.omega = dTheta / dt;

  const last = poseTrail[poseTrail.length - 1];
  if (!last || Math.hypot(robotPose.x - last.x, robotPose.y - last.y) >= 0.015) {
    poseTrail.push({ x: robotPose.x, y: robotPose.y });
    if (poseTrail.length > 600) poseTrail.shift();
  }
}

function syncMotorPolarity(): void {
  mFL.inv = gConfig.invFl !== 0;
  mFR.inv = gConfig.invFr !== 0;
  mRL.inv = gConfig.invRl !== 0;
  mRR.inv = gConfig.invRr !== 0;
  mFL.encInv = gConfig.encFl !== 0;
  mFR.encInv = gConfig.encFr !== 0;
  mRL.encInv = gConfig.encRl !== 0;
  mRR.encInv = gConfig.encRr !== 0;
}

export function motorInit(nowMs: number): void {
  syncMotorPolarity();
  simStartMs = nowMs;
  tPid = nowMs;
  prevDistFL = 0;
  prevDistFR = 0;
  prevDistRL = 0;
  prevDistRR = 0;
}

export function resetArenaPose(): void {
  stopAll();
  for (const m of motors) m.reset();
  prevDistFL = 0;
  prevDistFR = 0;
  prevDistRL = 0;
  prevDistRR = 0;
  robotPose.x = 0;
  robotPose.y = 0;
  robotPose.theta = 0;
  robotPose.vx = 0;
  robotPose.vy = 0;
  robotPose.omega = 0;
  poseTrail.length = 0;
  poseTrail.push({ x: 0, y: 0 });
  rpmHistory.length = 0;
}

export function motorUpdate(nowMs: number): boolean {
  if (nowMs - tPid >= gConfig.pidIntervalMs) {
    const dt = (nowMs - tPid) / 1000;
    tPid = nowMs;
    syncMotorPolarity();
    if (taskState.taskActive) {
      updateMove();
    } else if (yawHoldActive) {
      const spdRef = Math.max(Math.abs(holdVx), Math.abs(holdVy));
      const vwCorr = computeYawCorrection(
        holdFL,
        holdFR,
        holdRL,
        holdRR,
        Math.max(15, spdRef * 0.4)
      );
      moveOmni(holdVx, holdVy, vwCorr);
    }
    mFL.update(dt);
    mFR.update(dt);
    mRL.update(dt);
    mRR.update(dt);
    integratePose(dt);

    rpmHistory.push({
      t: (nowMs - simStartMs) / 1000,
      fl: mFL.currentRPM,
      fr: mFR.currentRPM,
      rl: mRL.currentRPM,
      rr: mRR.currentRPM,
      flTarget: mFL.targetRPM,
      frTarget: mFR.targetRPM,
      rlTarget: mRL.targetRPM,
      rrTarget: mRR.targetRPM,
    });
    if (rpmHistory.length > 180) rpmHistory.shift();
    return true;
  }
  return false;
}
