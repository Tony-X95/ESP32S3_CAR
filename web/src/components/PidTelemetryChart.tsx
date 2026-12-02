import React, { useState } from 'react';
import { gConfig } from '../sim/config';
import { getActiveMotors, getActiveRpmHistory } from '../sim/runtime';

const WHEEL_SERIES = [
  { key: 'fl' as const, targetKey: 'flTarget' as const, label: 'FL', color: '#22D3EE' },
  { key: 'fr' as const, targetKey: 'frTarget' as const, label: 'FR', color: '#60A5FA' },
  { key: 'rl' as const, targetKey: 'rlTarget' as const, label: 'RL', color: '#FBBF24' },
  { key: 'rr' as const, targetKey: 'rrTarget' as const, label: 'RR', color: '#34D399' },
];

export const PidTelemetryChart: React.FC<{ tick: number }> = () => {
  const [visible, setVisible] = useState<Record<string, boolean>>({
    fl: true,
    fr: true,
    rl: true,
    rr: true,
  });

  const width = 820;
  const height = 230;
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 26;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const yMax = Math.max(40, gConfig.maxRpm);
  const yMin = -yMax;

  const mapY = (rpm: number) => {
    const clamped = Math.max(yMin, Math.min(yMax, rpm));
    return padT + ((yMax - clamped) / (yMax - yMin)) * plotH;
  };

  const mapX = (idx: number, len: number) => {
    if (len <= 1) return padL + plotW;
    return padL + (idx / (len - 1)) * plotW;
  };

  const rpmHistory = getActiveRpmHistory();
  const motors = getActiveMotors();

  const buildPath = (extractor: (s: (typeof rpmHistory)[number]) => number) => {
    if (rpmHistory.length === 0) return '';
    return rpmHistory
      .map(
        (s, i) =>
          `${i === 0 ? 'M' : 'L'}${mapX(i, rpmHistory.length).toFixed(1)},${mapY(
            extractor(s)
          ).toFixed(1)}`
      )
      .join(' ');
  };

  const gridLevels = [yMax, yMax / 2, 0, -yMax / 2, -yMax];

  return (
    <div className="hud-panel hud-reticle rounded-2xl p-4">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h3 className="font-display text-sm font-bold tracking-wide text-slate-100">
            Closed-Loop PID Oscilloscope
          </h3>
          <p className="text-[11px] text-slate-400 font-mono tabular-nums">
            Kp={gConfig.kp.toFixed(2)} · Ki={gConfig.ki.toFixed(2)} · Kd={gConfig.kd.toFixed(2)} · α={gConfig.rpmFilterAlpha.toFixed(2)} · Loop={gConfig.pidIntervalMs}ms
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {WHEEL_SERIES.map((w) => {
            const active = visible[w.key];
            return (
              <button
                key={w.key}
                type="button"
                onClick={() =>
                  setVisible((prev) => ({ ...prev, [w.key]: !prev[w.key] }))
                }
                className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-lg border text-xs font-mono transition-colors ${
                  active
                    ? 'bg-slate-800/90 border-cyan-500/40 text-slate-100'
                    : 'bg-[#070B14] border-slate-800 text-slate-500 hover:text-slate-300'
                }`}
              >
                <span
                  className="w-2 h-2 rounded-xs"
                  style={{ backgroundColor: w.color }}
                />
                <span>{w.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="w-full overflow-hidden rounded-xl border border-slate-800 bg-[#060A11]">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-48 sm:h-60 block"
        >
          {gridLevels.map((lvl) => {
            const y = mapY(lvl);
            const isZero = Math.abs(lvl) < 0.01;
            return (
              <g key={lvl}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke={isZero ? 'rgba(56, 189, 248, 0.35)' : 'rgba(30, 41, 59, 0.8)'}
                  strokeWidth={isZero ? 1.2 : 1}
                  strokeDasharray={isZero ? undefined : '3,3'}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  {lvl.toFixed(0)}
                </text>
              </g>
            );
          })}

          {WHEEL_SERIES.map((w) => {
            if (!visible[w.key]) return null;
            const targetPath = buildPath((s) => s[w.targetKey]);
            const actualPath = buildPath((s) => s[w.key]);
            return (
              <g key={w.key}>
                {targetPath && (
                  <path
                    d={targetPath}
                    fill="none"
                    stroke={w.color}
                    strokeWidth={1.3}
                    strokeDasharray="4,4"
                    opacity={0.5}
                  />
                )}
                {actualPath && (
                  <path
                    d={actualPath}
                    fill="none"
                    stroke={w.color}
                    strokeWidth={2.2}
                  />
                )}
              </g>
            );
          })}

          <text
            x={padL}
            y={height - 6}
            className="fill-slate-500 text-[10px] font-mono"
          >
            Solid: Filtered Encoder RPM · Dashed: Target RPM
          </text>
        </svg>
      </div>

      {/* Mobile Motor Telemetry Cards */}
      <div className="mt-4 grid grid-cols-2 gap-2.5 md:hidden font-mono tabular-nums text-xs">
        {motors.map((m) => (
          <div
            key={m.id}
            className="rounded-xl border border-slate-800 bg-[#070B14] p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between">
              <span className="font-semibold text-cyan-300">m{m.id}</span>
              <span className="text-[11px] text-slate-400">
                PWM {m.pwmDuty} ({m.pwmCommand >= 0 ? '+' : '-'})
              </span>
            </div>
            <div className="flex justify-between text-slate-200">
              <span className="text-slate-400">RPM</span>
              <span>
                {m.currentRPM.toFixed(1)} / {m.targetRPM.toFixed(1)}
              </span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span className="text-slate-400">Err</span>
              <span>{m.error.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-slate-300">
              <span className="text-slate-400">Odom</span>
              <span>{m.dist().toFixed(3)} m</span>
            </div>
          </div>
        ))}
      </div>

      {/* Desktop PID State Table */}
      <div className="mt-4 hidden md:block overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-slate-800 text-slate-400">
              <th className="py-2 pr-4 font-medium">Motor</th>
              <th className="py-2 px-3 font-medium">Target RPM</th>
              <th className="py-2 px-3 font-medium">Current RPM</th>
              <th className="py-2 px-3 font-medium">Error</th>
              <th className="py-2 px-3 font-medium">Integral</th>
              <th className="py-2 px-3 font-medium">PWM Duty</th>
              <th className="py-2 pl-3 font-medium text-right">Odometry</th>
            </tr>
          </thead>
          <tbody>
            {motors.map((m) => (
              <tr key={m.id} className="border-b border-slate-800/60 text-slate-200">
                <td className="py-2.5 pr-4 font-semibold text-cyan-300">m{m.id}</td>
                <td className="py-2.5 px-3">{m.targetRPM.toFixed(1)}</td>
                <td className="py-2.5 px-3">{m.currentRPM.toFixed(1)}</td>
                <td className="py-2.5 px-3">{m.error.toFixed(2)}</td>
                <td className="py-2.5 px-3">{m.integral.toFixed(2)}</td>
                <td className="py-2.5 px-3">
                  {m.pwmDuty} / 255 ({m.pwmCommand >= 0 ? '+' : '-'})
                </td>
                <td className="py-2.5 pl-3 text-right">{m.dist().toFixed(4)} m</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
