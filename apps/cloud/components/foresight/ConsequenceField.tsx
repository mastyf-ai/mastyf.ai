'use client';

import { useEffect, useRef } from 'react';

type Kind = 'allow' | 'review' | 'block';
type P = { x: number; y: number; vx: number; vy: number; kind: Kind; out: boolean; life: number; size: number; hold: number };

const COLORS: Record<Kind, [number, number, number]> = { allow: [127, 210, 142], review: [238, 145, 80], block: [239, 107, 91] };
const NEUTRAL: [number, number, number] = [237, 237, 234];
const GOLD = '180, 154, 94';

/**
 * Hero animation: a stream of proposed agent actions flows into the Foresight lens, and each comes out as
 * an allow (flows on), a hold (slows and waits) or a block (stopped at the barrier). Decorative only.
 * Pauses off screen and in background tabs; draws a single still frame for reduced motion.
 */
export function ConsequenceField() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = ref.current;
    const ctx = cv?.getContext('2d');
    if (!cv || !ctx) return;
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let w = 0, h = 0, dpr = 1, cx = 0, cy = 0, R = 0, raf = 0, running = false, inView = false, t = 0, last = 0;
    const ps: P[] = [];

    const resize = () => {
      const r = cv.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width; h = r.height;
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const narrow = w < 760;
      cx = narrow ? w * 0.62 : w * 0.7; cy = narrow ? h * 0.3 : h * 0.46; R = Math.min(w, h) * (narrow ? 0.16 : 0.13);
      ctx.fillStyle = '#0a0a0b'; ctx.fillRect(0, 0, w, h);
    };

    const spawn = () => {
      const roll = Math.random();
      const kind: Kind = roll < 0.8 ? 'allow' : roll < 0.91 ? 'review' : 'block';
      ps.push({ x: -10, y: cy + (Math.random() - 0.5) * h * 0.95, vx: 1.6 + Math.random() * 1.6, vy: 0, kind, out: false, life: 1, size: 1 + Math.random() * 1.4, hold: 0 });
    };

    const lens = () => {
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.strokeStyle = `rgba(${GOLD}, ${0.5 - i * 0.1})`;
        ctx.lineWidth = i === 0 ? 1.4 : 1;
        ctx.setLineDash(i === 0 ? [] : [2 + i * 3, 8 + i * 4]);
        ctx.lineDashOffset = (i % 2 ? 1 : -1) * t * (8 + i * 4);
        ctx.arc(cx, cy, R * (1 + i * 0.32), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.2);
      g.addColorStop(0, `rgba(${GOLD}, ${0.16 + 0.05 * Math.sin(t * 2)})`);
      g.addColorStop(1, `rgba(${GOLD}, 0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, R * 1.2, 0, Math.PI * 2); ctx.fill();
      // block barrier
      const bx = cx + R * 2.3;
      const bg = ctx.createLinearGradient(bx, cy - R * 2, bx, cy + R * 2);
      bg.addColorStop(0, 'rgba(239,107,91,0)'); bg.addColorStop(0.5, 'rgba(239,107,91,0.35)'); bg.addColorStop(1, 'rgba(239,107,91,0)');
      ctx.strokeStyle = bg; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(bx, cy - R * 2); ctx.lineTo(bx, cy + R * 2); ctx.stroke();
    };

    const step = (dt: number) => {
      ctx.fillStyle = 'rgba(10,10,11,0.2)';
      ctx.fillRect(0, 0, w, h);
      lens();
      if (ps.length < 170 && Math.random() < 0.55 * dt) spawn();
      const bx = cx + R * 2.3;
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        if (!p.out) {
          const pull = Math.min(1, Math.max(0, (p.x - (cx - w * 0.55)) / (w * 0.55)));
          p.vy += ((cy - p.y) * 0.004 * pull * pull - p.vy * 0.06) * dt;
          if (p.x > cx - R * 0.3) {
            p.out = true;
            p.vy = (Math.random() - 0.5) * (p.kind === 'allow' ? 2.6 : 1.2);
            if (p.kind === 'review') p.vx *= 0.55;
          }
        } else if (p.kind === 'review') {
          p.vx *= 1 - 0.035 * dt; p.vy += Math.sin(t * 3 + i) * 0.03 * dt; p.hold += dt;
          if (p.hold > 120) p.life -= 0.012 * dt;
        } else if (p.kind === 'block' && p.x > bx - 2) {
          p.x = bx - 2; p.vx = -Math.abs(p.vx) * 0.25; p.vy *= 2.5; p.life -= 0.06 * dt;
        } else if (p.kind === 'block' && p.vx < 0) {
          p.life -= 0.04 * dt;
        }
        p.x += p.vx * dt; p.y += p.vy * dt;
        if (p.life <= 0 || p.x > w + 20 || p.y < -20 || p.y > h + 20) { ps.splice(i, 1); continue; }
        const [r, g, b] = p.out ? COLORS[p.kind] : NEUTRAL;
        const a = (p.out ? 0.95 : 0.5) * p.life;
        ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.out ? p.size * 1.25 : p.size, 0, Math.PI * 2); ctx.fill();
        if (p.out && p.kind !== 'allow') {
          ctx.fillStyle = `rgba(${r},${g},${b},${a * 0.18})`;
          ctx.beginPath(); ctx.arc(p.x, p.y, p.size * 5, 0, Math.PI * 2); ctx.fill();
        }
      }
    };

    const frame = (now: number) => {
      const dt = Math.min(3, last ? (now - last) / 16.67 : 1);
      last = now; t += dt / 60;
      step(dt);
      if (running) raf = requestAnimationFrame(frame);
    };
    const start = () => { if (!running && !still && inView && !document.hidden) { running = true; last = 0; raf = requestAnimationFrame(frame); } };
    const stop = () => { running = false; cancelAnimationFrame(raf); };

    resize();
    if (still) {
      for (let i = 0; i < 400; i++) { if (i % 2 === 0) spawn(); step(1); t += 1 / 60; }
    }
    const io = new IntersectionObserver(([e]) => { inView = e.isIntersecting; if (inView) start(); else stop(); });
    io.observe(cv);
    const vis = () => (document.hidden ? stop() : start());
    document.addEventListener('visibilitychange', vis);
    const ro = new ResizeObserver(resize);
    ro.observe(cv);
    return () => { stop(); io.disconnect(); ro.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, []);

  return <canvas ref={ref} className="fsn-field" aria-hidden="true" />;
}
