import { useEffect, useRef } from 'react';

function seeded(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let value = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    value = (value + Math.imul(value ^ (value >>> 7), 61 | value)) ^ value;
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

export function OrbitalGlobe() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const random = seeded(62);
    const stars = Array.from({ length: 125 }, () => ({ x: random(), y: random(), r: 0.35 + random() * 0.85, a: 0.16 + random() * 0.42, phase: random() * Math.PI * 2 }));
    const dots: { lat: number; lon: number; land: boolean; size: number }[] = [];
    for (let lat = -82; lat <= 82; lat += 7.2) {
      const count = Math.max(8, Math.round(360 * Math.cos(lat * Math.PI / 180) / 7.2));
      for (let i = 0; i < count; i += 1) {
        const lon = -180 + (360 * i) / count + (lat % 14 ? 1.1 : 0);
        const n = Math.sin(lon * 0.047 + 1.3) + Math.sin(lon * 0.022 - lat * 0.07) * 0.7 + Math.cos(lon * 0.08 + lat * 0.11) * 0.3;
        const land = Math.sin(lat * 0.13 + lon * 0.052) + Math.cos(lon * 0.09 - lat * 0.06) * 0.55 + n * 0.13 > 0.67;
        if (land || random() > 0.57) dots.push({ lat, lon, land, size: land ? 0.95 + random() * 0.48 : 0.55 + random() * 0.55 });
      }
    }
    let raf = 0;
    let width = 0;
    let height = 0;
    let dpr = 1;
    let elapsed = 0;
    let previous = 0;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const draw = (stamp: number) => {
      if (previous) elapsed += Math.min(48, stamp - previous) / 1000;
      previous = stamp;
      context.clearRect(0, 0, width, height);
      const centerX = width * 0.51;
      const centerY = height * 0.51;
      const radius = Math.min(width * 0.39, height * 0.41, 142);
      const angle = reduceMotion ? 0.52 : elapsed * 0.105 + 0.52;

      for (const star of stars) {
        const twinkle = reduceMotion ? 1 : 0.64 + 0.36 * Math.sin(elapsed * 1.05 + star.phase);
        context.beginPath();
        context.fillStyle = `rgba(224,215,255,${star.a * twinkle})`;
        context.arc(star.x * width, star.y * height, star.r, 0, Math.PI * 2);
        context.fill();
      }

      const halo = context.createRadialGradient(centerX, centerY, radius * 0.34, centerX, centerY, radius * 1.42);
      halo.addColorStop(0, 'rgba(124,94,210,0.06)');
      halo.addColorStop(0.58, 'rgba(147,113,237,0.105)');
      halo.addColorStop(1, 'rgba(99,78,166,0)');
      context.fillStyle = halo;
      context.beginPath();
      context.arc(centerX, centerY, radius * 1.42, 0, Math.PI * 2);
      context.fill();

      context.save();
      context.translate(centerX, centerY);
      context.strokeStyle = 'rgba(174,152,235,0.17)';
      context.lineWidth = 0.75;
      context.setLineDash([2, 5]);
      context.beginPath();
      context.ellipse(0, 0, radius * 1.34, radius * 0.36, -0.26, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([1, 7]);
      context.strokeStyle = 'rgba(108,197,245,0.21)';
      context.beginPath();
      context.ellipse(0, 0, radius * 1.23, radius * 0.47, 0.32, Math.PI * 0.1, Math.PI * 1.85);
      context.stroke();
      context.restore();

      const atmosphere = context.createRadialGradient(centerX - radius * 0.32, centerY - radius * 0.4, radius * 0.05, centerX, centerY, radius * 1.12);
      atmosphere.addColorStop(0, 'rgba(72,57,119,0.04)');
      atmosphere.addColorStop(0.76, 'rgba(33,26,59,0.3)');
      atmosphere.addColorStop(0.95, 'rgba(129,105,201,0.32)');
      atmosphere.addColorStop(1, 'rgba(147,113,237,0.04)');
      context.fillStyle = atmosphere;
      context.beginPath();
      context.arc(centerX, centerY, radius, 0, Math.PI * 2);
      context.fill();
      context.save();
      context.beginPath();
      context.arc(centerX, centerY, radius * 0.96, 0, Math.PI * 2);
      context.clip();

      for (const dot of dots) {
        const lat = (dot.lat * Math.PI) / 180;
        const lon = (dot.lon * Math.PI) / 180 + angle;
        const x = Math.cos(lat) * Math.sin(lon);
        const y = Math.sin(lat);
        const z = Math.cos(lat) * Math.cos(lon);
        const tilt = 0.22;
        const tiltedY = y * Math.cos(tilt) - z * Math.sin(tilt);
        const depth = y * Math.sin(tilt) + z * Math.cos(tilt);
        const px = centerX + x * radius * 0.93;
        const py = centerY + tiltedY * radius * 0.93;
        const alpha = (0.16 + Math.max(0, depth) * 0.73) * (dot.land ? 0.95 : 0.55);
        context.beginPath();
        context.fillStyle = dot.land ? `rgba(202,184,255,${alpha})` : `rgba(128,200,246,${alpha})`;
        context.arc(px, py, dot.size * (0.7 + Math.max(0, depth) * 0.38), 0, Math.PI * 2);
        context.fill();
      }

      const scanY = centerY + Math.sin(elapsed * 0.42) * radius * 0.68;
      const scan = context.createLinearGradient(centerX - radius, scanY, centerX + radius, scanY);
      scan.addColorStop(0, 'rgba(133,214,255,0)');
      scan.addColorStop(0.48, 'rgba(133,214,255,0.19)');
      scan.addColorStop(0.53, 'rgba(190,166,255,0.27)');
      scan.addColorStop(1, 'rgba(133,214,255,0)');
      context.fillStyle = scan;
      context.fillRect(centerX - radius, scanY - 0.6, radius * 2, 1.2);
      context.restore();

      context.beginPath();
      context.strokeStyle = 'rgba(193,174,255,0.38)';
      context.lineWidth = 0.9;
      context.arc(centerX, centerY, radius * 0.965, 0, Math.PI * 2);
      context.stroke();

      if (!reduceMotion) raf = window.requestAnimationFrame(draw);
    };

    resize();
    raf = window.requestAnimationFrame(draw);
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    return () => {
      window.cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return <canvas className="orbital-canvas" ref={canvasRef} aria-label="Slowly rotating holographic globe" role="img" />;
}
