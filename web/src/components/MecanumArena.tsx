import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, RotateCcw, ZoomIn, ZoomOut } from 'lucide-react';
import { gConfig } from '../sim/config';
import {
  dispatchDisplacementMove,
  dispatchResetPose,
  getActiveMotors,
  getActivePose,
  getActivePoseTrail,
  getActiveTaskView,
} from '../sim/runtime';

interface MecanumArenaProps {
  onPoseReset?: () => void;
}

export const MecanumArena: React.FC<MecanumArenaProps> = ({ onPoseReset }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [pxPerMeter, setPxPerMeter] = useState<number>(130);
  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number } | null>(null);
  const wheelPhaseRef = useRef<[number, number, number, number]>([0, 0, 0, 0]);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      const activeMotors = getActiveMotors();
      const activePose = getActivePose();
      const activeTrail = getActivePoseTrail();
      const activeTask = getActiveTaskView();

      for (let i = 0; i < 4; i++) {
        const rpm = activeMotors[i].currentRPM;
        wheelPhaseRef.current[i] =
          (wheelPhaseRef.current[i] + (rpm / 60) * dt * 2 * Math.PI) % (Math.PI * 2);
      }

      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        const w = Math.max(260, Math.floor(rect.width));
        const h = Math.max(150, Math.floor(rect.height));
        if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
          canvas.width = Math.floor(w * dpr);
          canvas.height = Math.floor(h * dpr);
          canvas.style.width = `${w}px`;
          canvas.style.height = `${h}px`;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);

          // Deep Space Obsidian Arena Backdrop
          ctx.fillStyle = '#060A11';
          ctx.fillRect(0, 0, w, h);

          // Subtle radar vignette centered on rover
          const grad = ctx.createRadialGradient(
            w / 2,
            h / 2,
            16,
            w / 2,
            h / 2,
            Math.max(w, h) * 0.6
          );
          grad.addColorStop(0, 'rgba(6, 182, 212, 0.08)');
          grad.addColorStop(1, 'rgba(6, 10, 17, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, w, h);

          const camX = activePose.x;
          const camY = activePose.y;
          const toScreenX = (wx: number) => w / 2 + (wx - camX) * pxPerMeter;
          const toScreenY = (wy: number) => h / 2 - (wy - camY) * pxPerMeter;

          // Minor grid (0.25m) & major grid (1.0m)
          const halfW = w / 2 / pxPerMeter;
          const halfH = h / 2 / pxPerMeter;
          const minX = Math.floor((camX - halfW) * 4) / 4;
          const maxX = Math.ceil((camX + halfW) * 4) / 4;
          const minY = Math.floor((camY - halfH) * 4) / 4;
          const maxY = Math.ceil((camY + halfH) * 4) / 4;

          for (let gx = minX; gx <= maxX + 0.001; gx += 0.25) {
            const x = Math.round(gx * 100) / 100;
            const sx = toScreenX(x);
            const isMajor = Math.abs(x - Math.round(x)) < 0.001;
            ctx.beginPath();
            ctx.moveTo(sx, 0);
            ctx.lineTo(sx, h);
            ctx.strokeStyle = isMajor ? 'rgba(56, 189, 248, 0.16)' : 'rgba(30, 41, 59, 0.45)';
            ctx.lineWidth = isMajor ? 1 : 0.6;
            ctx.stroke();

            if (isMajor && sx > 24 && sx < w - 24) {
              ctx.fillStyle = '#475569';
              ctx.font = '500 10px "JetBrains Mono", monospace';
              ctx.fillText(`${x.toFixed(0)}m`, sx + 4, h - 8);
            }
          }

          for (let gy = minY; gy <= maxY + 0.001; gy += 0.25) {
            const y = Math.round(gy * 100) / 100;
            const sy = toScreenY(y);
            const isMajor = Math.abs(y - Math.round(y)) < 0.001;
            ctx.beginPath();
            ctx.moveTo(0, sy);
            ctx.lineTo(w, sy);
            ctx.strokeStyle = isMajor ? 'rgba(56, 189, 248, 0.16)' : 'rgba(30, 41, 59, 0.45)';
            ctx.lineWidth = isMajor ? 1 : 0.6;
            ctx.stroke();

            if (isMajor && sy > 16 && sy < h - 20) {
              ctx.fillStyle = '#475569';
              ctx.font = '500 10px "JetBrains Mono", monospace';
              ctx.fillText(`${y.toFixed(0)}m`, 8, sy - 4);
            }
          }

          // World origin reticle
          const ox = toScreenX(0);
          const oy = toScreenY(0);
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.55)';
          ctx.lineWidth = 1.25;
          ctx.beginPath();
          ctx.arc(ox, oy, 5, 0, Math.PI * 2);
          ctx.moveTo(ox - 10, oy);
          ctx.lineTo(ox + 10, oy);
          ctx.moveTo(ox, oy - 10);
          ctx.lineTo(ox, oy + 10);
          ctx.stroke();

          // Odometry path trail with subtle cyan phosphor glow
          if (activeTrail.length > 1) {
            ctx.save();
            ctx.shadowColor = 'rgba(34, 211, 238, 0.55)';
            ctx.shadowBlur = 8;
            ctx.beginPath();
            activeTrail.forEach((pt, idx) => {
              const sx = toScreenX(pt.x);
              const sy = toScreenY(pt.y);
              if (idx === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            });
            ctx.strokeStyle = '#22D3EE';
            ctx.lineWidth = 2;
            ctx.stroke();
            ctx.restore();
          }

          // Active displacement task target vector
          if (activeTask.taskActive && (activeTask.tX !== 0 || activeTask.tY !== 0)) {
            const remBodyX = activeTask.tX - activeTask.curX;
            const remBodyY = activeTask.tY - activeTask.curY;
            const cosT = Math.cos(activePose.theta);
            const sinT = Math.sin(activePose.theta);
            const targetWorldX = activePose.x + remBodyX * cosT - remBodyY * sinT;
            const targetWorldY = activePose.y + remBodyX * sinT + remBodyY * cosT;

            const tx = toScreenX(targetWorldX);
            const ty = toScreenY(targetWorldY);
            const rx = toScreenX(activePose.x);
            const ry = toScreenY(activePose.y);

            ctx.save();
            ctx.setLineDash([5, 4]);
            ctx.strokeStyle = '#F59E0B';
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(rx, ry);
            ctx.lineTo(tx, ty);
            ctx.stroke();
            ctx.restore();

            ctx.strokeStyle = '#FBBF24';
            ctx.lineWidth = 1.75;
            ctx.beginPath();
            ctx.arc(tx, ty, 9, 0, Math.PI * 2);
            ctx.moveTo(tx - 13, ty);
            ctx.lineTo(tx + 13, ty);
            ctx.moveTo(tx, ty - 13);
            ctx.lineTo(tx, ty + 13);
            ctx.stroke();
          }

          // Draw ESP32-S3 Mecanum Rover at activePose
          const rx = toScreenX(activePose.x);
          const ry = toScreenY(activePose.y);

          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(-activePose.theta);

          const halfLen = Math.max(24, gConfig.robotRadius * 0.65 * pxPerMeter);
          const halfWid = Math.max(19, gConfig.robotRadius * 0.52 * pxPerMeter);
          const wheelW = Math.max(9, gConfig.wheelDiameter * 0.28 * pxPerMeter);
          const wheelH = Math.max(17, gConfig.wheelDiameter * 0.62 * pxPerMeter);

          // Chassis radar ring around rover
          ctx.strokeStyle = 'rgba(34, 211, 238, 0.16)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(halfLen, halfWid) + 14, 0, Math.PI * 2);
          ctx.stroke();

          // Chassis obsidian armor plate
          ctx.fillStyle = '#0F172A';
          ctx.strokeStyle = '#38BDF8';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.roundRect(-halfWid, -halfLen, halfWid * 2, halfLen * 2, 6);
          ctx.fill();
          ctx.stroke();

          // ESP32-S3 PCB silhouette in center
          ctx.fillStyle = '#1E293B';
          ctx.strokeStyle = '#475569';
          ctx.lineWidth = 1;
          ctx.fillRect(-halfWid * 0.52, -halfLen * 0.48, halfWid * 1.04, halfLen * 0.96);
          ctx.strokeRect(-halfWid * 0.52, -halfLen * 0.48, halfWid * 1.04, halfLen * 0.96);

          // Forward (+linear.x) glowing chevron
          ctx.fillStyle = '#22D3EE';
          ctx.beginPath();
          ctx.moveTo(0, -halfLen + 5);
          ctx.lineTo(-7, -halfLen + 16);
          ctx.lineTo(7, -halfLen + 16);
          ctx.closePath();
          ctx.fill();

          // 4 Mecanum wheels
          const rSign = gConfig.topView === 'x_top' ? 1 : -1;
          const wheelLayout: Array<{
            idx: number;
            cx: number;
            cy: number;
            rollerSlope: number;
            label: string;
          }> = [
            { idx: 0, cx: -halfWid - wheelW * 0.65, cy: -halfLen * 0.62, rollerSlope: rSign, label: 'FL' },
            { idx: 1, cx: halfWid + wheelW * 0.65, cy: -halfLen * 0.62, rollerSlope: -rSign, label: 'FR' },
            { idx: 2, cx: -halfWid - wheelW * 0.65, cy: halfLen * 0.62, rollerSlope: -rSign, label: 'RL' },
            { idx: 3, cx: halfWid + wheelW * 0.65, cy: halfLen * 0.62, rollerSlope: rSign, label: 'RR' },
          ];

          for (const wl of wheelLayout) {
            const m = activeMotors[wl.idx];
            const rpmRatio = Math.min(1, Math.abs(m.currentRPM) / Math.max(1, gConfig.maxRpm));
            ctx.save();
            ctx.translate(wl.cx, wl.cy);

            ctx.fillStyle =
              Math.abs(m.currentRPM) < 0.5
                ? '#1E293B'
                : m.currentRPM > 0
                  ? '#0891B2'
                  : '#D97706';
            ctx.strokeStyle = Math.abs(m.currentRPM) < 0.5 ? '#475569' : '#E2E8F0';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.roundRect(-wheelW / 2, -wheelH / 2, wheelW, wheelH, 3);
            ctx.fill();
            ctx.stroke();

            ctx.save();
            ctx.beginPath();
            ctx.roundRect(-wheelW / 2 + 1, -wheelH / 2 + 1, wheelW - 2, wheelH - 2, 2);
            ctx.clip();

            const phaseOffset =
              ((wheelPhaseRef.current[wl.idx] / (Math.PI * 2)) * 12) % 8;
            ctx.strokeStyle = rpmRatio > 0.05 ? '#E0F2FE' : '#94A3B8';
            ctx.lineWidth = 1.25;
            for (let y = -wheelH - 8; y <= wheelH + 8; y += 6) {
              const yy = y - phaseOffset;
              ctx.beginPath();
              ctx.moveTo(-wheelW / 2, yy - wl.rollerSlope * 4);
              ctx.lineTo(wheelW / 2, yy + wl.rollerSlope * 4);
              ctx.stroke();
            }
            ctx.restore();

            ctx.restore();
          }

          // Instantaneous body velocity vector
          const speed = Math.hypot(activePose.vx, activePose.vy);
          if (speed > 0.02) {
            const vecScale = 65;
            const endX = activePose.vx * vecScale;
            const endY = -activePose.vy * vecScale;
            ctx.strokeStyle = '#22D3EE';
            ctx.lineWidth = 2.4;
            ctx.beginPath();
            ctx.moveTo(0, 0);
            ctx.lineTo(endX, endY);
            ctx.stroke();

            ctx.fillStyle = '#22D3EE';
            ctx.beginPath();
            ctx.arc(endX, endY, 3.8, 0, Math.PI * 2);
            ctx.fill();
          }

          ctx.restore();
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [pxPerMeter]);

  const screenToWorld = (clientX: number, clientY: number): { wx: number; wy: number } | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const activePose = getActivePose();
    const rect = canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    const wx = activePose.x + (sx - rect.width / 2) / pxPerMeter;
    const wy = activePose.y - (sy - rect.height / 2) / pxPerMeter;
    return { wx, wy };
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    if (!world) return;
    const activePose = getActivePose();
    const dwx = world.wx - activePose.x;
    const dwy = world.wy - activePose.y;
    const cosT = Math.cos(activePose.theta);
    const sinT = Math.sin(activePose.theta);
    const bodyDx = dwx * cosT + dwy * sinT;
    const bodyDy = -dwx * sinT + dwy * cosT;
    dispatchDisplacementMove(bodyDx, bodyDy, gConfig.keyRpm);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const world = screenToWorld(e.clientX, e.clientY);
    if (world) {
      setCursorCoords({ x: world.wx, y: world.wy });
    }
  };

  const activePose = getActivePose();

  return (
    <div className="flex flex-col h-full hud-panel hud-reticle rounded-2xl overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 sm:px-3.5 sm:py-2.5 border-b border-slate-800/90 bg-[#0A101D]">
        <div className="min-w-0">
          <h2 className="font-display text-xs sm:text-sm font-bold tracking-wide text-slate-100 truncate">
            Tactical Odometry Arena
          </h2>
          <p className="hidden sm:block text-[11px] text-slate-400">
            Tap anywhere on grid to dispatch closed-loop waypoint move
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setPxPerMeter((z) => Math.max(60, z - 25))}
            className="min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-lg border border-slate-700/80 bg-[#070B14] text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors"
            title="Zoom out"
            aria-label="Zoom out"
          >
            <ZoomOut className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setPxPerMeter((z) => Math.min(260, z + 25))}
            className="min-h-[34px] min-w-[34px] sm:min-h-[38px] sm:min-w-[38px] flex items-center justify-center rounded-lg border border-slate-700/80 bg-[#070B14] text-slate-300 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors"
            title="Zoom in"
            aria-label="Zoom in"
          >
            <ZoomIn className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => {
              dispatchResetPose();
              onPoseReset?.();
            }}
            className="inline-flex items-center gap-1.5 min-h-[34px] sm:min-h-[38px] px-2.5 sm:px-3 text-xs font-medium rounded-lg border border-slate-700/80 bg-[#070B14] text-slate-200 hover:text-cyan-300 hover:border-cyan-500/40 transition-colors whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      <div ref={containerRef} className="relative flex-1 min-h-[150px] sm:min-h-[300px]">
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setCursorCoords(null)}
          className="block w-full h-full cursor-crosshair touch-none"
        />

        {/* Top-left Pose Coordinate HUD */}
        <div className="pointer-events-none absolute top-2 left-2 right-2 sm:right-auto bg-[#070C17]/85 backdrop-blur-xs border border-slate-700/80 rounded-lg px-2.5 py-1.5 sm:px-3 sm:py-2 text-[10px] sm:text-xs font-mono tabular-nums text-slate-300">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span>
              X: <strong className="text-cyan-300">{activePose.x.toFixed(3)}</strong> m
            </span>
            <span>
              Y: <strong className="text-cyan-300">{activePose.y.toFixed(3)}</strong> m
            </span>
            <span>
              Heading:{' '}
              <strong className="text-cyan-300">
                {(() => {
                  const deg = (((activePose.theta * 180) / Math.PI) % 360 + 360) % 360;
                  const normalized = deg >= 359.95 || deg < 0.05 ? 0 : deg;
                  return `${normalized.toFixed(1)}°`;
                })()}
              </strong>
            </span>
          </div>
          <div className="mt-1 text-[10px] sm:text-[11px] text-slate-400 flex flex-wrap items-center gap-x-3 gap-y-0.5">
            <span>
              {gConfig.topView === 'o_top' ? 'O-Top / X-Ground' : 'X-Top / O-Ground'}{' '}
              <span className="text-slate-500">
                (lat={gConfig.latSign > 0 ? '+1' : '-1'}, yaw={gConfig.yawSign > 0 ? '+1' : '-1'})
              </span>
            </span>
            {cursorCoords && (
              <span className="hidden sm:inline-flex items-center gap-1 text-cyan-400">
                <Crosshair className="w-3 h-3" />
                ({cursorCoords.x.toFixed(2)}m, {cursorCoords.y.toFixed(2)}m)
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
