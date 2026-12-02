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
    { label: 'Right Strafe 70 RPM', payload: '[70.0, -70.0, -70.0, 70.0]' },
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
      ? 'text-emerald-700'
      : snapshot.agentState === 'AGENT_AVAILABLE'
        ? 'text-cyan-700'
        : 'text-amber-700';

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4" data-tick={forceTick}>
      {/* Left: micro-ROS Agent State Machine & Transport Controls */}
      <div className="lg:col-span-5 flex flex-col gap-4">
        <section className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              micro-ROS Agent & Dual Transport
            </h3>
            <span className={`text-xs font-mono font-semibold ${stateBadgeTone}`}>
              {snapshot.agentState}
            </span>
          </div>

          {/* Direct Serial / Wi-Fi Switch */}
          <div className="mb-3 flex items-center justify-between gap-2 pb-3 border-b border-slate-100">
            <span className="text-xs text-slate-600">Switch Transport</span>
            <div className="inline-flex items-center p-0.5 bg-slate-100 border border-slate-200 rounded-md">
              <button
                type="button"
                onClick={() => onSwitchTransport('serial')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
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
                onClick={() => onSwitchTransport('wifi')}
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded text-xs font-medium transition-colors ${
                  transport === 'wifi'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Wifi className="w-3.5 h-3.5" />
                Wi-Fi
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <span className="text-slate-500 block">Configured Transport</span>
              <span className="font-mono font-medium text-slate-900">
                {gConfig.useWifiTransport ? 'wifi (UDP)' : 'serial (115200)'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Active Transport</span>
              <span className="font-mono font-medium text-slate-900">
                {snapshot.activeWifiTransport ? 'wifi (UDP)' : 'serial (fallback/active)'}
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Wi-Fi STA State</span>
              <span className="font-mono font-medium text-slate-900">
                {snapshot.wifiStatus} ({snapshot.wifiIp})
              </span>
            </div>
            <div>
              <span className="text-slate-500 block">Agent Endpoint</span>
              <span className="font-mono font-medium text-slate-900">
                {gConfig.agentIp}:{gConfig.agentPort}
              </span>
            </div>
          </div>

          {mode === 'simulation' ? (
            <div className="mt-4 pt-3 border-t border-slate-100 space-y-2">
              <p className="text-xs font-medium text-slate-700">
                Simulated Host Agent Processes
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    rosSim.serialAgentOnline = !rosSim.serialAgentOnline;
                    setForceTick((t) => t + 1);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded border text-xs font-medium transition-colors ${
                    snapshot.serialAgentOnline
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <Usb className="w-3.5 h-3.5" />
                  <span>Serial Agent: {snapshot.serialAgentOnline ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    rosSim.udpAgentOnline = !rosSim.udpAgentOnline;
                    setForceTick((t) => t + 1);
                  }}
                  className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded border text-xs font-medium transition-colors ${
                    snapshot.udpAgentOnline
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-slate-50 border-slate-200 text-slate-600'
                  }`}
                >
                  <Wifi className="w-3.5 h-3.5" />
                  <span>UDP Agent: {snapshot.udpAgentOnline ? 'ON' : 'OFF'}</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-4 pt-3 border-t border-slate-100 space-y-2 text-xs">
              <p className="font-medium text-slate-700">
                Reality Hardware Bridge Setup
              </p>
              <pre className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-700 overflow-x-auto">
                ros2 launch rosbridge_server rosbridge_websocket_launch.xml
              </pre>
            </div>
          )}

          {/* Anti-Lockout Hardware Recovery */}
          <div className="mt-4 pt-3 border-t border-slate-100 space-y-2.5">
            <p className="text-xs font-medium text-slate-700">
              Anti-Lockout Recovery Controls
            </p>
            {mode === 'simulation' && (
              <button
                type="button"
                onMouseDown={() => setBootButtonPressed(true)}
                onMouseUp={() => setBootButtonPressed(false)}
                onMouseLeave={() => setBootButtonPressed(false)}
                className="w-full relative overflow-hidden inline-flex items-center justify-center gap-2 py-2 px-3 rounded border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-800 text-xs font-medium transition-colors select-none"
              >
                <span
                  className="absolute inset-y-0 left-0 bg-rose-500/20 transition-none"
                  style={{ width: `${Math.round(snapshot.bootHoldProgress * 100)}%` }}
                />
                <ShieldAlert className="w-3.5 h-3.5 text-rose-600 relative z-10" />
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
                className="flex-1 px-2.5 py-1.5 text-xs font-mono border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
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
                className="px-3 py-1.5 rounded border border-slate-200 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                title={
                  mode === 'simulation'
                    ? 'Active when simulated micro-ROS agent is disconnected'
                    : 'Sends plain-text recovery line over connected USB Web Serial'
                }
              >
                Send UART Text
              </button>
            </div>
          </div>
        </section>

        {/* Live Published Topic Payloads */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">
            Published Topics Snapshot
          </h3>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mb-1">
              <span>/motor_status</span>
              <span>{gConfig.statusPubIntervalMs} ms</span>
            </div>
            <pre className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 overflow-x-auto">
              {snapshot.motorStatus}
            </pre>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mb-1">
              <span>/motor_info (Float32MultiArray[12])</span>
              <span>{gConfig.infoPubIntervalMs} ms</span>
            </div>
            <pre className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 overflow-x-auto tabular-nums">
              [{snapshot.motorInfo.map((n) => n.toFixed(2)).join(', ')}]
            </pre>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mb-1">
              <span>/wifi_status</span>
              <span>{gConfig.wifiPubIntervalMs} ms</span>
            </div>
            <pre className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 whitespace-pre-wrap break-all">
              {snapshot.wifiStatusJson}
            </pre>
          </div>

          <div>
            <div className="flex justify-between text-[11px] font-mono text-slate-500 mb-1">
              <span>/config_info</span>
              <span>{gConfig.configPubIntervalMs} ms</span>
            </div>
            <pre className="p-2 rounded bg-slate-50 border border-slate-200 text-[11px] font-mono text-slate-800 whitespace-pre-wrap break-all">
              {snapshot.configInfoJson}
            </pre>
          </div>
        </section>
      </div>

      {/* Right: Topic Publisher Workbench & Event Log */}
      <div className="lg:col-span-7 flex flex-col gap-4">
        <section className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-sm font-semibold text-slate-900">
              ROS 2 Topic Publisher (/esp32s3_car_node)
            </h3>
            <span className="text-xs text-slate-500 font-mono">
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
                className={`px-3 py-1.5 rounded text-xs font-mono border transition-colors ${
                  selectedTopic === topic
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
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
                className="px-2.5 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-xs text-slate-600 transition-colors"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <form onSubmit={handlePublish} className="space-y-2.5">
            <textarea
              rows={3}
              value={payloadText}
              onChange={(e) => setPayloadText(e.target.value)}
              className="w-full p-2.5 text-xs font-mono border border-slate-200 rounded bg-slate-50 focus:outline-none focus:border-cyan-600"
            />
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">
                {mode === 'simulation'
                  ? 'Dispatches into simulated firmware subscription callback'
                  : 'Publishes over ROSBridge WebSocket to real ESP32-S3 node'}
              </span>
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-cyan-600 hover:bg-cyan-700 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                Publish to {selectedTopic}
              </button>
            </div>
          </form>
        </section>

        {/* Chronological Event Stream */}
        <section className="bg-white border border-slate-200 rounded-lg p-4 flex-1 flex flex-col">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-cyan-600" />
              <h3 className="text-sm font-semibold text-slate-900">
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
              className="text-xs text-slate-500 hover:text-slate-900"
            >
              Clear Log
            </button>
          </div>

          <div className="border border-slate-200 rounded bg-slate-50 divide-y divide-slate-200 max-h-[380px] overflow-y-auto">
            {snapshot.logs.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                No topic events recorded yet.
              </div>
            ) : (
              snapshot.logs.map((ev) => (
                <div
                  key={ev.id}
                  className="px-3 py-2 text-xs font-mono flex items-start gap-3"
                >
                  <span
                    className={`shrink-0 w-9 font-semibold ${
                      ev.direction === 'SUB'
                        ? 'text-cyan-700'
                        : ev.direction === 'PUB'
                          ? 'text-emerald-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {ev.direction}
                  </span>
                  <span className="shrink-0 w-28 text-slate-800 font-medium truncate">
                    {ev.topic}
                  </span>
                  <span className="text-slate-600 break-all flex-1">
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
