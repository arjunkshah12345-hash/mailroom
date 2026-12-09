import { useEffect, useRef } from "react";

/** 8x8 Bayer thresholds. */
const BAYER = [0,48,12,60,3,51,15,63,32,16,44,28,35,19,47,31,8,56,4,52,11,59,7,55,40,24,36,20,43,27,39,23,2,50,14,62,1,49,13,61,34,18,46,30,33,17,45,29,10,58,6,54,9,57,5,53,42,26,38,22,41,25,37,21].map((v) => (v + 0.5) / 64);

export type Draw = (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void;

/**
 * Renders `draw` into a small offscreen canvas every frame, then quantises it to
 * pure black and white with an 8x8 Bayer matrix and blits it with hard pixels.
 */
export function DitherCanvas({
  draw,
  width,
  height,
  className,
  pixel = 2,
}: {
  draw: Draw;
  width: number;
  height: number;
  className?: string;
  pixel?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current!;
    const w = Math.round(width / pixel);
    const h = Math.round(height / pixel);
    cv.width = w;
    cv.height = h;
    const out = cv.getContext("2d")!;
    const src = document.createElement("canvas");
    src.width = w;
    src.height = h;
    const ctx = src.getContext("2d", { willReadFrequently: true })!;
    const img = out.createImageData(w, h);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    let visible = true;
    const io = new IntersectionObserver(([e]) => (visible = !!e?.isIntersecting));
    io.observe(cv);
    const t0 = performance.now();
    const frame = () => {
      if (visible) {
        const t = reduce ? 2 : (performance.now() - t0) / 1000;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, w, h);
        draw(ctx, t, w, h);
        const d = ctx.getImageData(0, 0, w, h).data;
        const o = img.data;
        for (let y = 0; y < h; y++) {
          for (let x = 0; x < w; x++) {
            const p = (y * w + x) * 4;
            const lum = (0.2126 * d[p]! + 0.7152 * d[p + 1]! + 0.0722 * d[p + 2]!) / 255;
            const v = lum > BAYER[((y & 7) << 3) | (x & 7)]! ? 255 : 0;
            o[p] = o[p + 1] = o[p + 2] = v;
            o[p + 3] = v ? 255 : 0;
          }
        }
        out.putImageData(img, 0, 0);
      }
      if (!reduce) raf = requestAnimationFrame(frame);
    };
    frame();
    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
    };
  }, [draw, width, height, pixel]);
  return <canvas ref={ref} className={className} style={{ imageRendering: "pixelated", width, height, maxWidth: "100%" }} aria-hidden />;
}

/* ------------------------------------------------------------------ scenes */

const hash = (n: number) => {
  const h = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return h - Math.floor(h);
};

type V3 = [number, number, number];

