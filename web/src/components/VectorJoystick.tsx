import React, { useEffect, useRef, useState } from 'react';
import { gConfig } from '../sim/config';
import { dispatchStopAll, dispatchTwist } from '../sim/runtime';

interface VectorJoystickProps {
  onVectorChange?: (active: boolean) => void;
  onTelemetry?: (data: { magPct: number; headingDeg: number; cmdVx: number; cmdVy: number }) => void;
  hideFooterTelemetry?: boolean;
}

export const VectorJoystick: React.FC<VectorJoystickProps> = ({
  onVectorChange,
  onTelemetry,
  hideFooterTelemetry = false,
}) => {
  const padRef = useRef<HTMLDivElement | null>(null);
  const pointerIdRef = useRef<number | null>(null);
  const lastEmitRef = useRef<number>(0);

  const [stickPos, setStickPos] = useState<{ x: number; y: number }>({
    x: 0,
    y: 0,
  });
  const [travelRadiusPx, setTravelRadiusPx] = useState<number>(62);
  const [engaged, setEngaged] = useState(false);

  const maxSpeedMs = Math.max(
    0.08,
    (gConfig.keyRpm * gConfig.wheelCircum) / 60
  );

  useEffect(() => {
    const measure = () => {
      const el = padRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const r = Math.max(42, Math.min(rect.width, rect.height) / 2 - 26);
      setTravelRadiusPx(r);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const triggerHaptic = (ms: number) => {
    try {
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate(ms);
      }
    } catch {
      // ignore unsupported browsers
    }
  };

  const emitTelemetry = (nx: number, ny: number) => {
    const magPct = Math.min(100, Math.round(Math.hypot(nx, ny) * 100));
    const headingDeg =
      magPct < 8
        ? 0
        : Math.round(((Math.atan2(nx, -ny) * 180) / Math.PI + 360) % 360);
    const cmdVx = magPct < 8 ? 0 : -ny * maxSpeedMs;
    const cmdVy = magPct < 8 ? 0 : -nx * maxSpeedMs;
    onTelemetry?.({ magPct, headingDeg, cmdVx, cmdVy });
  };

  const updateFromClientPoint = (
    clientX: number,
    clientY: number,
    forceEmit = false
  ) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const radius = Math.max(42, Math.min(rect.width, rect.height) / 2 - 26);
    setTravelRadiusPx(radius);
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;

    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > radius) {
      dx = (dx / dist) * radius;
      dy = (dy / dist) * radius;
    }

    const nx = dx / radius;
    const ny = dy / radius;
    const mag = Math.hypot(nx, ny);

    setStickPos({ x: nx, y: ny });
    emitTelemetry(nx, ny);

    const now = performance.now();
    if (!forceEmit && now - lastEmitRef.current < 50) {
      return;
    }
    lastEmitRef.current = now;

    if (mag < 0.08) {
      dispatchTwist(0, 0, 0);
      return;
    }

    // REP-103: linear.x = forward(+), linear.y = left(+)
    const lx = -ny * maxSpeedMs;
    const ly = -nx * maxSpeedMs;
    dispatchTwist(lx, ly, 0);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (pointerIdRef.current !== null) return;
    pointerIdRef.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    setEngaged(true);
    onVectorChange?.(true);
    triggerHaptic(12);
    updateFromClientPoint(e.clientX, e.clientY, true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    e.preventDefault();
    updateFromClientPoint(e.clientX, e.clientY, false);
  };

  const releaseStick = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerIdRef.current !== e.pointerId) return;
    pointerIdRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setEngaged(false);
    setStickPos({ x: 0, y: 0 });
    emitTelemetry(0, 0);
    onVectorChange?.(false);
    triggerHaptic(8);
    dispatchStopAll();
  };

  const magPct = Math.min(100, Math.round(Math.hypot(stickPos.x, stickPos.y) * 100));
  const headingDeg =
    magPct < 8
      ? 0
      : Math.round(
          ((Math.atan2(stickPos.x, -stickPos.y) * 180) / Math.PI + 360) % 360
        );
  const cmdVx = magPct < 8 ? 0 : -stickPos.y * maxSpeedMs;
  const cmdVy = magPct < 8 ? 0 : -stickPos.x * maxSpeedMs;

  return (
    <div className="flex flex-col items-center gap-2.5">
      <div
        ref={padRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releaseStick}
        onPointerCancel={releaseStick}
        role="application"
        aria-label="Holonomic 360 degree vector joystick"
        className={`relative w-40 h-40 sm:w-56 sm:h-56 rounded-full touch-none select-none cursor-grab active:cursor-grabbing flex items-center justify-center border transition-colors ${
          engaged
            ? 'border-cyan-400/70 bg-[#060E1B] shadow-[0_0_24px_rgba(6,182,212,0.22)]'
            : 'border-slate-700/80 bg-[#070C16] hover:border-cyan-500/40'
        }`}
      >
        {/* Radar vector field & concentric range rings */}
        <svg
          viewBox="0 0 220 220"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <radialGradient id="joyField" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="rgba(6,182,212,0.16)" />
              <stop offset="65%" stopColor="rgba(6,182,212,0.04)" />
              <stop offset="100%" stopColor="rgba(6,182,212,0)" />
            </radialGradient>
          </defs>
          <circle cx="110" cy="110" r="102" fill="url(#joyField)" />
          <circle
            cx="110"
            cy="110"
            r="92"
            fill="none"
            stroke="rgba(34,211,238,0.2)"
            strokeWidth="1"
            strokeDasharray="4 4"
          />
          <circle
            cx="110"
            cy="110"
            r="56"
            fill="none"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="1"
          />
          <circle
            cx="110"
            cy="110"
            r="20"
            fill="none"
            stroke="rgba(34,211,238,0.25)"
            strokeWidth="1"
          />
          <line
            x1="110"
            y1="14"
            x2="110"
            y2="206"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="1"
          />
          <line
            x1="14"
            y1="110"
            x2="206"
            y2="110"
            stroke="rgba(148,163,184,0.18)"
            strokeWidth="1"
          />

          {magPct >= 8 && (
            <line
              x1="110"
              y1="110"
              x2={110 + stickPos.x * 78}
              y2={110 + stickPos.y * 78}
              stroke="#22D3EE"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
          )}

          <text
            x="110"
            y="13"
            textAnchor="middle"
            className="fill-cyan-400/80 text-[9px] font-mono"
          >
            FWD
          </text>
          <text
            x="110"
            y="214"
            textAnchor="middle"
            className="fill-slate-500 text-[9px] font-mono"
          >
            REV
          </text>
          <text
            x="10"
            y="113"
            textAnchor="start"
            className="fill-slate-500 text-[9px] font-mono"
          >
            L
          </text>
          <text
            x="210"
            y="113"
            textAnchor="end"
            className="fill-slate-500 text-[9px] font-mono"
          >
            R
          </text>
        </svg>

        {/* Thumb control puck */}
        <div
          style={{
            transform: `translate(${stickPos.x * travelRadiusPx}px, ${stickPos.y * travelRadiusPx}px)`,
          }}
          className={`relative z-10 w-12 h-12 sm:w-14 sm:h-14 rounded-full border flex items-center justify-center pointer-events-none ${
            engaged
              ? 'transition-none bg-cyan-500/25 border-cyan-300 shadow-[0_0_20px_rgba(34,211,238,0.5)]'
              : 'transition-transform duration-150 ease-out bg-slate-900/95 border-cyan-500/50 shadow-[0_0_12px_rgba(6,182,212,0.2)]'
          }`}
        >
          <div className="w-4 h-4 sm:w-5 sm:h-5 rounded-full border border-cyan-300/80 bg-cyan-400/30 flex items-center justify-center">
            <div className="w-1.5 h-1.5 rounded-full bg-cyan-200" />
          </div>
        </div>
      </div>

      {!hideFooterTelemetry && (
        <div className="w-full grid grid-cols-3 gap-2 text-center font-mono tabular-nums text-[11px] bg-[#070B14] border border-slate-800 rounded-lg px-2.5 py-2">
          <div>
            <span className="block text-[10px] text-slate-400">THRUST</span>
            <span className="text-cyan-300 font-semibold">{magPct}%</span>
          </div>
          <div>
            <span className="block text-[10px] text-slate-400">VECTOR</span>
            <span className="text-slate-100 font-semibold">{headingDeg}°</span>
          </div>
          <div>
            <span className="block text-[10px] text-slate-400">Vx / Vy</span>
            <span className="text-slate-100 font-semibold">
              {cmdVx.toFixed(2)}/{cmdVy.toFixed(2)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
