import { useEffect, useRef } from 'react';

type Props = {
  onTap?: () => void;
};

export function MoonHologram({ onTap }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let frame = 0;
    let animation = 0;
    let width = 0;
    let height = 0;
    let points: { x: number; y: number; r: number; phase: number }[] = [];

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = rect.width;
      height = rect.height;
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      points = [];
      const scale = Math.min(width / 340, height / 430);
      const cx = width / 2;
      const cy = height * 0.43;

      for (let y = -150; y <= 190; y += 7) {
        for (let x = -115; x <= 115; x += 7) {
          const head = (x / 66) ** 2 + ((y + 62) / 91) ** 2 < 1;
          const neck = Math.abs(x) < 25 && y > 20 && y < 92;
          const shoulders =
            y > 75 &&
            y < 190 &&
            Math.abs(x) < 115 &&
            (x / 115) ** 2 + ((y - 78) / 112) ** 2 < 1;

          if (head || neck || shoulders) {
            points.push({
              x: cx + x * scale,
              y: cy + y * scale,
              r: 0.7 + Math.random() * 1.5,
              phase: Math.random() * Math.PI * 2,
            });
          }
        }
      }
    };

    const draw = () => {
      if (!ctx) return;
      frame += 0.012;
      ctx.clearRect(0, 0, width, height);

      const glow = ctx.createRadialGradient(
        width / 2, height * 0.43, 10,
        width / 2, height * 0.43, width * 0.48
      );
      glow.addColorStop(0, 'rgba(0,130,255,0.13)');
      glow.addColorStop(1, 'rgba(0,20,70,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      for (const p of points) {
        const pulse = 0.45 + (Math.sin(frame * 2 + p.phase) + 1) * 0.27;
        const drift = Math.sin(frame + p.phase) * 1.2;
        ctx.beginPath();
        ctx.arc(p.x + drift, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(70,180,255,${pulse})`;
        ctx.shadowBlur = 9;
        ctx.shadowColor = '#168cff';
        ctx.fill();
      }

      ctx.shadowBlur = 0;
      animation = requestAnimationFrame(draw);
    };

    resize();
    draw();
    window.addEventListener('resize', resize);

    return () => {
      cancelAnimationFrame(animation);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <button
      className="hologram-button"
      type="button"
      onClick={onTap}
      aria-label="Open MOON menu"
    >
      <canvas ref={canvasRef} className="hologram-canvas" />
      <span className="hologram-hint">TAP TO CONNECT</span>
    </button>
  );
}