/** A lit 3D envelope tumbling slowly, with letters of light orbiting it. */
export const envelopeScene: Draw = (c, t, w, h) => {
  const cx = w / 2;
  const cy = h / 2;
  const S = Math.min(w, h) * 0.34;
  const ry = Math.sin(t * 0.5) * 0.42 + 0.18;
  const rx = Math.sin(t * 0.37) * 0.12 - 0.1;
  const rz = Math.sin(t * 0.27) * 0.08;

  // soft halo
  const g = c.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.48);
  g.addColorStop(0, "rgba(255,255,255,0.22)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);

  const rot = (p: V3): V3 => {
    let [x, y, z] = p;
    let t1 = x * Math.cos(rz) - y * Math.sin(rz);
    y = x * Math.sin(rz) + y * Math.cos(rz);
    x = t1;
    t1 = y * Math.cos(rx) - z * Math.sin(rx);
    z = y * Math.sin(rx) + z * Math.cos(rx);
    y = t1;
    t1 = x * Math.cos(ry) + z * Math.sin(ry);
    z = -x * Math.sin(ry) + z * Math.cos(ry);
    x = t1;
    return [x, y, z];
  };
  const proj = (p: V3): [number, number, number] => {
    const q = rot(p);
    const f = 3.2 / (3.2 + q[2]);
    return [cx + q[0] * S * f, cy + q[1] * S * f, q[2]];
  };
  const W2 = 1.0, H2 = 0.64, D = 0.06;
  const poly = (pts: V3[], fill: string | CanvasGradient) => {
    c.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = proj(p);
      i ? c.lineTo(x, y) : c.moveTo(x, y);
    });
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  };
  // normal of the front face after rotation -> lighting
  const n = rot([0, 0, -1]);
  const light = Math.max(0, n[0] * -0.45 + n[1] * -0.55 + n[2] * -0.7);
  const front = n[2] < 0;

  // orbiting glyph particles behind
  const orbit = (behind: boolean) => {
    for (let i = 0; i < 70; i++) {
      const a = hash(i) * Math.PI * 2 + t * (0.25 + hash(i + 3) * 0.35);
      const r = 1.25 + hash(i + 9) * 0.25;
      const yy = (hash(i + 17) - 0.5) * 1.3;
      const p = proj([Math.cos(a) * r, yy, Math.sin(a) * r]);
      if ((p[2] > 0) !== behind) continue;
      const s = 1 + hash(i + 5) * 2.2;
      c.fillStyle = `rgba(255,255,255,${behind ? 0.35 : 0.9})`;
      c.fillRect(p[0], p[1], s, s);
    }
  };
  orbit(true);

  // body (slight thickness)
  const z = front ? -D : D;
  const shade = (k: number) => Math.round(30 + 225 * Math.min(1, k));
  const v = shade(0.25 + light * 0.85);
  const p0 = proj([-W2, -H2, z]), p1 = proj([W2, H2, z]);
  const grad = c.createLinearGradient(p0[0], p0[1], p1[0], p1[1]);
  grad.addColorStop(0, `rgb(${v},${v},${v})`);
  grad.addColorStop(1, `rgb(${Math.round(v * 0.35)},${Math.round(v * 0.35)},${Math.round(v * 0.35)})`);
  poly([[-W2, -H2, z], [W2, -H2, z], [W2, H2, z], [-W2, H2, z]], grad);

  if (front) {
    // envelope folds: darker V and side triangles
    poly([[-W2, H2, z - 0.001], [0, 0.05, z - 0.001], [W2, H2, z - 0.001]], `rgba(0,0,0,${0.18 + 0.2 * (1 - light)})`);
    poly([[-W2, -H2, z - 0.002], [0, 0.12, z - 0.002], [W2, -H2, z - 0.002]], `rgba(255,255,255,${0.25 + light * 0.5})`);
    // fold lines
    c.strokeStyle = `rgba(0,0,0,${0.5})`;
    c.lineWidth = Math.max(1, S * 0.018);
    c.beginPath();
    const a = proj([-W2, -H2, z - 0.003]), b = proj([0, 0.12, z - 0.003]), d2 = proj([W2, -H2, z - 0.003]);
    c.moveTo(a[0], a[1]);
    c.lineTo(b[0], b[1]);
    c.lineTo(d2[0], d2[1]);
    c.stroke();
  } else {
    // back: a stamp + address lines
    const sx = proj([W2 * 0.55, -H2 * 0.55, z]);
    c.fillStyle = "rgba(255,255,255,0.8)";
    c.fillRect(sx[0] - S * 0.12, sx[1] - S * 0.12, S * 0.24, S * 0.28);
    for (let i = 0; i < 3; i++) {
      const l0 = proj([-W2 * 0.5, H2 * (0.05 + i * 0.18), z]), l1 = proj([W2 * 0.25, H2 * (0.05 + i * 0.18), z]);
      c.strokeStyle = "rgba(255,255,255,0.55)";
      c.lineWidth = Math.max(1, S * 0.03);
      c.beginPath();
      c.moveTo(l0[0], l0[1]);
      c.lineTo(l1[0], l1[1]);
      c.stroke();
    }
  }
  orbit(false);
};

/** Interference waves for the closing call to action. */
export const wavesScene: Draw = (c, t, w, h) => {
  for (let y = 0; y < h; y += 2) {
    for (let x = 0; x < w; x += 2) {
      const dx = x - w / 2, dy = (y - h * 1.1) * 1.4;
      const r = Math.sqrt(dx * dx + dy * dy);
      const v = 0.5 + 0.5 * Math.sin(r * 0.06 - t * 1.4) * Math.cos(x * 0.012 + t * 0.3);
      const fade = Math.max(0, 1 - r / (h * 1.25));
      const l = Math.round(255 * v * fade * 0.55);
      c.fillStyle = `rgb(${l},${l},${l})`;
      c.fillRect(x, y, 2, 2);
    }
  }
};
