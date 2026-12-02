import React, { useState } from 'react';
import { Download, RotateCcw, Save, Upload } from 'lucide-react';
import {
  CONFIG_FIELDS,
  configApply,
  configLoad,
  configReset,
  configSave,
  configToJson,
  gConfig,
  hasSavedNvsConfig,
} from '../sim/config';
import { MOTOR_PINOUTS } from '../sim/motorControl';
import {
  publishConfigInfo,
  publishWifiStatus,
  wifiConnect,
  wifiDisconnect,
} from '../sim/rosComm';
import {
  dispatchConfigApply,
  dispatchRosTopic,
  type RuntimeMode,
} from '../sim/runtime';

export const ConfigAndPinoutPanel: React.FC<{
  mode: RuntimeMode;
  onConfigChange: () => void;
}> = ({ mode, onConfigChange }) => {
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [rawCommand, setRawCommand] = useState(
    '{"kp":1.2,"ki":1.8,"kd":0.05,"key_rpm":80}'
  );

  const [ssid, setSsid] = useState(gConfig.wifiSsid);
  const [pwd, setPwd] = useState(gConfig.wifiPassword);
  const [agentIp, setAgentIp] = useState(gConfig.agentIp);
  const [agentPort, setAgentPort] = useState(String(gConfig.agentPort));
  const [transport, setTransport] = useState<'serial' | 'wifi'>(
    gConfig.useWifiTransport ? 'wifi' : 'serial'
  );

  const syncNetworkInputsFromConfig = () => {
    setSsid(gConfig.wifiSsid);
    setPwd(gConfig.wifiPassword);
    setAgentIp(gConfig.agentIp);
    setAgentPort(String(gConfig.agentPort));
    setTransport(gConfig.useWifiTransport ? 'wifi' : 'serial');
  };

  const applyField = (name: string, val: string) => {
    dispatchConfigApply(`${name}=${val}`);
    onConfigChange();
  };

  const applyNetworkSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const cmd = JSON.stringify({
      ssid,
      password: pwd,
      agent_ip: agentIp,
      agent_port: Number(agentPort),
      transport,
    });
    if (mode === 'simulation') {
      const { result } = configApply(cmd);
      if (result.wifiChanged) {
        if (gConfig.wifiSsid.length > 0) {
          wifiConnect(gConfig.wifiSsid, gConfig.wifiPassword);
        } else {
          wifiDisconnect();
        }
      }
      publishConfigInfo();
      publishWifiStatus();
      setStatusMessage('Applied Wi-Fi & transport configuration');
    } else {
      configApply(cmd);
      dispatchRosTopic('/wifi_set', cmd);
      setStatusMessage('Published Wi-Fi & transport update to /wifi_set');
    }
    onConfigChange();
  };

  const handleSaveNvs = () => {
    if (mode === 'simulation') {
      configSave();
      setStatusMessage('Saved RobotConfig to browser NVS ("car_cfg")');
    } else {
      dispatchRosTopic('/config_set', 'save');
      setStatusMessage('Sent "save" command to ESP32-S3 /config_set');
    }
    onConfigChange();
  };

  const handleLoadNvs = () => {
    if (mode === 'simulation') {
      const ok = configLoad();
      syncNetworkInputsFromConfig();
      publishConfigInfo();
      publishWifiStatus();
      setStatusMessage(
        ok
          ? 'Loaded RobotConfig from browser NVS ("car_cfg")'
          : 'No saved NVS record found in "car_cfg"'
      );
    } else {
      dispatchRosTopic('/config_set', 'load');
      setStatusMessage('Sent "load" command to ESP32-S3 /config_set');
    }
    onConfigChange();
  };

  const handleReset = () => {
    if (mode === 'simulation') {
      configReset();
      syncNetworkInputsFromConfig();
      wifiDisconnect();
      publishConfigInfo();
      publishWifiStatus();
      setStatusMessage('Reset all parameters to firmware defaults');
    } else {
      dispatchRosTopic('/config_set', 'reset');
      setStatusMessage('Sent "reset" command to ESP32-S3 /config_set');
    }
    onConfigChange();
  };

  const handleRawApply = (e: React.FormEvent) => {
    e.preventDefault();
    const changed = dispatchConfigApply(rawCommand);
    syncNetworkInputsFromConfig();
    onConfigChange();
    setStatusMessage(
      mode === 'simulation'
        ? changed
          ? 'Applied configApply() command'
          : 'Executed configApply() command (no parameter mutations)'
        : 'Published raw command to ESP32-S3 /config_set'
    );
  };

  const groups: Array<{
    key: 'encoder' | 'kinematics' | 'pid' | 'telemetry';
    title: string;
  }> = [
    { key: 'pid', title: 'PID Loop & Filtering' },
    { key: 'kinematics', title: 'Mecanum Kinematics' },
    { key: 'encoder', title: 'Encoder & Motor Limits' },
    { key: 'telemetry', title: 'micro-ROS Publish Rates' },
  ];

  return (
    <div className="space-y-4">
      {/* Top NVS Persistence & Raw Parser Bar */}
      <div className="hud-panel hud-reticle rounded-2xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">
            Runtime NVS Configuration (car_cfg)
          </h3>
          <p className="text-xs text-slate-400">
            {hasSavedNvsConfig()
              ? 'NVS flash store active · Changes dispatch immediately'
              : 'Using firmware defaults · Save to persist across reboots'}
          </p>
          {statusMessage && (
            <p className="mt-1.5 text-xs font-mono text-cyan-300">{statusMessage}</p>
          )}
        </div>

        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleSaveNvs}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save NVS</span>
          </button>
          <button
            type="button"
            onClick={handleLoadNvs}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-700 bg-[#080E1A] hover:border-cyan-500/40 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Load NVS</span>
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-700 bg-[#080E1A] hover:border-rose-500/40 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(configToJson());
              setStatusMessage('Copied configToJson() output to clipboard');
            }}
            className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-700 bg-[#080E1A] hover:border-cyan-500/40 text-slate-200 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Copy JSON</span>
          </button>
        </div>
      </div>

      {/* Numeric Parameter Groups */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {groups.map((grp) => {
          const fields = CONFIG_FIELDS.filter((f) => f.group === grp.key);
          return (
            <section
              key={grp.key}
              className="hud-panel rounded-2xl p-4"
            >
              <h4 className="font-display text-sm font-bold tracking-wide text-slate-100 mb-3">
                {grp.title}
              </h4>

              {grp.key === 'kinematics' && (
                <div className="mb-4 p-3 rounded-xl border border-slate-800 bg-[#070B14]">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <span className="text-xs font-medium text-slate-200">
                      Mecanum Wheel Layout (Top View)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const recLat = gConfig.topView === 'o_top' ? '-1' : '1';
                        dispatchConfigApply(`lat_sign=${recLat},yaw_sign=1`);
                        onConfigChange();
                        setStatusMessage(
                          `Applied ${gConfig.topView} recommended signs (lat_sign=${recLat}, yaw_sign=1)`
                        );
                      }}
                      className="text-[11px] font-mono text-cyan-300 hover:text-cyan-200 underline underline-offset-2 min-h-[32px]"
                    >
                      Apply Recommended Signs
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        applyField('top_view', 'o_top');
                        setStatusMessage(
                          'Top View set to O-Top / X-Ground (Top: FL=/, FR=\\, RL=\\, RR=/)'
                        );
                      }}
                      className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors ${
                        gConfig.topView === 'o_top'
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-[#0A101E] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-semibold">O-Top / X-Ground</div>
                      <div
                        className={`text-[10px] font-mono ${
                          gConfig.topView === 'o_top' ? 'text-cyan-300' : 'text-slate-500'
                        }`}
                      >
                        Top: FL=/ FR=\ RL=\ RR=/
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        applyField('top_view', 'x_top');
                        setStatusMessage(
                          'Top View set to X-Top / O-Ground (Top: FL=\\, FR=/, RL=/, RR=\\)'
                        );
                      }}
                      className={`min-h-[52px] px-3 py-2 rounded-xl border text-left transition-colors ${
                        gConfig.topView === 'x_top'
                          ? 'bg-cyan-500/20 border-cyan-400 text-cyan-100'
                          : 'bg-[#0A101E] border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      <div className="text-xs font-semibold">X-Top / O-Ground</div>
                      <div
                        className={`text-[10px] font-mono ${
                          gConfig.topView === 'x_top' ? 'text-cyan-300' : 'text-slate-500'
                        }`}
                      >
                        Top: FL=\ FR=/ RL=/ RR=\
                      </div>
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-3">
                {fields
                  .filter(
                    (f) =>
                      !f.name.startsWith('inv_') && !f.name.startsWith('enc_')
                  )
                  .map((f) => {
                    const currentVal = gConfig[f.prop] as number;
                    const isSignField = f.name === 'lat_sign' || f.name === 'yaw_sign';
                    return (
                      <div
                        key={f.name}
                        className="grid grid-cols-12 items-center gap-2 text-xs"
                      >
                        <div className="col-span-5">
                          <div className="font-medium text-slate-200">{f.label}</div>
                          <div className="text-[11px] font-mono text-slate-500">
                            {f.name} ({f.minVal}..{f.maxVal})
                          </div>
                        </div>
                        <div className="col-span-5 sm:col-span-4">
                          {isSignField ? (
                            <div className="grid grid-cols-2 gap-1.5">
                              <button
                                type="button"
                                onClick={() => applyField(f.name, '-1')}
                                className={`min-h-[42px] py-1.5 rounded-lg border font-mono text-xs transition-colors ${
                                  currentVal < 0
                                    ? 'bg-cyan-500 border-cyan-300 text-slate-950 font-bold'
                                    : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                -1
                              </button>
                              <button
                                type="button"
                                onClick={() => applyField(f.name, '1')}
                                className={`min-h-[42px] py-1.5 rounded-lg border font-mono text-xs transition-colors ${
                                  currentVal > 0
                                    ? 'bg-cyan-500 border-cyan-300 text-slate-950 font-bold'
                                    : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                                }`}
                              >
                                +1
                              </button>
                            </div>
                          ) : (
                            <input
                              type="number"
                              min={f.minVal}
                              max={f.maxVal}
                              step={f.step}
                              value={currentVal}
                              onChange={(e) => applyField(f.name, e.target.value)}
                              className="w-full min-h-[42px] px-2.5 py-1.5 font-mono tabular-nums border border-slate-800 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                            />
                          )}
                        </div>
                        <div className="col-span-2 sm:col-span-3 text-right font-mono text-slate-400">
                          {f.unit || '—'}
                        </div>
                      </div>
                    );
                  })}
              </div>
            </section>
          );
        })}
      </div>

      {/* Wi-Fi & Transport + Quote-Aware Parser */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="hud-panel rounded-2xl p-4">
          <h4 className="font-display text-sm font-bold tracking-wide text-slate-100 mb-3">
            Wi-Fi STA & micro-ROS Transport
          </h4>
          <form onSubmit={applyNetworkSettings} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-slate-400 font-mono">ssid</span>
                <input
                  type="text"
                  maxLength={32}
                  value={ssid}
                  onChange={(e) => setSsid(e.target.value)}
                  placeholder="Wi-Fi SSID"
                  className="mt-1 w-full min-h-[42px] px-2.5 py-1.5 font-mono border border-slate-800 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
              <label className="block">
                <span className="text-slate-400 font-mono">password</span>
                <input
                  type="password"
                  maxLength={64}
                  value={pwd}
                  onChange={(e) => setPwd(e.target.value)}
                  placeholder="Open if blank"
                  className="mt-1 w-full min-h-[42px] px-2.5 py-1.5 font-mono border border-slate-800 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
              <label className="block">
                <span className="text-slate-400 font-mono">agent_ip</span>
                <input
                  type="text"
                  value={agentIp}
                  onChange={(e) => setAgentIp(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-2.5 py-1.5 font-mono border border-slate-800 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
              <label className="block">
                <span className="text-slate-400 font-mono">agent_port</span>
                <input
                  type="number"
                  min={1}
                  max={65535}
                  value={agentPort}
                  onChange={(e) => setAgentPort(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-2.5 py-1.5 font-mono tabular-nums border border-slate-800 rounded-lg bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
                />
              </label>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <span className="text-slate-400 font-mono">transport:</span>
                <button
                  type="button"
                  onClick={() => setTransport('serial')}
                  className={`min-h-[38px] px-3 py-1 rounded-lg border font-mono ${
                    transport === 'serial'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-[#070B14] border-slate-800 text-slate-400'
                  }`}
                >
                  serial
                </button>
                <button
                  type="button"
                  onClick={() => setTransport('wifi')}
                  className={`min-h-[38px] px-3 py-1 rounded-lg border font-mono ${
                    transport === 'wifi'
                      ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                      : 'bg-[#070B14] border-slate-800 text-slate-400'
                  }`}
                >
                  wifi
                </button>
              </div>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Apply Network
              </button>
            </div>
          </form>
        </section>

        <section className="hud-panel rounded-2xl p-4">
          <h4 className="font-display text-sm font-bold tracking-wide text-slate-100 mb-1">
            Quote-Aware configApply() Parser
          </h4>
          <p className="text-xs text-slate-400 mb-3">
            Accepts JSON, key=value pairs, aliases (pulses_per_rev, use_wifi), or save/load/reset/get.
          </p>
          <form onSubmit={handleRawApply} className="space-y-2.5">
            <textarea
              rows={3}
              value={rawCommand}
              onChange={(e) => setRawCommand(e.target.value)}
              className="w-full p-2.5 text-xs font-mono border border-slate-800 rounded-xl bg-[#070B14] text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-mono text-slate-400">
                wheelCircum = {gConfig.wheelCircum.toFixed(4)} m
              </span>
              <button
                type="submit"
                className="min-h-[42px] px-4 py-2 rounded-xl border border-cyan-500/40 bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                Run configApply()
              </button>
            </div>
          </form>
        </section>
      </div>

      {/* Hardware Pinout Matrix */}
      <section className="hud-panel rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h4 className="font-display text-sm font-bold tracking-wide text-slate-100">
              ESP32-S3 DevKitC-1 Hardware Pinout & Polarity
            </h4>
            <p className="text-xs text-slate-400">
              LEDC 1 kHz 8-bit PWM H-bridge channels · Quadrature RISING ISRs · BOOT GPIO 0
            </p>
          </div>
          <span className="text-xs font-mono text-cyan-400">
            esp32-s3-devkitc-1
          </span>
        </div>

        {/* Mobile Pinout Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 md:hidden font-mono tabular-nums text-xs">
          {MOTOR_PINOUTS.map((p) => {
            const invKey = `inv_${p.id.toLowerCase()}` as
              | 'inv_fl'
              | 'inv_fr'
              | 'inv_rl'
              | 'inv_rr';
            const encKey = `enc_${p.id.toLowerCase()}` as
              | 'enc_fl'
              | 'enc_fr'
              | 'enc_rl'
              | 'enc_rr';
            const invProp =
              p.id === 'FL'
                ? 'invFl'
                : p.id === 'FR'
                  ? 'invFr'
                  : p.id === 'RL'
                    ? 'invRl'
                    : 'invRr';
            const encProp =
              p.id === 'FL'
                ? 'encFl'
                : p.id === 'FR'
                  ? 'encFr'
                  : p.id === 'RL'
                    ? 'encRl'
                    : 'encRr';
            const invOn = gConfig[invProp] !== 0;
            const encOn = gConfig[encProp] !== 0;
            return (
              <div
                key={p.id}
                className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-2.5"
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-cyan-300">{p.label}</span>
                  <span className="text-[11px] text-slate-400">
                    PWM {p.pwm} · IN {p.in1}/{p.in2} · ENC {p.encA}/{p.encB}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      applyField(invKey, invOn ? '0' : '1');
                      setStatusMessage(`Set ${invKey}=${invOn ? 0 : 1}`);
                    }}
                    className={`min-h-[42px] px-2 py-1.5 rounded-lg border text-[11px] transition-colors ${
                      invOn
                        ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                        : 'bg-[#0B1220] border-slate-800 text-slate-300'
                    }`}
                  >
                    {invKey}={invOn ? '1' : '0'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      applyField(encKey, encOn ? '0' : '1');
                      setStatusMessage(`Set ${encKey}=${encOn ? 0 : 1}`);
                    }}
                    className={`min-h-[42px] px-2 py-1.5 rounded-lg border text-[11px] transition-colors ${
                      encOn
                        ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                        : 'bg-[#0B1220] border-slate-800 text-slate-300'
                    }`}
                  >
                    {encKey}={encOn ? '1 (flip)' : '0'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Desktop Pinout Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400">
                <th className="py-2 pr-4 font-medium">Wheel</th>
                <th className="py-2 px-3 font-medium">IN1</th>
                <th className="py-2 px-3 font-medium">IN2</th>
                <th className="py-2 px-3 font-medium">PWM</th>
                <th className="py-2 px-3 font-medium">ENC_A (ISR)</th>
                <th className="py-2 px-3 font-medium">ENC_B</th>
                <th className="py-2 px-3 font-medium text-center">Motor + Enc Inv</th>
                <th className="py-2 pl-3 font-medium text-right">Enc-Only Flip</th>
              </tr>
            </thead>
            <tbody>
              {MOTOR_PINOUTS.map((p) => {
                const invKey = `inv_${p.id.toLowerCase()}` as
                  | 'inv_fl'
                  | 'inv_fr'
                  | 'inv_rl'
                  | 'inv_rr';
                const encKey = `enc_${p.id.toLowerCase()}` as
                  | 'enc_fl'
                  | 'enc_fr'
                  | 'enc_rl'
                  | 'enc_rr';
                const invProp =
                  p.id === 'FL'
                    ? 'invFl'
                    : p.id === 'FR'
                      ? 'invFr'
                      : p.id === 'RL'
                        ? 'invRl'
                        : 'invRr';
                const encProp =
                  p.id === 'FL'
                    ? 'encFl'
                    : p.id === 'FR'
                      ? 'encFr'
                      : p.id === 'RL'
                        ? 'encRl'
                        : 'encRr';
                const invOn = gConfig[invProp] !== 0;
                const encOn = gConfig[encProp] !== 0;
                return (
                  <tr key={p.id} className="border-b border-slate-800/60 text-slate-200">
                    <td className="py-2.5 pr-4 font-semibold text-cyan-300">{p.label}</td>
                    <td className="py-2.5 px-3">GPIO {p.in1}</td>
                    <td className="py-2.5 px-3">GPIO {p.in2}</td>
                    <td className="py-2.5 px-3">GPIO {p.pwm}</td>
                    <td className="py-2.5 px-3">GPIO {p.encA}</td>
                    <td className="py-2.5 px-3">GPIO {p.encB}</td>
                    <td className="py-2.5 px-3 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          applyField(invKey, invOn ? '0' : '1');
                          setStatusMessage(`Set ${invKey}=${invOn ? 0 : 1}`);
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] transition-colors ${
                          invOn
                            ? 'bg-cyan-500/20 border-cyan-400 text-cyan-200'
                            : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {invKey}={invOn ? '1 (true)' : '0 (false)'}
                      </button>
                    </td>
                    <td className="py-2.5 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          applyField(encKey, encOn ? '0' : '1');
                          setStatusMessage(`Set ${encKey}=${encOn ? 0 : 1}`);
                        }}
                        className={`px-3 py-1.5 rounded-lg border text-[11px] transition-colors ${
                          encOn
                            ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                            : 'bg-[#070B14] border-slate-800 text-slate-300 hover:border-slate-700'
                        }`}
                      >
                        {encKey}={encOn ? '1 (flip)' : '0 (norm)'}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
