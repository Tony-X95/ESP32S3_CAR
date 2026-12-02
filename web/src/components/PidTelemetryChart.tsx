import React, { useState } from 'react';
import { gConfig } from '../sim/config';
import { getActiveMotors, getActiveRpmHistory } from '../sim/runtime';

const WHEEL_SERIES = [
  { key: 'fl' as const, targetKey: 'flTarget' as const, label: 'FL', color: '#0891B2' },
  { key: 'fr' as const, targetKey: 'frTarget' as const, label: 'FR', color: '#2563EB' },
  { key: 'rl' as const, targetKey: 'rlTarget' as const, label: 'RL', color: '#D97706' },
  { key: 'rr' as const, targetKey: 'rrTarget' as const, label: 'RR', color: '#059669' },
];

export const PidTelemetryChart: React.FC<{ tick: number }> = () => {
  const [visible, setVisible] = useState<Record<string, boolean>>({
    fl: true,
    fr: true,
    rl: true,
    rr: true,
  });

  const width = 820;
  const height = 220;
  const padL = 44;
  const padR = 16;
  const padT = 14;
  const padB = 24;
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
    <div className="bg-white border border-slate-200 rounded-lg p-4">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">
            Closed-Loop PID Tracking (Current vs Target RPM)
          </h3>
          <p className="text-xs text-slate-500 font-mono">
            Kp={gConfig.kp.toFixed(2)} · Ki={gConfig.ki.toFixed(2)} · Kd={gConfig.kd.toFixed(2)} · α={gConfig.rpmFilterAlpha.toFixed(2)} · Loop={gConfig.pidIntervalMs}ms
          </p>
        </div>

        <div className="flex items-center gap-2">
          {WHEEL_SERIES.map((w) => {
            const active = visible[w.key];
            return (
              <button
                key={w.key}
                type="button"
                onClick={() =>
                  setVisible((prev) => ({ ...prev, [w.key]: !prev[w.key] }))
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded border text-xs font-mono transition-colors ${
                  active
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-slate-50 border-slate-200 text-slate-500 hover:text-slate-800'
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

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-56 block bg-slate-50/60 border border-slate-200 rounded"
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
                  stroke={isZero ? '#94A3B8' : '#E2E8F0'}
                  strokeWidth={isZero ? 1.2 : 1}
                  strokeDasharray={isZero ? undefined : '3,3'}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 text-[10px] font-mono"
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
                    opacity={0.55}
                  />
                )}
                {actualPath && (
                  <path
                    d={actualPath}
                    fill="none"
                    stroke={w.color}
                    strokeWidth={2}
                  />
                )}
              </g>
            );
          })}

          <text
            x={padL}
            y={height - 6}
            className="fill-slate-400 text-[10px] font-mono"
          >
            Solid: Filtered Encoder RPM · Dashed: Target RPM
          </text>
        </svg>
      </div>

      {/* Live PID State Table */}
      <div className="mt-4 overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
          <thead>
            <tr className="border-b border-slate-200 text-slate-500">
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
              <tr key={m.id} className="border-b border-slate-100 text-slate-800">
                <td className="py-2 pr-4 font-semibold text-slate-900">m{m.id}</td>
                <td className="py-2 px-3">{m.targetRPM.toFixed(1)}</td>
                <td className="py-2 px-3">{m.currentRPM.toFixed(1)}</td>
                <td className="py-2 px-3">{m.error.toFixed(2)}</td>
                <td className="py-2 px-3">{m.integral.toFixed(2)}</td>
                <td className="py-2 px-3">
                  {m.pwmDuty} / 255 ({m.pwmCommand >= 0 ? '+' : '-'})
                </td>
                <td className="py-2 pl-3 text-right">{m.dist().toFixed(4)} m</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
