import React, { useState } from 'react';
import { Radio, Send, ShieldAlert, Usb, Wifi } from 'lucide-react';
import { gConfig } from '../sim/config';
import { realityStore } from '../sim/realityBridge';
import { rosSim, setBootButtonPressed, type RosSnapshot } from '../sim/rosComm';
import {
  dispatchRosTopic,
  dispatchSerialRecovery,
  type RuntimeMode,
  type TransportMode,
} from '../sim/runtime';

type SubTopic = '/cmd_vel' | '/wheel_cmd' | '/motor_cmd' | '/config_set' | '/wifi_set';

const TOPIC_PRESETS: Record<SubTopic, Array<{ label: string; payload: string }>> = {
  '/cmd_vel': [
    {
      label: 'Forward 0.25 m/s',
      payload: '{"linear":{"x":0.25,"y":0.0,"z":0.0},"angular":{"x":0.0,"y":0.0,"z":0.0}}',
    },
    {
      label: 'Strafe Left 0.20 m/s',
      payload: '{"linear":{"x":0.0,"y":0.20,"z":0.0},"angular":{"x":0.0,"y":0.0,"z":0.0}}',
    },
    {
      label: 'Rotate CCW 1.2 rad/s',
      payload: '{"linear":{"x":0.0,"y":0.0,"z":0.0},"angular":{"x":0.0,"y":0.0,"z":1.2}}',
    },
    {
      label: 'Stop All',
      payload: '{"linear":{"x":0.0,"y":0.0,"z":0.0},"angular":{"x":0.0,"y":0.0,"z":0.0}}',
    },
  ],
  '/wheel_cmd': [
    { label: 'All 60 RPM', payload: '[60.0, 60.0, 60.0, 60.0]' },
    { label: 'Right Strafe 70 RPM', payload: '[-70.0, 70.0, 70.0, -70.0]' },
    { label: 'Stop [0,0,0,0]', payload: '[0, 0, 0, 0]' },
  ],
  '/motor_cmd': [
    { label: 'Forward 0.5m', payload: '{"x":0.0,"y":0.5,"vel":0.3}' },
    { label: 'Strafe +0.4m', payload: '{"x":0.4,"y":0.0,"vel":0.25}' },
    { label: 'CSV 50 RPM', payload: '50,50,50,50' },
    { label: 'Key W', payload: 'W' },
    { label: 'Key 0 (Stop)', payload: '0' },
  ],
  '/config_set': [
    { label: 'Get Config', payload: 'get' },
    { label: 'Tune PID', payload: '{"kp":1.5,"ki":2.0,"kd":0.06}' },
    { label: 'Set key_rpm=100', payload: 'key_rpm=100' },
    { label: 'Save to NVS', payload: 'save' },
    { label: 'Reset Defaults', payload: 'reset' },
  ],
  '/wifi_set': [
    {
      label: 'Set Wi-Fi & Save',
      payload: '{"ssid":"LabRobotNet","password":"mypassword","save":true}',
    },
    {
      label: 'Switch to Wi-Fi UDP',
      payload: '{"agent_ip":"192.168.1.50","agent_port":8888,"transport":"wifi","save":true}',
    },
    { label: 'Switch to Serial', payload: 'serial' },
    { label: 'Status', payload: 'status' },
  ],
};

interface RosConsolePanelProps {
  mode: RuntimeMode;
  transport: TransportMode;
  snapshot: RosSnapshot;
  onSwitchTransport: (next: TransportMode) => void;
}

