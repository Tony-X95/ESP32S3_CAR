import React, { useEffect, useState } from 'react';
import {
  ArrowDown,
  ArrowDownLeft,
  ArrowDownRight,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpLeft,
  ArrowUpRight,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Gamepad2,
  Keyboard,
  Navigation,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Square,
} from 'lucide-react';
import { gConfig } from '../sim/config';
import {
  dispatchDisplacementMove,
  dispatchMotorCmd,
  dispatchStopAll,
  dispatchTwist,
  dispatchWheelCmd,
  getActiveMotors,
  getActiveTaskView,
  type RuntimeMode,
} from '../sim/runtime';
import { VectorJoystick } from './VectorJoystick';

interface DriveControlPanelProps {
  mode: RuntimeMode;
  agentConnected: boolean;
}

export const DriveControlPanel: React.FC<DriveControlPanelProps> = ({
  mode,
  agentConnected,
}) => {
  const [driveMode, setDriveMode] = useState<'stick' | 'pad'>(() =>
    typeof window !== 'undefined' && window.innerWidth < 1024 ? 'stick' : 'pad'
  );
  const [showPrecisionModules, setShowPrecisionModules] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [keyboardCapture, setKeyboardCapture] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);
  const [stickTelemetry, setStickTelemetry] = useState({
    magPct: 0,
    headingDeg: 0,
    cmdVx: 0,
    cmdVy: 0,
  });

  // /cmd_vel Twist sliders
  const [linearX, setLinearX] = useState(0);
  const [linearY, setLinearY] = useState(0);
  const [angularZ, setAngularZ] = useState(0);

  // Displacement target
  const [dispX, setDispX] = useState(0.0);
  const [dispY, setDispY] = useState(0.5);
  const [dispVel, setDispVel] = useState(0.3);

  // Direct wheel RPM overrides
  const [wheelTargets, setWheelTargets] = useState<[number, number, number, number]>([
    60, 60, 60, 60,
  ]);

  const pulseHaptic = (ms = 10) => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(ms);
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (!keyboardCapture) return;

    const triggerCw = () => {
      setActiveKey('R');
      if (mode === 'simulation') {
        dispatchMotorCmd('R');
      } else {
        const cwRadPerSec =
          (gConfig.keyRpm * 0.8 * gConfig.wheelCircum) /
          60 /
          Math.max(0.01, gConfig.robotRadius);
        dispatchTwist(0, 0, -cwRadPerSec);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const key = e.key === ' ' ? '0' : e.key.toUpperCase();
      if (key === 'R') {
        e.preventDefault();
        triggerCw();
        return;
      }
      if ('WXADQEZCS0'.includes(key) && key.length === 1) {
        e.preventDefault();
        setActiveKey(key);
        dispatchMotorCmd(key);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const key = e.key.toUpperCase();
      if ('WXADQEZCSR'.includes(key) && key.length === 1) {
        setActiveKey(null);
        dispatchStopAll();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, [keyboardCapture, mode]);

  const triggerKeyCmd = (cmd: string) => {
    pulseHaptic(10);
    setActiveKey(cmd);
    dispatchMotorCmd(cmd);
  };

  const releaseKeyCmd = () => {
    setActiveKey(null);
    dispatchStopAll();
  };

  const triggerSpinCW = () => {
    pulseHaptic(10);
    setActiveKey('R');
    if (mode === 'simulation') {
      dispatchMotorCmd('R');
    } else {
      const cwRadPerSec =
        (gConfig.keyRpm * 0.8 * gConfig.wheelCircum) /
        60 /
        Math.max(0.01, gConfig.robotRadius);
      dispatchTwist(0, 0, -cwRadPerSec);
    }
  };

  const applyTwist = (lx: number, ly: number, az: number) => {
    setLinearX(lx);
    setLinearY(ly);
    setAngularZ(az);
    dispatchTwist(lx, ly, az);
  };

  const zeroTwist = () => {
    setLinearX(0);
    setLinearY(0);
    setAngularZ(0);
    dispatchStopAll();
  };

  const activeTask = getActiveTaskView();
  const activeMotors = getActiveMotors();

  const padButtons: Array<{
    key: string;
    label: string;
    icon: React.ReactNode;
  }> = [
    { key: 'Q', label: 'Diag FL', icon: <ArrowUpLeft className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: 'W', label: 'Forward', icon: <ArrowUp className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: 'E', label: 'Diag FR', icon: <ArrowUpRight className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: 'A', label: 'Strafe L', icon: <ArrowLeft className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: '0', label: 'Stop', icon: <Square className="w-3.5 h-3.5 sm:w-4 sm:h-4" /> },
    { key: 'D', label: 'Strafe R', icon: <ArrowRight className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: 'Z', label: 'Diag RL', icon: <ArrowDownLeft className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: 'X', label: 'Reverse', icon: <ArrowDown className="w-4 h-4 sm:w-5 sm:h-5" /> },
    { key: 'C', label: 'Diag RR', icon: <ArrowDownRight className="w-4 h-4 sm:w-5 sm:h-5" /> },
  ];

  return (
    <div className="flex flex-col gap-3 sm:gap-4">
      {/* 1. Primary Flight Deck: Dual-Thumb Layout on Mobile, Stacked on Desktop */}
      <section className="hud-panel-cyan hud-reticle rounded-2xl p-3 sm:p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5 sm:mb-3">
          <div>
            <h3 className="font-display text-xs sm:text-sm font-bold tracking-wide text-slate-100">
              Holonomic Drive Deck
            </h3>
            <p className="text-[10px] sm:text-[11px] text-slate-400 font-mono tabular-nums">
              /motor_cmd · {gConfig.keyRpm.toFixed(0)} RPM
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#070B14] border border-slate-800">
              <button
                type="button"
                onClick={() => setDriveMode('stick')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[32px] sm:min-h-[34px] ${
                  driveMode === 'stick'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Crosshair className="w-3.5 h-3.5" />
                <span>Stick</span>
              </button>
              <button
                type="button"
                onClick={() => setDriveMode('pad')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[32px] sm:min-h-[34px] ${
                  driveMode === 'pad'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Gamepad2 className="w-3.5 h-3.5" />
                <span>Pad</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setKeyboardCapture((v) => !v)}
              title="Toggle physical keyboard WASD/QEZC/SR control"
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap shrink-0 min-h-[36px] ${
                keyboardCapture
                  ? 'bg-cyan-500 text-slate-950 border-cyan-400 font-semibold'
                  : 'bg-[#070B14] text-slate-300 border-slate-800 hover:border-slate-700'
              }`}
            >
              <Keyboard className="w-3.5 h-3.5" />
              <span>{keyboardCapture ? 'Keys ON' : 'Keys'}</span>
            </button>
          </div>
        </div>

        {/* Mobile: Dual-Thumb Side-by-Side (Left=Translation, Right=Yaw+Readout) | sm+: Stacked */}
        <div className="grid grid-cols-[1fr_104px] sm:grid-cols-1 gap-2.5 sm:gap-3 items-center">
          <div>
            {driveMode === 'stick' ? (
              <div className="flex justify-center">
                <div className="sm:hidden">
                  <VectorJoystick
                    hideFooterTelemetry
                    onTelemetry={setStickTelemetry}
                  />
                </div>
                <div className="hidden sm:block w-full">
                  <VectorJoystick onTelemetry={setStickTelemetry} />
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2">
                {padButtons.map((btn) => {
                  const isStop = btn.key === '0';
                  const isActive = activeKey === btn.key;
                  return (
                    <button
                      key={btn.key}
                      type="button"
                      onPointerDown={(e) => {
                        e.preventDefault();
                        e.currentTarget.setPointerCapture(e.pointerId);
                        triggerKeyCmd(btn.key);
                      }}
                      onPointerUp={(e) => {
                        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                          e.currentTarget.releasePointerCapture(e.pointerId);
                        }
                        if (!isStop) releaseKeyCmd();
                      }}
                      onPointerCancel={() => {
                        if (!isStop) releaseKeyCmd();
                      }}
                      onClick={() => {
                        if (isStop) releaseKeyCmd();
                      }}
                      className={`flex flex-col items-center justify-center min-h-[46px] sm:min-h-[54px] py-1.5 px-1.5 rounded-xl border text-xs font-medium transition-all touch-none select-none active:scale-[0.97] ${
                        isStop
                          ? 'bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25'
                          : isActive
                            ? 'bg-cyan-500 border-cyan-300 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.45)]'
                            : 'bg-[#080E1A] border-slate-800 text-slate-200 hover:border-cyan-500/40 hover:bg-[#0D1628]'
                      }`}
                    >
                      {btn.icon}
                      <span className="mt-0.5 font-mono text-[10px] sm:text-[11px]">{btn.key}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right Thumb Spin Column on mobile (<sm), 2-col row on sm+ */}
          <div className="flex flex-col sm:grid sm:grid-cols-2 gap-2">
            {driveMode === 'stick' && (
              <div className="sm:hidden rounded-xl border border-slate-800 bg-[#070B14] px-2 py-1.5 text-center font-mono tabular-nums">
                <div className="text-[10px] text-slate-400">
                  {stickTelemetry.magPct}% · {stickTelemetry.headingDeg}°
                </div>
                <div className="text-[10px] text-cyan-300">
                  {stickTelemetry.cmdVx.toFixed(2)}/{stickTelemetry.cmdVy.toFixed(2)}
                </div>
              </div>
            )}
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                triggerKeyCmd('S');
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                releaseKeyCmd();
              }}
              onPointerCancel={releaseKeyCmd}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-[50px] sm:min-h-[48px] py-2 px-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all touch-none select-none active:scale-[0.97] whitespace-nowrap shrink-0 ${
                activeKey === 'S'
                  ? 'bg-cyan-500 border-cyan-300 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.45)]'
                  : 'bg-[#080E1A] border-slate-800 text-slate-200 hover:border-cyan-500/40 hover:bg-[#0D1628]'
              }`}
            >
              <RotateCcw className="w-4 h-4 text-cyan-400" />
              <span>CCW (S)</span>
            </button>
            <button
              type="button"
              onPointerDown={(e) => {
                e.preventDefault();
                e.currentTarget.setPointerCapture(e.pointerId);
                triggerSpinCW();
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                releaseKeyCmd();
              }}
              onPointerCancel={releaseKeyCmd}
              className={`inline-flex flex-col sm:flex-row items-center justify-center gap-1 sm:gap-2 min-h-[50px] sm:min-h-[48px] py-2 px-2 sm:px-3 rounded-xl border text-[11px] sm:text-xs font-semibold transition-all touch-none select-none active:scale-[0.97] whitespace-nowrap shrink-0 ${
                activeKey === 'R'
                  ? 'bg-cyan-500 border-cyan-300 text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.45)]'
                  : 'bg-[#080E1A] border-slate-800 text-slate-200 hover:border-cyan-500/40 hover:bg-[#0D1628]'
              }`}
            >
              <RotateCw className="w-4 h-4 text-cyan-400" />
              <span>CW (R)</span>
            </button>
          </div>
        </div>

        {!agentConnected && (
          <p className="mt-2.5 text-[11px] text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2.5 py-1.5">
            {mode === 'simulation'
              ? 'Agent offline — local simulation override active.'
              : 'Hardware link offline — connect ROSBridge WebSocket to drive ESP32-S3.'}
          </p>
        )}
      </section>

      {/* Mobile Drawer Toggle for Precision Controls */}
      <button
        type="button"
        onClick={() => setShowPrecisionModules((v) => !v)}
        className="w-full flex items-center justify-between px-4 py-2.5 rounded-xl hud-panel text-xs font-medium text-slate-200 hover:border-cyan-500/40 transition-colors min-h-[42px]"
      >
        <span className="inline-flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
          <span>Twist Sliders · Waypoint Move · Direct Wheel RPM</span>
        </span>
        {showPrecisionModules ? (
          <ChevronUp className="w-4 h-4 text-slate-400" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400" />
        )}
      </button>

      {showPrecisionModules && (
        <>
          {/* 2. ROS Twist Control (/cmd_vel) */}
          <section className="hud-panel rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Twist Velocity (/cmd_vel)
                </h3>
                <p className="text-[11px] text-slate-400">
                  REP-103: +X forward, +Y left, +Z CCW
                </p>
              </div>
              <button
                type="button"
                onClick={zeroTwist}
                className="px-3 py-1.5 min-h-[36px] text-xs font-medium rounded-lg border border-slate-700 bg-[#080E1A] text-slate-200 hover:border-cyan-500/40 whitespace-nowrap shrink-0"
              >
                Zero
              </button>
            </div>

            <div className="space-y-3.5">
              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-400 font-mono">linear.x</span>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {linearX.toFixed(2)} m/s
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.6}
                  max={0.6}
                  step={0.05}
                  value={linearX}
                  onChange={(e) =>
                    applyTwist(Number(e.target.value), linearY, angularZ)
                  }
                  className="w-full h-2 accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-400 font-mono">linear.y</span>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {linearY.toFixed(2)} m/s
                  </span>
                </div>
                <input
                  type="range"
                  min={-0.6}
                  max={0.6}
                  step={0.05}
                  value={linearY}
                  onChange={(e) =>
                    applyTwist(linearX, Number(e.target.value), angularZ)
                  }
                  className="w-full h-2 accent-cyan-400 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex justify-between text-xs mb-1.5">
                  <span className="text-slate-400 font-mono">angular.z</span>
                  <span className="font-mono tabular-nums text-cyan-300">
                    {angularZ.toFixed(2)} rad/s
                  </span>
                </div>
                <input
                  type="range"
                  min={-3.0}
                  max={3.0}
                  step={0.1}
                  value={angularZ}
                  onChange={(e) =>
                    applyTwist(linearX, linearY, Number(e.target.value))
                  }
                  className="w-full h-2 accent-cyan-400 cursor-pointer"
                />
              </div>
            </div>
          </section>

          {/* 3. Relative Displacement Task (/motor_cmd JSON) */}
          <section className="hud-panel rounded-2xl p-4">
            <div className="flex items-center justify-between mb-3">
              <div>
                <h3 className="font-display text-sm font-semibold text-slate-100">
                  Displacement Task
                </h3>
                <p className="text-[11px] text-slate-400">
                  Closed-loop odometry move with 0.15m ramp
                </p>
              </div>
              {activeTask.taskActive && (
                <span className="text-xs font-mono tabular-nums text-amber-300">
                  Rem: {activeTask.remaining.toFixed(2)}m
                </span>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2 mb-3">
              <label className="block">
                <span className="text-[11px] font-mono text-slate-400">dx (m)</span>
                <input
                  type="number"
                  step={0.1}
                  value={dispX}
                  onChange={(e) => setDispX(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-700/80 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-mono text-slate-400">dy (m)</span>
                <input
                  type="number"
                  step={0.1}
                  value={dispY}
                  onChange={(e) => setDispY(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-700/80 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-mono text-slate-400">vel</span>
                <input
                  type="number"
                  step={0.05}
                  value={dispVel}
                  onChange={(e) => setDispVel(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-2.5 py-2 text-xs font-mono tabular-nums border border-slate-700/80 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={() => {
                pulseHaptic(12);
                dispatchDisplacementMove(dispX, dispY, dispVel);
              }}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors active:scale-[0.98]"
            >
              <Navigation className="w-3.5 h-3.5" />
              <span>Execute Displacement Move</span>
            </button>
          </section>

          {/* 4. Direct 4-Wheel RPM (/wheel_cmd) */}
          <section className="hud-panel rounded-2xl p-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="font-display text-sm font-semibold text-slate-100">
                Direct Wheel RPM (/wheel_cmd)
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                FL · FR · RL · RR
              </span>
            </div>

            <div className="grid grid-cols-4 gap-1.5 mb-3">
              {(['FL', 'FR', 'RL', 'RR'] as const).map((label, idx) => (
                <label key={label} className="block">
                  <span className="text-[11px] font-mono text-slate-400">{label}</span>
                  <input
                    type="number"
                    step={5}
                    value={wheelTargets[idx]}
                    onChange={(e) => {
                      const next: [number, number, number, number] = [...wheelTargets];
                      next[idx] = Number(e.target.value);
                      setWheelTargets(next);
                    }}
                    className="mt-1 w-full min-h-[42px] px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-700/80 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                  />
                </label>
              ))}
            </div>

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  pulseHaptic(10);
                  dispatchWheelCmd(
                    wheelTargets[0],
                    wheelTargets[1],
                    wheelTargets[2],
                    wheelTargets[3]
                  );
                }}
                className="flex-1 min-h-[44px] py-2 px-3 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-xs font-semibold transition-colors"
              >
                Set Wheel RPMs
              </button>
              <button
                type="button"
                onClick={() =>
                  setWheelTargets([
                    Math.round(activeMotors[0].targetRPM),
                    Math.round(activeMotors[1].targetRPM),
                    Math.round(activeMotors[2].targetRPM),
                    Math.round(activeMotors[3].targetRPM),
                  ])
                }
                className="min-h-[44px] py-2 px-3 rounded-xl border border-slate-700 bg-[#080E1A] hover:border-slate-600 text-slate-300 text-xs font-medium transition-colors"
              >
                Sync
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
};
