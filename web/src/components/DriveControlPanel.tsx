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
  Keyboard,
  Navigation,
  RotateCcw,
  RotateCw,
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

interface DriveControlPanelProps {
  mode: RuntimeMode;
  agentConnected: boolean;
}

export const DriveControlPanel: React.FC<DriveControlPanelProps> = ({
  mode,
  agentConnected,
}) => {
  const [keyboardCapture, setKeyboardCapture] = useState(false);
  const [activeKey, setActiveKey] = useState<string | null>(null);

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
    setActiveKey(cmd);
    dispatchMotorCmd(cmd);
  };

  const triggerSpinCW = () => {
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
    { key: 'Q', label: 'Diag FL', icon: <ArrowUpLeft className="w-4 h-4" /> },
    { key: 'W', label: 'Forward', icon: <ArrowUp className="w-4 h-4" /> },
    { key: 'E', label: 'Diag FR', icon: <ArrowUpRight className="w-4 h-4" /> },
    { key: 'A', label: 'Strafe L', icon: <ArrowLeft className="w-4 h-4" /> },
    { key: '0', label: 'Stop', icon: <Square className="w-4 h-4" /> },
    { key: 'D', label: 'Strafe R', icon: <ArrowRight className="w-4 h-4" /> },
    { key: 'Z', label: 'Diag RL', icon: <ArrowDownLeft className="w-4 h-4" /> },
    { key: 'X', label: 'Reverse', icon: <ArrowDown className="w-4 h-4" /> },
    { key: 'C', label: 'Diag RR', icon: <ArrowDownRight className="w-4 h-4" /> },
  ];

  return (
    <div className="flex flex-col gap-4">
      {/* 1. Omnidirectional Keypad (/motor_cmd single-key) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Omnidirectional Pad
            </h3>
            <p className="text-xs text-slate-500 font-mono">
              /motor_cmd · key_rpm = {gConfig.keyRpm.toFixed(0)} RPM
            </p>
          </div>
          <button
            type="button"
            onClick={() => setKeyboardCapture((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded text-xs font-medium border transition-colors whitespace-nowrap shrink-0 ${
              keyboardCapture
                ? 'bg-cyan-600 text-white border-cyan-600'
                : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Keyboard className="w-3.5 h-3.5" />
            {keyboardCapture ? 'Keys Active' : 'Capture Keys'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {padButtons.map((btn) => {
            const isStop = btn.key === '0';
            const isActive = activeKey === btn.key;
            return (
              <button
                key={btn.key}
                type="button"
                onMouseDown={() => triggerKeyCmd(btn.key)}
                onMouseUp={() => {
                  if (!isStop) {
                    setActiveKey(null);
                    dispatchStopAll();
                  }
                }}
                onMouseLeave={() => {
                  if (activeKey === btn.key && !isStop) {
                    setActiveKey(null);
                    dispatchStopAll();
                  }
                }}
                onClick={() => {
                  if (isStop) {
                    setActiveKey(null);
                    dispatchStopAll();
                  }
                }}
                className={`flex flex-col items-center justify-center py-2.5 px-2 rounded border text-xs font-medium transition-colors select-none ${
                  isStop
                    ? 'bg-rose-50 border-rose-200 text-rose-700 hover:bg-rose-100'
                    : isActive
                      ? 'bg-cyan-600 border-cyan-600 text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                }`}
              >
                {btn.icon}
                <span className="mt-1 font-mono text-[11px]">{btn.key}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onMouseDown={() => triggerKeyCmd('S')}
            onMouseUp={() => {
              setActiveKey(null);
              dispatchStopAll();
            }}
            onMouseLeave={() => {
              if (activeKey === 'S') {
                setActiveKey(null);
                dispatchStopAll();
              }
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded border text-xs font-medium transition-colors ${
              activeKey === 'S'
                ? 'bg-cyan-600 border-cyan-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Spin CCW (S)</span>
          </button>
          <button
            type="button"
            onMouseDown={triggerSpinCW}
            onMouseUp={() => {
              setActiveKey(null);
              dispatchStopAll();
            }}
            onMouseLeave={() => {
              if (activeKey === 'R') {
                setActiveKey(null);
                dispatchStopAll();
              }
            }}
            className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded border text-xs font-medium transition-colors ${
              activeKey === 'R'
                ? 'bg-cyan-600 border-cyan-600 text-white'
                : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
            }`}
          >
            <RotateCw className="w-3.5 h-3.5" />
            <span>Spin CW (R)</span>
          </button>
        </div>

        {!agentConnected && (
          <p className="mt-2 text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-2.5 py-1.5">
            {mode === 'simulation'
              ? 'Agent disconnected — local simulation override active; ROS 2 topic injection paused until agent reconnects.'
              : 'Hardware agent disconnected — connect ROSBridge WebSocket to dispatch commands to the ESP32-S3.'}
          </p>
        )}
      </section>

      {/* 2. ROS Twist Control (/cmd_vel) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Twist Velocity (/cmd_vel)
            </h3>
            <p className="text-xs text-slate-500">
              REP-103: +X forward, +Y left, +Z CCW
            </p>
          </div>
          <button
            type="button"
            onClick={zeroTwist}
            className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
          >
            Zero
          </button>
        </div>

        <div className="space-y-3">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 font-mono">linear.x</span>
              <span className="font-mono tabular-nums text-slate-900">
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
              className="w-full accent-cyan-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 font-mono">linear.y</span>
              <span className="font-mono tabular-nums text-slate-900">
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
              className="w-full accent-cyan-600"
            />
          </div>

          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-slate-600 font-mono">angular.z</span>
              <span className="font-mono tabular-nums text-slate-900">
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
              className="w-full accent-cyan-600"
            />
          </div>
        </div>
      </section>

      {/* 3. Relative Displacement Task (/motor_cmd JSON) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Displacement Task
            </h3>
            <p className="text-xs text-slate-500">
              Closed-loop odometry move with 0.15m ramp
            </p>
          </div>
          {activeTask.taskActive && (
            <span className="text-xs font-mono tabular-nums text-amber-700">
              Rem: {activeTask.remaining.toFixed(2)}m
            </span>
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 mb-3">
          <label className="block">
            <span className="text-[11px] font-mono text-slate-500">dx (m)</span>
            <input
              type="number"
              step={0.1}
              value={dispX}
              onChange={(e) => setDispX(Number(e.target.value))}
              className="mt-1 w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-mono text-slate-500">dy (m)</span>
            <input
              type="number"
              step={0.1}
              value={dispY}
              onChange={(e) => setDispY(Number(e.target.value))}
              className="mt-1 w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-mono text-slate-500">vel</span>
            <input
              type="number"
              step={0.05}
              value={dispVel}
              onChange={(e) => setDispVel(Number(e.target.value))}
              className="mt-1 w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
            />
          </label>
        </div>

        <button
          type="button"
          onClick={() => dispatchDisplacementMove(dispX, dispY, dispVel)}
          className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-4 rounded bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors"
        >
          <Navigation className="w-3.5 h-3.5" />
          Execute Displacement Move
        </button>
      </section>

      {/* 4. Direct 4-Wheel RPM (/wheel_cmd) */}
      <section className="bg-white border border-slate-200 rounded-lg p-4">
        <div className="flex items-center justify-between mb-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Direct Wheel RPM (/wheel_cmd)
          </h3>
          <span className="text-[11px] font-mono text-slate-500">
            FL · FR · RL · RR
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5 mb-3">
          {(['FL', 'FR', 'RL', 'RR'] as const).map((label, idx) => (
            <label key={label} className="block">
              <span className="text-[11px] font-mono text-slate-500">{label}</span>
              <input
                type="number"
                step={5}
                value={wheelTargets[idx]}
                onChange={(e) => {
                  const next: [number, number, number, number] = [...wheelTargets];
                  next[idx] = Number(e.target.value);
                  setWheelTargets(next);
                }}
                className="mt-1 w-full px-2 py-1.5 text-xs font-mono tabular-nums border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
              />
            </label>
          ))}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() =>
              dispatchWheelCmd(
                wheelTargets[0],
                wheelTargets[1],
                wheelTargets[2],
                wheelTargets[3]
              )
            }
            className="flex-1 py-1.5 px-3 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-medium transition-colors"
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
            className="py-1.5 px-2.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 text-xs font-medium transition-colors"
          >
            Sync
          </button>
        </div>
      </section>
    </div>
  );
};