export const RosConsolePanel: React.FC<RosConsolePanelProps> = ({
  mode,
  transport,
  snapshot,
  onSwitchTransport,
}) => {
  const [selectedTopic, setSelectedTopic] = useState<SubTopic>('/motor_cmd');
  const [payloadText, setPayloadText] = useState<string>(
    TOPIC_PRESETS['/motor_cmd'][0].payload
  );
  const [recoveryInput, setRecoveryInput] = useState('serial');
  const [forceTick, setForceTick] = useState(0);

  const handleTopicChange = (topic: SubTopic) => {
    setSelectedTopic(topic);
    setPayloadText(TOPIC_PRESETS[topic][0].payload);
  };

  const handlePublish = (e: React.FormEvent) => {
    e.preventDefault();
    dispatchRosTopic(selectedTopic, payloadText);
    setForceTick((t) => t + 1);
  };

  const stateBadgeTone =
    snapshot.agentState === 'AGENT_CONNECTED'
      ? 'text-emerald-400'
      : snapshot.agentState === 'AGENT_AVAILABLE'
        ? 'text-cyan-400'
        : 'text-amber-400';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4" data-tick={forceTick}>
      {/* Left: micro-ROS Agent State Machine & Transport Controls */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <section className="hud-panel hud-reticle rounded-2xl p-4">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">
              micro-ROS Agent & Transport
            </h3>
            <span className={`text-xs font-mono font-semibold ${stateBadgeTone}`}>
              {snapshot.agentState}
            </span>
          </div>

          <div className="mb-3 flex items-center justify-between gap-2 pb-3 border-b border-slate-800">
            <span className="text-xs text-slate-400">Switch Transport</span>
            <div className="inline-flex items-center p-0.5 bg-[#070B14] border border-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => onSwitchTransport('serial')}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  transport === 'serial'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Usb className="w-3.5 h-3.5" />
                <span>Serial</span>
              </button>
              <button
                type="button"
                onClick={() => onSwitchTransport('wifi')}
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  transport === 'wifi'
                    ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/40'
                    : 'text-slate-400 hover:text-slate-200 border border-transparent'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                <span>Wi-Fi</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block">Configured Transport</span>
              <span className="font-mono font-medium text-slate-100">
                {gConfig.useWifiTransport ? 'wifi (UDP)' : 'serial (115200)'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Active Transport</span>
              <span className="font-mono font-medium text-slate-100">
                {snapshot.activeWifiTransport ? 'wifi (UDP)' : 'serial (fallback)'}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Wi-Fi STA State</span>
              <span className="font-mono font-medium text-slate-100">
                {snapshot.wifiStatus} ({snapshot.wifiIp})
              </span>
            </div>
            <div>
              <span className="text-slate-400 block">Agent Endpoint</span>
              <span className="font-mono font-medium text-slate-100">
                {gConfig.agentIp}:{gConfig.agentPort}
              </span>
            </div>
          </div>

          {mode === 'simulation' ? (
            <div className="mt-4 pt-3 border-t border-slate-800 space-y-2">
              <p className="text-xs font-medium text-slate-300">
                Simulated Host Agent Processes
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    rosSim.serialAgentOnline = !rosSim.serialAgentOnline;
                    setForceTick((t) => t + 1);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    snapshot.serialAgentOnline
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#070B14] border-slate-800 text-slate-400'
                  }`}
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>Serial: {snapshot.serialAgentOnline ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rosSim.udpAgentOnline = !rosSim.udpAgentOnline;
                    setForceTick((t) => t + 1);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 min-h-[44px] py-2 px-3 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    snapshot.udpAgentOnline
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                      : 'bg-[#070B14] border-slate-800 text-slate-400'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>UDP: {snapshot.udpAgentOnline ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 pt-3 border-t border-slate-800 space-y-2 text-xs">
              <p className="font-medium text-slate-300">
                Reality Hardware Bridge Setup
              </p>
              <pre className="p-2.5 rounded-lg bg-[#060A11] border border-slate-800 text-[11px] font-mono text-cyan-300 overflow-x-auto">
                ros2 launch rosbridge_server rosbridge_websocket_launch.xml
              </pre>
            </div>
          )}

          {/* Anti-Lockout Hardware Recovery */}
          <div className="mt-4 pt-3 border-t border-slate-800 space-y-2.5">
            <p className="text-xs font-medium text-slate-300">
              Anti-Lockout Recovery Controls
            </p>
            {mode === 'simulation' && (
              <button
                type="button"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  setBootButtonPressed(true);
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  setBootButtonPressed(false);
                }}
                onPointerCancel={() => setBootButtonPressed(false)}
                className="w-full min-h-[44px] relative overflow-hidden inline-flex items-center justify-center gap-2 py-2 px-3 rounded-xl border border-slate-700 bg-[#080E1A] hover:border-rose-500/40 text-slate-200 text-xs font-medium transition-colors touch-none select-none"
              >
                <span
                  className="absolute inset-y-0 left-0 bg-rose-500/25 transition-none"
                  style={{ width: `${Math.round(snapshot.bootHoldProgress * 100)}%` }}
                />
                <ShieldAlert className="w-4 h-4 text-rose-400 relative z-10" />
                <span className="relative z-10">
                  Hold GPIO 0 BOOT 3s to Factory Reset
                </span>
              </button>
            )}

            <div className="flex gap-2">
              <input
                type="text"
                value={recoveryInput}
                onChange={(e) => setRecoveryInput(e.target.value)}
                placeholder="serial or reset"
                className="flex-1 min-h-[42px] px-3 py-1.5 text-xs font-mono border border-slate-700/80 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="button"
                disabled={
                  mode === 'simulation'
                    ? snapshot.agentState === 'AGENT_CONNECTED'
                    : realityStore.webSerialState !== 'connected'
                }
                onClick={() => {
                  dispatchSerialRecovery(recoveryInput);
                  setForceTick((t) => t + 1);
                }}
                className="min-h-[42px] px-3.5 py-1.5 rounded-lg border border-slate-700 bg-[#0A1120] text-xs font-medium text-slate-200 hover:border-cyan-500/40 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
              >
                Send UART
              </button>
            </div>
          </div>
        </section>

        {/* Live Published Topic Payloads */}
        <section className="hud-panel rounded-2xl p-4 space-y-3">
          <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">
            Published Topics Snapshot
          </h3>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
              <span>/motor_status</span>
              <span>{gConfig.statusPubIntervalMs} ms</span>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#060A11] border border-slate-800 text-[11px] font-mono text-cyan-200 overflow-x-auto">
              {snapshot.motorStatus}
            </pre>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
              <span>/motor_info (Float32MultiArray[12])</span>
              <span>{gConfig.infoPubIntervalMs} ms</span>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#060A11] border border-slate-800 text-[11px] font-mono text-slate-200 overflow-x-auto tabular-nums">
              [{snapshot.motorInfo.map((n) => n.toFixed(2)).join(', ')}]
            </pre>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
              <span>/wifi_status</span>
              <span>{gConfig.wifiPubIntervalMs} ms</span>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#060A11] border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">
              {snapshot.wifiStatusJson}
            </pre>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-400 mb-1">
              <span>/config_info</span>
              <span>{gConfig.configPubIntervalMs} ms</span>
            </div>
            <pre className="p-2.5 rounded-lg bg-[#060A11] border border-slate-800 text-[11px] font-mono text-slate-300 whitespace-pre-wrap break-all">
              {snapshot.configInfoJson}
            </pre>
          </div>
        </section>
      </div>

      {/* Right: Topic Publisher Workbench & Event Log */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <section className="hud-panel hud-reticle rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">
              ROS 2 Topic Publisher (/esp32s3_car_node)
            </h3>
            <span className="text-[11px] text-slate-400 font-mono">
              {mode === 'simulation' ? 'Simulation Bus' : 'ROSBridge WS'} · ROS 2 Jazzy
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {(
              [
                '/cmd_vel',
                '/wheel_cmd',
                '/motor_cmd',
                '/config_set',
                '/wifi_set',
              ] as SubTopic[]
            ).map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => handleTopicChange(topic)}
                className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-mono border transition-colors whitespace-nowrap shrink-0 ${
                  selectedTopic === topic
                    ? 'bg-cyan-500/20 border-cyan-500/50 text-cyan-200 font-semibold'
                    : 'bg-[#070B14] border-slate-800 text-slate-400 hover:text-slate-200'
                }`}
              >
                {topic}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1.5 mb-3">
            {TOPIC_PRESETS[selectedTopic].map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() => setPayloadText(preset.payload)}
                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-800 bg-[#080E1A] hover:border-cyan-500/40 text-xs text-slate-300 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handlePublish} className="space-y-3">
            <textarea
              rows={3}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full p-3 text-xs font-mono border border-slate-700/80 rounded-xl bg-[#060A11] text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">
                {mode === 'simulation'
                  ? 'Dispatches into simulated firmware callback'
                  : 'Publishes over ROSBridge WS to ESP32-S3'}
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Publish to {selectedTopic}</span>
              </button>
            </div>
          </form>
        </section>

        {/* Chronological Event Stream */}
        <section className="hud-panel rounded-2xl p-4 flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-cyan-400" />
              <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">
                Node Event & Topic Bus Log
              </h3>
            </div>
            <button
              type="button"
              onClick={() => {
                if (mode === 'simulation') {
                  rosSim.logs.length = 0;
                } else {
                  realityStore.logs.length = 0;
                }
                setForceTick((t) => t + 1);
              }}
              className="min-h-[36px] px-2.5 text-xs text-slate-400 hover:text-slate-100"
            >
              Clear Log
            </button>
          </div>

          <div className="border border-slate-800 rounded-xl bg-[#060A11] divide-y divide-slate-800/70 max-h-[380px] overflow-y-auto">
            {snapshot.logs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                No topic events recorded yet.
              </div>
            ) : (
              snapshot.logs.map((ev) => (
                <div
                  key={ev.id}
                  className="px-3 py-2.5 text-xs font-mono flex flex-col sm:flex-row sm:items-start gap-1 sm:gap-3"
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <span
                      className={`w-8 font-semibold ${
                        ev.direction === 'SUB'
                          ? 'text-cyan-400'
                          : ev.direction === 'PUB'
                            ? 'text-emerald-400'
                            : 'text-amber-400'
                      }`}
                    >
                      {ev.direction}
                    </span>
                    <span className="sm:w-28 text-slate-200 font-medium truncate">
                      {ev.topic}
                    </span>
                  </div>
                  <span className="text-slate-400 break-all flex-1">
                    {ev.payload}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
