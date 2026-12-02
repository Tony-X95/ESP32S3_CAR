import React, { useEffect } from 'react';
import { Cpu, Radio, Usb, Wifi, X } from 'lucide-react';
import { realityStore } from '../sim/realityBridge';
import type { RosSnapshot } from '../sim/rosComm';
import {
  getActiveRosSnapshot,
  type RuntimeMode,
  type TransportMode,
} from '../sim/runtime';

interface SystemSidebarDrawerProps {
  open: boolean;
  onClose: () => void;
  mode: RuntimeMode;
  transport: TransportMode;
  rosSnap: RosSnapshot;
  rosBridgeInput: string;
  onRosBridgeInputChange: (val: string) => void;
  onModeSwitch: (nextMode: RuntimeMode) => void;
  onTransportSwitch: (nextTransport: TransportMode) => void;
  onSyncSnapshot: (snap: RosSnapshot) => void;
  netSpeed: number;
  omega: number;
  taskActive: boolean;
}

export const SystemSidebarDrawer: React.FC<SystemSidebarDrawerProps> = ({
  open,
  onClose,
  mode,
  transport,
  rosSnap,
  rosBridgeInput,
  onRosBridgeInputChange,
  onModeSwitch,
  onTransportSwitch,
  onSyncSnapshot,
  netSpeed,
  omega,
  taskActive,
}) => {
  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const isReality = mode === 'reality';
  const wsConnected =
    realityStore.rosBridgeState === 'connected' ||
    realityStore.rosBridgeState === 'connecting';

  return (
    <div
      className={`fixed inset-0 z-50 ${
        open ? 'pointer-events-auto' : 'pointer-events-none'
      }`}
      aria-hidden={!open}
    >
      {/* Backdrop Scrim */}
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/65 backdrop-blur-xs transition-opacity duration-200 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Left Slide-Out Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="System mode and hardware link"
        className={`relative h-full w-[88vw] max-w-[360px] bg-[#080D18] border-r border-slate-800 shadow-[16px_0_48px_rgba(0,0,0,0.65)] flex flex-col transition-transform duration-200 ease-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Drawer Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3.5 border-b border-slate-800/90 bg-[#0A101D]">
          <div className="min-w-0">
            <h2 className="font-display text-sm font-bold tracking-wide text-slate-100 truncate">
              System & Hardware Link
            </h2>
            <p className="text-[11px] font-mono text-slate-400 truncate">
              {isReality ? 'Reality Hardware Mode' : 'Physics Simulation Mode'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-slate-700/80 bg-[#070B14] text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* Section 1: Mode & Transport */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-slate-300">
                Runtime Mode
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {isReality ? 'ESP32-S3' : 'Local Loop'}
              </span>
            </div>

            <div
              className="grid grid-cols-2 gap-1 p-1 bg-[#060A11] border border-slate-800 rounded-xl"
              role="group"
              aria-label="Runtime mode"
            >
              <button
                type="button"
                onClick={() => onModeSwitch('simulation')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'simulation'
                    ? 'bg-slate-800 text-slate-100 border border-slate-700'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Cpu className="w-4 h-4" />
                <span>Simulation</span>
              </button>
              <button
                type="button"
                onClick={() => onModeSwitch('reality')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  mode === 'reality'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/50'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Radio className="w-4 h-4" />
                <span>Reality</span>
              </button>
            </div>

            <div className="pt-1 flex items-center justify-between">
              <h3 className="text-xs font-semibold tracking-wide text-slate-300">
                micro-ROS Transport
              </h3>
              <span className="text-[11px] font-mono text-slate-500">
                {rosSnap.activeWifiTransport ? 'UDP' : 'UART'}
              </span>
            </div>

            <div
              className="grid grid-cols-2 gap-1 p-1 bg-[#060A11] border border-slate-800 rounded-xl"
              role="group"
              aria-label="micro-ROS transport"
            >
              <button
                type="button"
                onClick={() => onTransportSwitch('serial')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  transport === 'serial'
                    ? 'bg-slate-800 text-cyan-200 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Usb className="w-4 h-4" />
                <span>Serial</span>
              </button>
              <button
                type="button"
                onClick={() => onTransportSwitch('wifi')}
                className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] px-3 py-2 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  transport === 'wifi'
                    ? 'bg-slate-800 text-cyan-200 border border-cyan-500/30'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Wifi className="w-4 h-4" />
                <span>Wi-Fi</span>
              </button>
            </div>

            {/* Live Status Telemetry */}
            <div className="pt-2 border-t border-slate-800/80 grid grid-cols-2 gap-x-3 gap-y-2.5 text-xs font-mono tabular-nums">
              <div>
                <span className="block text-[10px] text-slate-500">Agent State</span>
                <strong
                  className={
                    rosSnap.agentState === 'AGENT_CONNECTED'
                      ? 'text-emerald-400'
                      : 'text-amber-400'
                  }
                >
                  {rosSnap.agentState}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Active Bus</span>
                <strong className="text-slate-200">
                  {rosSnap.activeWifiTransport ? 'wifi (UDP)' : 'serial'}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Wi-Fi Link</span>
                <strong className="text-slate-200">{rosSnap.wifiStatus}</strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Motion Task</span>
                <strong className={taskActive ? 'text-amber-300' : 'text-slate-200'}>
                  {taskActive ? 'ACTIVE' : 'IDLE'}
                </strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Linear |v|</span>
                <strong className="text-cyan-300">{netSpeed.toFixed(2)} m/s</strong>
              </div>
              <div>
                <span className="block text-[10px] text-slate-500">Angular ω</span>
                <strong className="text-cyan-300">{omega.toFixed(2)} rad/s</strong>
              </div>
            </div>
          </section>

          {/* Section 2: Reality Hardware Link */}
          <section className="pt-4 border-t border-slate-800/90 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-xs font-bold tracking-wide text-cyan-200">
                Reality Hardware Link
              </h3>
              <span className="text-[11px] font-mono text-slate-400">
                WS:{' '}
                <strong
                  className={
                    realityStore.rosBridgeState === 'connected'
                      ? 'text-emerald-400'
                      : realityStore.rosBridgeState === 'error'
                        ? 'text-rose-400'
                        : 'text-slate-300'
                  }
                >
                  {realityStore.rosBridgeState}
                </strong>
              </span>
            </div>

            {!isReality && (
              <p className="text-[11px] leading-relaxed text-slate-400">
                Currently in Simulation mode. Switch to Reality above to route drive commands to physical hardware.
              </p>
            )}

            <div className="space-y-2">
              <label
                htmlFor="sidebar-rosbridge-url"
                className="block text-[11px] font-mono text-slate-400"
              >
                ROSBridge WebSocket URL
              </label>
              <input
                id="sidebar-rosbridge-url"
                type="text"
                value={rosBridgeInput}
                onChange={(e) => onRosBridgeInputChange(e.target.value)}
                placeholder="ws://192.168.1.50:9090"
                className="w-full min-h-[44px] px-3 py-2 font-mono text-xs border border-slate-700 rounded-xl bg-[#060A11] text-slate-100 focus:outline-none focus:border-cyan-400"
              />
              {wsConnected ? (
                <button
                  type="button"
                  onClick={() => {
                    realityStore.disconnectRosBridge();
                    onSyncSnapshot(getActiveRosSnapshot());
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-700 bg-[#0A111F] hover:border-slate-500 text-slate-200 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  Disconnect WebSocket
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    realityStore.connectRosBridge(rosBridgeInput);
                    onSyncSnapshot(getActiveRosSnapshot());
                  }}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors"
                >
                  Connect WS
                </button>
              )}
            </div>

            <div className="pt-2 border-t border-slate-800/70 space-y-2">
              <span className="block text-[11px] font-mono text-slate-400">
                USB CDC Serial (115200 baud)
              </span>
              {realityStore.webSerialState === 'connected' ? (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void realityStore.sendWebSerialLine('serial')}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl border border-slate-700 bg-[#0A111F] text-slate-200 text-xs font-mono whitespace-nowrap shrink-0"
                  >
                    UART: serial
                  </button>
                  <button
                    type="button"
                    onClick={() => void realityStore.sendWebSerialLine('reset')}
                    className="min-h-[44px] px-2.5 py-2 rounded-xl border border-rose-500/40 bg-rose-500/15 text-rose-300 text-xs font-mono whitespace-nowrap shrink-0"
                  >
                    UART: reset
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void realityStore.disconnectWebSerial();
                      onSyncSnapshot(getActiveRosSnapshot());
                    }}
                    className="col-span-2 min-h-[44px] px-3 py-2 rounded-xl border border-slate-700 bg-[#0A111F] text-slate-200 text-xs font-medium whitespace-nowrap shrink-0"
                  >
                    Close USB
                  </button>
                </div>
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
                      : 'Web Serial requires Chrome/Edge desktop over HTTPS or localhost'
                  }
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-3 py-2 rounded-xl border border-slate-700 bg-[#0A111F] hover:border-cyan-500/40 text-slate-200 text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0 transition-colors"
                >
                  <Usb className="w-4 h-4" />
                  <span>
                    {realityStore.webSerialSupported
                      ? 'Connect USB Serial'
                      : 'USB Serial (Desktop Only)'}
                  </span>
                </button>
              )}
            </div>
          </section>
        </div>

        {/* Drawer Footer */}
        <div className="p-3.5 border-t border-slate-800/90 bg-[#0A101D]">
          <button
            type="button"
            onClick={onClose}
            className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#070B14] hover:border-cyan-500/40 text-slate-200 text-xs font-semibold transition-colors"
          >
            Done
          </button>
        </div>
      </aside>
    </div>
  );
};
