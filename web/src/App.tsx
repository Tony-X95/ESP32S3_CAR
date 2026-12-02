import React, { useEffect, useState } from 'react';
import {
  Activity,
  Gamepad2,
  OctagonX,
  PanelLeft,
  Radio,
  SlidersHorizontal,
} from 'lucide-react';
import { ConfigAndPinoutPanel } from './components/ConfigAndPinoutPanel';
import { DriveControlPanel } from './components/DriveControlPanel';
import { MecanumArena } from './components/MecanumArena';
import { PidTelemetryChart } from './components/PidTelemetryChart';
import { RosConsolePanel } from './components/RosConsolePanel';
import { SystemSidebarDrawer } from './components/SystemSidebarDrawer';
import { configInit, gConfig } from './sim/config';
import { motorInit, motorUpdate, stopAll } from './sim/motorControl';
import { realityStore } from './sim/realityBridge';
import { rosInit, rosSpin, type RosSnapshot } from './sim/rosComm';
import {
  dispatchStopAll,
  getActiveMotors,
  getActivePose,
  getActiveRosSnapshot,
  getActiveTaskView,
  getConfiguredTransport,
  getRuntimeMode,
  setRuntimeMode,
  switchTransportDirect,
  type RuntimeMode,
  type TransportMode,
} from './sim/runtime';

type TabId = 'arena' | 'pid' | 'ros' | 'config';

