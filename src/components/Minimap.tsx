import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { MinimapRacerPoint } from '../types/racing';

export interface MinimapHandle {
  drawRacers: (points: MinimapRacerPoint[]) => void;
}

interface MinimapProps {
  trackOutline: {
    points: Array<{ x: number; z: number }>;
    bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
    finishLine: { x: number; z: number; heading: number };
  } | null;
  trackLengthKm?: number;
}

export const Minimap = forwardRef<MinimapHandle, MinimapProps>(({ trackOutline, trackLengthKm = 2.1 }, ref) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const mapTransform = (x: number, z: number, width: number, height: number) => {
    if (!trackOutline) return { px: 0, py: 0 };
    const { minX, maxX, minZ, maxZ } = trackOutline.bounds;
    const pad = 16;
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const scale = Math.min((width - pad * 2) / spanX, (height - pad * 2) / spanZ);
    const offsetX = (width - spanX * scale) * 0.5;
    const offsetY = (height - spanZ * scale) * 0.5;
    return {
      px: offsetX + (x - minX) * scale,
      py: offsetY + (z - minZ) * scale,
    };
  };

  const renderFrame = (racers: MinimapRacerPoint[]) => {
    const canvas = canvasRef.current;
    if (!canvas || !trackOutline) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    // Draw closed circuit track outline
    const pts = trackOutline.points;
    if (pts.length > 2) {
      ctx.save();
      ctx.beginPath();
      pts.forEach((pt, idx) => {
        const { px, py } = mapTransform(pt.x, pt.z, w, h);
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.closePath();

      // Outer glow edge
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.95)';
      ctx.lineWidth = 10;
      ctx.stroke();

      // Crisp asphalt radar path
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.55)';
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(226, 232, 240, 0.85)';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Checkered finish line marker
    const sf = mapTransform(trackOutline.finishLine.x, trackOutline.finishLine.z, w, h);
    ctx.save();
    ctx.translate(sf.px, sf.py);
    ctx.rotate(-trackOutline.finishLine.heading);
    for (let r = 0; r < 2; r++) {
      for (let c = 0; c < 4; c++) {
        ctx.fillStyle = (r + c) % 2 === 0 ? '#ffffff' : '#0f172a';
        ctx.fillRect(-6 + c * 3, -3 + r * 3, 3, 3);
      }
    }
    ctx.restore();

    // Draw AI competitors first, then glowing blue Player arrow on top
    const ordered = [...racers].sort((a, b) => (a.isPlayer ? 1 : b.isPlayer ? -1 : 0));
    for (const r of ordered) {
      const { px, py } = mapTransform(r.x, r.z, w, h);
      if (r.isPlayer) {
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(-r.heading + Math.PI);
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 10;
        ctx.fillStyle = '#38bdf8';
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(0, -7);
        ctx.lineTo(5.2, 5.5);
        ctx.lineTo(0, 2.5);
        ctx.lineTo(-5.2, 5.5);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = r.colorHex;
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = r.colorHex === '#18181b' ? '#cbd5e1' : '#ffffff';
        ctx.stroke();
        ctx.restore();
      }
    }
  };

  useImperativeHandle(ref, () => ({
    drawRacers: (points) => renderFrame(points),
  }));

  useEffect(() => {
    renderFrame([]);
  }, [trackOutline]);

  return (
    <div className="bg-slate-950/80 border border-white/15 rounded-xl p-2 shadow-lg">
      <div className="flex items-center justify-between px-1 pb-1 text-[11px] font-medium tracking-wide text-slate-300">
        <span>Circuit Radar</span>
        <span className="text-sky-400 font-mono-hud">{trackLengthKm.toFixed(1)} KM</span>
      </div>
      <canvas
        ref={canvasRef}
        width={176}
        height={138}
        className="block rounded-lg bg-slate-900/70"
      />
    </div>
  );
});

Minimap.displayName = 'Minimap';
