import { useEffect, useRef } from "react";

const BASE_KMS = 400;

function windFactor(speedKms: number | null | undefined): number {
  const v = speedKms && speedKms > 0 ? speedKms : BASE_KMS;
  return Math.min(Math.max(v / BASE_KMS, 0.6), 2.5);
}

type Props = { speed: number | null | undefined; cmeIncoming: boolean; target: () => DOMRect | null };

type P = { x: number; y: number; vy: number; life: number };

export default function SolarWind({ speed, cmeIncoming, target }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const live = useRef({ speed, cmeIncoming, target });

  useEffect(() => {
    live.current = { speed, cmeIncoming, target };
  });

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0;
    let h = 0;
    let raf = 0;
    let last = 0;
    let wave = 0;
    const parts: P[] = [];

    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const earth = () => {
      const r = live.current.target();
      const c = canvas.getBoundingClientRect();
      if (!r) return { x: w * 0.8, y: h / 2, r: h * 0.3 };
      return { x: r.left - c.left + r.width / 2, y: r.top - c.top + r.height / 2, r: r.width / 2 };
    };

    const spawn = (): P => ({ x: -20 - Math.random() * w * 0.3, y: h * (0.15 + Math.random() * 0.7), vy: 0, life: 1 });

    const sun = (e: { y: number }) => {
      const g = ctx.createRadialGradient(-h * 0.05, e.y, 0, -h * 0.05, e.y, h * 0.55);
      g.addColorStop(0, "rgba(255, 210, 120, 0.35)");
      g.addColorStop(0.35, "rgba(255, 160, 60, 0.10)");
      g.addColorStop(1, "rgba(255, 140, 40, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w * 0.6, h);
    };

    const draw = (ms: number) => {
      const dt = last ? Math.min(ms - last, 50) / 1000 : 0;
      last = ms;
      ctx.clearRect(0, 0, w, h);
      const e = earth();
      sun(e);
      const k = windFactor(live.current.speed);
      const vx = 160 * k;
      while (parts.length < Math.round((w * h) / 9000)) parts.push(spawn());
      ctx.lineCap = "round";
      for (const p of parts) {
        const dx = e.x - p.x;
        const dy = p.y - e.y;
        const shield = e.r * 1.35;
        const d = Math.hypot(dx, dy);
        if (dx > 0 && d < shield * 1.8) p.vy += ((dy >= 0 ? 1 : -1) * (shield * 1.8 - d) * 6) * dt;
        p.vy *= 0.96;
        p.x += vx * dt;
        p.y += p.vy * dt;
        const fade = Math.min(1, (p.x + 20) / 120) * Math.max(0, Math.min(1, (w - p.x) / 160));
        ctx.strokeStyle = `rgba(255, 214, 150, ${0.35 * fade})`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - 10 * k, p.y - p.vy * 0.04);
        ctx.stroke();
        if (p.x > w + 20 || d < e.r * 0.98) Object.assign(p, spawn());
      }
      if (live.current.cmeIncoming) {
        wave = (wave + dt / 6) % 1;
        const x = wave * (e.x - e.r * 1.2);
        const a = Math.sin(Math.PI * wave);
        ctx.strokeStyle = `rgba(255, 203, 71, ${0.28 * a})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(-h * 0.05, e.y, Math.max(x, 1), h * (0.18 + 0.5 * wave), 0, -Math.PI / 2, Math.PI / 2);
        ctx.stroke();
      }
      if (!still && !document.hidden) raf = requestAnimationFrame(draw);
    };

    const wake = () => {
      cancelAnimationFrame(raf);
      last = 0;
      if (!still && !document.hidden) raf = requestAnimationFrame(draw);
    };

    resize();
    draw(0);
    wake();
    addEventListener("resize", resize);
    document.addEventListener("visibilitychange", wake);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", wake);
    };
  }, []);

  return <canvas ref={ref} className="solar-wind" aria-hidden="true" />;
}