let bootInitialized = false;

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>('arena');
  const [tick, setTick] = useState(0);
  const [mode, setMode] = useState<RuntimeMode>(() => getRuntimeMode());
  const [transport, setTransport] = useState<TransportMode>(() =>
    getConfiguredTransport()
  );
  const [rosSnap, setRosSnap] = useState<RosSnapshot>(() =>
    getActiveRosSnapshot()
  );
  const [rosBridgeInput, setRosBridgeInput] = useState(
    realityStore.rosBridgeUrl
  );
  const [sidebarOpen, setSidebarOpen] = useState(false);

  useEffect(() => {
    if (!bootInitialized) {
      bootInitialized = true;
      const now = performance.now();
      configInit();
      motorInit(now);
      stopAll();
      rosInit(now);
      setTransport(getConfiguredTransport());
      setRosSnap(getActiveRosSnapshot(now));
    }

    let rafId = 0;
    let lastUiSync = 0;

    const loop = (now: number) => {
      if (getRuntimeMode() === 'simulation') {
        motorUpdate(now);
        rosSpin(now);
      }

      if (now - lastUiSync >= 40) {
        lastUiSync = now;
        setTick((t) => (t + 1) % 100000);
        setMode(getRuntimeMode());
        setTransport(getConfiguredTransport());
        setRosSnap(getActiveRosSnapshot(now));
      }
      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, []);

  const handleModeSwitch = (nextMode: RuntimeMode) => {
    setRuntimeMode(nextMode);
    setMode(nextMode);
    setRosSnap(getActiveRosSnapshot());
    setTick((t) => t + 1);
  };

  const handleTransportSwitch = (nextTransport: TransportMode) => {
    switchTransportDirect(nextTransport);
    setTransport(getConfiguredTransport());
    setRosSnap(getActiveRosSnapshot());
    setTick((t) => t + 1);
  };

  const tabs: Array<{
    id: TabId;
    label: string;
    mobileLabel: string;
    icon: React.ReactNode;
  }> = [
    {
      id: 'arena',
      label: 'Arena & Drive',
      mobileLabel: 'Drive',
      icon: <Gamepad2 className="w-5 h-5" />,
    },
    {
      id: 'pid',
      label: 'PID & Kinematics',
      mobileLabel: 'PID',
      icon: <Activity className="w-5 h-5" />,
    },
    {
      id: 'ros',
      label: 'ROS 2 Topics',
      mobileLabel: 'ROS Bus',
      icon: <Radio className="w-5 h-5" />,
    },
    {
      id: 'config',
      label: 'Config & Pinout',
      mobileLabel: 'Config',
      icon: <SlidersHorizontal className="w-5 h-5" />,
    },
  ];

  const activePose = getActivePose();
  const activeMotors = getActiveMotors();
  const activeTask = getActiveTaskView();
  const netSpeed = Math.hypot(activePose.vx, activePose.vy);

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      {/* Compact Three-Zone Top App Bar (48px mobile / 56px desktop) */}
      <header className="sticky top-0 z-30 h-12 sm:h-14 bg-[#070B14]/92 backdrop-blur-md border-b border-slate-800/90">
        <div className="max-w-[1440px] mx-auto px-2.5 sm:px-6 h-full flex items-center justify-between gap-2 sm:gap-8">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open system mode and hardware sidebar"
              className={`inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[40px] px-2.5 py-1 rounded-xl border text-xs font-mono font-semibold transition-colors whitespace-nowrap shrink-0 ${
                mode === 'reality'
                  ? 'border-cyan-500/50 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/25'
                  : 'border-slate-700/80 bg-[#0A101D] text-slate-200 hover:border-cyan-500/40 hover:text-cyan-200'
              }`}
            >
              <PanelLeft className="w-4 h-4 text-cyan-400" />
              <span>{mode === 'reality' ? 'REAL' : 'SIM'}</span>
            </button>

            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                setActiveTab('arena');
              }}
              className="font-display text-xs sm:text-base font-bold tracking-wider text-slate-100 whitespace-nowrap shrink-0"
            >
              ESP32-S3 MECANUM
            </a>
          </div>

          <nav className="hidden md:flex items-center gap-6 overflow-x-auto">
            {tabs.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-4 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'border-cyan-400 text-cyan-200'
                      : 'border-transparent text-slate-400 hover:text-slate-100'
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
              try {
                if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                  navigator.vibrate([20, 20, 20]);
                }
              } catch {
                // ignore
              }
              dispatchStopAll();
              setTick((t) => t + 1);
            }}
            className="inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-[40px] px-3 sm:px-4 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0 shadow-[0_0_16px_rgba(244,63,94,0.3)] active:scale-[0.97]"
          >
            <OctagonX className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>Stop Motors</span>
          </button>
        </div>
      </header>

      {/* Main Workspace (pb-20 clears mobile bottom dock) */}
      <main className="flex-1 max-w-[1440px] w-full mx-auto px-2.5 sm:px-6 py-2.5 sm:py-5 pb-20 md:pb-6 flex flex-col gap-2.5 sm:gap-4">
        {/* Active View */}
        {activeTab === 'arena' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5 sm:gap-4 items-start">
            {/* On mobile (<lg), DriveControlPanel moves directly below Arena + 4-Wheel Micro-Strip */}
            <div className="order-2 lg:order-1 lg:col-span-4">
              <DriveControlPanel
                mode={mode}
                agentConnected={rosSnap.agentState === 'AGENT_CONNECTED'}
              />
            </div>

            <div className="order-1 lg:order-2 lg:col-span-8 flex flex-col gap-2 sm:gap-4">
              <div className="h-[235px] sm:h-[360px] lg:h-[520px]">
                <MecanumArena onPoseReset={() => setTick((t) => t + 1)} />
              </div>

              {/* 4-Wheel Telemetry Strip: 1 compact row on mobile, rich cards on sm+ */}
              <div className="grid grid-cols-4 gap-1.5 sm:gap-3">
                {activeMotors.map((m) => (
                  <div
                    key={m.id}
                    className="hud-panel rounded-lg sm:rounded-xl px-2 py-1.5 sm:p-3"
                  >
                    <div className="flex items-center justify-between text-[10px] sm:text-[11px] text-slate-400">
                      <span className="font-mono font-semibold text-cyan-300">
                        m{m.id}
                      </span>
                      <span className="hidden sm:inline font-mono tabular-nums">
                        {mode === 'simulation' ? `PWM ${m.pwmDuty}` : 'LIVE'}
                      </span>
                    </div>
                    <div className="text-sm sm:text-xl font-mono font-semibold tabular-nums text-slate-100 leading-tight">
                      {m.currentRPM.toFixed(0)}
                      <span className="hidden sm:inline text-[11px] font-normal text-slate-400 ml-1">
                        RPM
                      </span>
                    </div>
                    <div className="hidden sm:flex mt-1 items-center justify-between text-[11px] font-mono tabular-nums text-slate-400">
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
            <div className="hud-panel rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <span className="text-slate-400 block">Wheel Diameter</span>
                <span className="font-mono font-semibold tabular-nums text-slate-100">
                  {gConfig.wheelDiameter.toFixed(3)} m (C={gConfig.wheelCircum.toFixed(4)} m)
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Robot Radius (Lx+Ly)</span>
                <span className="font-mono font-semibold tabular-nums text-slate-100">
                  {gConfig.robotRadius.toFixed(3)} m
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Lateral Slip Scale</span>
                <span className="font-mono font-semibold tabular-nums text-slate-100">
                  {gConfig.lateralScale.toFixed(2)}×
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Encoder Resolution</span>
                <span className="font-mono font-semibold tabular-nums text-slate-100">
                  {gConfig.pulsesPerRev.toFixed(0)} PPR · Deadzone {gConfig.pwmDeadzone}
                </span>
              </div>
            </div>
          </div>
        )}

        {activeTab === 'ros' && (
          <RosConsolePanel
            mode={mode}
            transport={transport}
            snapshot={rosSnap}
            onSwitchTransport={handleTransportSwitch}
          />
        )}

        {activeTab === 'config' && (
          <ConfigAndPinoutPanel
            mode={mode}
            onConfigChange={() => {
              setTransport(getConfiguredTransport());
              setRosSnap(getActiveRosSnapshot());
              setTick((t) => t + 1);
            }}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation Dock */}
      <nav
        aria-label="Mobile workspace navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 pb-[env(safe-area-inset-bottom)] bg-[#070B14]/94 backdrop-blur-md border-t border-cyan-500/20 grid grid-cols-4 items-center"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`relative h-full flex flex-col items-center justify-center gap-1 transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-cyan-300'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {active && (
                <span className="absolute top-0 left-3 right-3 h-0.5 bg-cyan-400 rounded-full" />
              )}
              {tab.icon}
              <span className="text-[10px] font-medium tracking-tight">
                {tab.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Slide-out System Mode, Transport & Reality Hardware Sidebar */}
      <SystemSidebarDrawer
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        mode={mode}
        transport={transport}
        rosSnap={rosSnap}
        rosBridgeInput={rosBridgeInput}
        onRosBridgeInputChange={setRosBridgeInput}
        onModeSwitch={handleModeSwitch}
        onTransportSwitch={handleTransportSwitch}
        onSyncSnapshot={setRosSnap}
        netSpeed={netSpeed}
        omega={activePose.omega}
        taskActive={activeTask.taskActive}
      />
    </div>
  );
};

export default App;
