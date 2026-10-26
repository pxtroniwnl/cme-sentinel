import { useEffect, useRef } from "react";

export default function Starfield() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let stars: { x: number; y: number; r: number; a: number; p: number }[] = [];
    let w = 0;
    let h = 0;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      stars = Array.from({ length: Math.round((w * h) / 2600) }, () => ({
        x: Math.random() * w,
        y: Math.random() * h,
        r: Math.random() < 0.06 ? 1.3 : 0.3 + Math.random() * 0.6,
        a: 0.25 + Math.random() * 0.65,
        p: Math.random() * Math.PI * 2,
      }));
    };

    const draw = (ms: number) => {
      ctx.clearRect(0, 0, w, h);
      const dx = still ? 0 : (ms * 0.004) % w;
      for (const s of stars) {
        const x = (s.x - dx + w) % w;
        const tw = still ? 1 : 0.75 + 0.25 * Math.sin(ms * 0.0008 + s.p);
        ctx.globalAlpha = s.a * tw;
        ctx.fillStyle = "#fff";
        ctx.fillRect(x, s.y, s.r * 2, s.r * 2);
      }
      if (!still) raf = requestAnimationFrame(draw);
    };

    resize();
    draw(0);
    if (!still) raf = requestAnimationFrame(draw);
    addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("resize", resize);
    };
  }, []);

  return <canvas ref={ref} className="starfield" aria-hidden="true" />;
}
