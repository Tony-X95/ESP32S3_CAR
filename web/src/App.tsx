import React, { useEffect, useState } from 'react';
import { OctagonX } from 'lucide-react';
import { ConfigAndPinoutPanel } from './components/ConfigAndPinoutPanel';
import { DriveControlPanel } from './components/DriveControlPanel';
import { MecanumArena } from './components/MecanumArena';
import { PidTelemetryChart } from './components/PidTelemetryChart';
import { RosConsolePanel } from './components/RosConsolePanel';
import { configInit, gConfig } from './sim/config';
import {
  motorInit,
  motors,
  motorUpdate,
  robotPose,
  stopAll,
  taskState,
} from './sim/motorControl';
import {
  getRosSnapshot,
  rosInit,
  rosSpin,
  type RosSnapshot,
} from './sim/rosComm';

type TabId = 'arena' | 'pid' | 'ros' | 'config';

let bootInitialized = false;

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('arena');
  const [tick, setTick] = useState(0);
  const [rosSnap, setRosSnap] = useState<RosSnapshot>(() => getRosSnapshot());

  useEffect(() => {
    if (!bootInitialized) {
      bootInitialized = true;
      const now = performance.now();
      configInit();
      motorInit(now);
      stopAll();
      rosInit(now);
      setRosSnap(getRosSnapshot(now));
    }

    let rafId = 0;
    let lastUiSync = 0;

    const loop = (now: number) => {
      motorUpdate(now);
      rosSpin(now);

      // Sync React telemetry views at ~25 Hz for crisp, low-overhead updates
      if (now - lastUiSync >= 40) {
        lastUiSync = now;
        setTick((t) => (t + 1) % 100000);
        setRosSnap(getRosSnapshot(now));
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'arena', label: 'Arena & Drive' },
    { id: 'pid', label: 'PID & Kinematics' },
    { id: 'ros', label: 'ROS 2 Topics' },
    { id: 'config', label: 'Config & Pinout' },
  ];

  const netSpeed = Math.hypot(robotPose.vx, robotPose.vy);

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Three-Zone Top Bar */}
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-[1440px] mx-auto px-6 h-14 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('arena');
            }}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            ESP32-S3 Mecanum Console
          </a>

          <nav className="flex items-center gap-6 overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-cyan-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              stopAll();
              setTick((t) => t + 1);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-md bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <OctagonX className="w-3.5 h-3.5" />
            Stop Motors
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-5 flex flex-col gap-4">
        {/* Telemetry Ribbon */}
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-600">
            <span className="font-mono font-semibold text-slate-900">
              esp32s3_car_node
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Agent:{' '}
              <strong
                className={
                  rosSnap.agentState === 'AGENT_CONNECTED'
                    ? 'text-emerald-700'
                    : 'text-amber-700'
                }
              >
                {rosSnap.agentState}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Transport:{' '}
              <strong className="text-slate-900">
                {rosSnap.activeWifiTransport ? 'wifi (UDP)' : 'serial (115200)'}
              </strong>
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Wi-Fi: <strong className="text-slate-900">{rosSnap.wifiStatus}</strong>
            </span>
          </div>

          <div className="flex items-center gap-5 font-mono tabular-nums text-slate-700">
            <span>
              |v| = <strong className="text-slate-900">{netSpeed.toFixed(2)}</strong> m/s
            </span>
            <span>
              ω = <strong className="text-slate-900">{robotPose.omega.toFixed(2)}</strong> rad/s
            </span>
            <span>
              Task: <strong className="text-slate-900">{taskState.taskActive ? 'ACTIVE' : 'IDLE'}</strong>
            </span>
          </div>
        </div>

        {/* Active View */}
        {activeTab === 'arena' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <DriveControlPanel
                agentConnected={rosSnap.agentState === 'AGENT_CONNECTED'}
              />
            </div>

            <div className="lg:col-span-8 flex flex-col gap-4">
              <div className="h-[520px]">
                <MecanumArena onPoseReset={() => setTick((t) => t + 1)} />
              </div>

              {/* 4-Wheel Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {motors.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-lg p-3"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span className="font-mono font-semibold text-slate-900">
                        m{m.id}
                      </span>
                      <span className="font-mono tabular-nums">
                        PWM {m.pwmDuty}
                      </span>
                    </div>
                    <div className="text-xl font-mono font-semibold tabular-nums text-slate-900">
                      {m.currentRPM.toFixed(1)}
                      <span className="text-xs font-normal text-slate-400 ml-1">
                        RPM
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                      <span>Tgt: {m.targetRPM.toFixed(1)}</span>
                      <span>{m.dist().toFixed(2)}m</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'pid' && (
          <div className="space-y-4">
            <PidTelemetryChart tick={tick} />
            <div className="bg-white border border-slate-200 rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-500 block">Wheel Diameter</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {gConfig.wheelDiameter.toFixed(3)} m (C={gConfig.wheelCircum.toFixed(4)} m)
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Robot Radius (Lx+Ly)</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {gConfig.robotRadius.toFixed(3)} m
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Lateral Slip Scale</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {gConfig.lateralScale.toFixed(2)}×
                </span>
              </div>
              <div>
                <span className="text-slate-500 block">Encoder Resolution</span>
                <span className="font-mono font-semibold tabular-nums text-slate-900">
                  {gConfig.pulsesPerRev.toFixed(0)} PPR · Deadzone {gConfig.pwmDeadzone}
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ros' && <RosConsolePanel snapshot={rosSnap} />}

        {activeTab === 'config' && (
          <ConfigAndPinoutPanel onConfigChange={() => setTick((t) => t + 1)} />
        )}
      </main>
    </div>
  );
};

export default App;
