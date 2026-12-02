import React, { useEffect, useState } from 'react';
import { Cpu, OctagonX, Radio, Usb, Wifi } from 'lucide-react';
import { ConfigAndPinoutPanel } from './components/ConfigAndPinoutPanel';
import { DriveControlPanel } from './components/DriveControlPanel';
import { MecanumArena } from './components/MecanumArena';
import { PidTelemetryChart } from './components/PidTelemetryChart';
import { RosConsolePanel } from './components/RosConsolePanel';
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

  const tabs: Array<{ id: TabId; label: string }> = [
    { id: 'arena', label: 'Arena & Drive' },
    { id: 'pid', label: 'PID & Kinematics' },
    { id: 'ros', label: 'ROS 2 Topics' },
    { id: 'config', label: 'Config & Pinout' },
  ];

  const activePose = getActivePose();
  const activeMotors = getActiveMotors();
  const activeTask = getActiveTaskView();
  const netSpeed = Math.hypot(activePose.vx, activePose.vy);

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
              dispatchStopAll();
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
        {/* Mode, Transport & Telemetry Ribbon */}
        <div className="bg-white border border-slate-200 rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-4 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {/* Simulation / Reality Switch */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
              role="group"
              aria-label="Runtime mode"
            >
              <button
                type="button"
                onClick={() => handleModeSwitch('simulation')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'simulation'
                    ? 'bg-slate-900 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Cpu className="w-3.5 h-3.5" />
                Simulation
              </button>
              <button
                type="button"
                onClick={() => handleModeSwitch('reality')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'reality'
                    ? 'bg-cyan-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Radio className="w-3.5 h-3.5" />
                Reality
              </button>
            </div>

            {/* Direct Serial / Wi-Fi Transport Switch */}
            <div
              className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md"
              role="group"
              aria-label="micro-ROS transport"
            >
              <button
                type="button"
                onClick={() => handleTransportSwitch('serial')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  transport === 'serial'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Usb className="w-3.5 h-3.5" />
                Serial
              </button>
              <button
                type="button"
                onClick={() => handleTransportSwitch('wifi')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  transport === 'wifi'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                Wi-Fi
              </button>
            </div>

            <span aria-hidden="true" className="text-slate-300">
              |
            </span>

            <span className="font-mono text-slate-600">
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
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono text-slate-600">
              Active:{' '}
              <strong className="text-slate-900">
                {rosSnap.activeWifiTransport ? 'wifi (UDP)' : 'serial (115200)'}
              </strong>
            </span>
            <span aria-hidden="true" className="text-slate-300">
              ·
            </span>
            <span className="font-mono text-slate-600">
              Wi-Fi: <strong className="text-slate-900">{rosSnap.wifiStatus}</strong>
            </span>
          </div>

          <div className="flex items-center gap-5 font-mono tabular-nums text-slate-700">
            <span>
              |v| = <strong className="text-slate-900">{netSpeed.toFixed(2)}</strong> m/s
            </span>
            <span>
              ω = <strong className="text-slate-900">{activePose.omega.toFixed(2)}</strong> rad/s
            </span>
            <span>
              Task: <strong className="text-slate-900">{activeTask.taskActive ? 'ACTIVE' : 'IDLE'}</strong>
            </span>
          </div>
        </div>

        {/* Reality Hardware Connection Bar (shown only in Reality mode) */}
        {mode === 'reality' && (
          <div className="bg-white border border-cyan-200 rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-900">
                Reality Hardware Link
              </span>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={rosBridgeInput}
                  onChange={(e) => setRosBridgeInput(e.target.value)}
                  placeholder="ws://localhost:9090"
                  className="w-52 px-2.5 py-1.5 font-mono text-xs border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
                />
                {realityStore.rosBridgeState === 'connected' ||
                realityStore.rosBridgeState === 'connecting' ? (
                  <button
                    type="button"
                    onClick={() => {
                      realityStore.disconnectRosBridge();
                      setRosSnap(getActiveRosSnapshot());
                    }}
                    className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium whitespace-nowrap shrink-0"
                  >
                    Disconnect WS
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      realityStore.connectRosBridge(rosBridgeInput);
                      setRosSnap(getActiveRosSnapshot());
                    }}
                    className="px-3 py-1.5 rounded bg-cyan-600 hover:bg-cyan-700 text-white font-medium whitespace-nowrap shrink-0"
                  >
                    Connect ROSBridge WS
                  </button>
                )}
              </div>

              <span className="font-mono text-slate-500">
                WS:{' '}
                <strong
                  className={
                    realityStore.rosBridgeState === 'connected'
                      ? 'text-emerald-700'
                      : realityStore.rosBridgeState === 'error'
                        ? 'text-rose-700'
                        : 'text-slate-700'
                  }
                >
                  {realityStore.rosBridgeState}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {realityStore.webSerialState === 'connected' ? (
                <>
                  <button
                    type="button"
                    onClick={() => void realityStore.sendWebSerialLine('serial')}
                    className="px-2.5 py-1.5 rounded border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 font-mono whitespace-nowrap shrink-0"
                  >
                    UART: serial
                  </button>
                  <button
                    type="button"
                    onClick={() => void realityStore.sendWebSerialLine('reset')}
                    className="px-2.5 py-1.5 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-mono whitespace-nowrap shrink-0"
                  >
                    UART: reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void realityStore.disconnectWebSerial();
                      setRosSnap(getActiveRosSnapshot());
                    }}
                    className="px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium whitespace-nowrap shrink-0"
                  >
                    Close USB Serial
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={!realityStore.webSerialSupported}
                  onClick={() => {
                    void realityStore.connectWebSerial(115200);
                  }}
                  title={
                    realityStore.webSerialSupported
                      ? 'Open USB CDC serial port at 115200 baud'
                      : 'Web Serial requires Chrome/Edge over HTTPS or localhost'
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 font-medium disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                >
                  <Usb className="w-3.5 h-3.5" />
                  {realityStore.webSerialSupported
                    ? 'Connect USB Serial (115200)'
                    : 'Web Serial Unavailable'}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Active View */}
        {activeTab === 'arena' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-4">
              <DriveControlPanel
                mode={mode}
                agentConnected={rosSnap.agentState === 'AGENT_CONNECTED'}
              />
            </div>

            <div className="lg:col-span-8 flex flex-col gap-4">
              <div className="h-[520px]">
                <MecanumArena onPoseReset={() => setTick((t) => t + 1)} />
              </div>

              {/* 4-Wheel Telemetry Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {activeMotors.map((m) => (
                  <div
                    key={m.id}
                    className="bg-white border border-slate-200 rounded-lg p-3"
                  >
                    <div className="flex items-center justify-between text-xs text-slate-500 mb-1">
                      <span className="font-mono font-semibold text-slate-900">
                        m{m.id}
                      </span>
                      <span className="font-mono tabular-nums">
                        {mode === 'simulation' ? `PWM ${m.pwmDuty}` : 'LIVE'}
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
    </div>
  );
};

export default App;
