"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useRef } from "react";
import { MALA_BEADS } from "@/lib/defaults";

const FRAMES = 12;
const FRAME_PX = 192;
const VISIBLE = 23;
const TAU = Math.PI * 2;

/** All lengths are fractions of the width. */
const NEAR = 0.165;
const FAR = 0.066;
const RADIUS = 0.385;
const CENTER_Y = 0.445;
export const MALA_ASPECT = 1.01;
/** Circle that fits inside the beads with even breathing room. */
export const MALA_INNER = { cy: CENTER_Y - (NEAR - FAR) / 4, r: RADIUS - (NEAR + FAR) / 4 - 0.03 };

const beadScale = (theta: number) => FAR + (NEAR - FAR) * ((1 + Math.cos(theta)) / 2) ** 1.15;

/** Maps "beads away from the hand" to an angle, packing beads edge to edge. */
const angleTable = (() => {
  const steps = 720;
  const cumulative = [0];
  for (let i = 0; i < steps; i++) cumulative.push(cumulative[i] + 1 / beadScale(((i + 0.5) / steps) * Math.PI));
  const total = cumulative[steps];
  return Array.from({ length: 257 }, (_, i) => {
    const want = (i / 256) * total;
    const j = Math.max(1, cumulative.findIndex((v) => v >= want));
    return ((j - 1 + (want - cumulative[j - 1]) / (cumulative[j] - cumulative[j - 1])) / steps) * Math.PI;
  });
})();
/** The table spaces beads evenly by size; this makes VISIBLE of them fill the loop. */
const fit = (() => {
  let sum = 0;
  for (let k = 0; k < VISIBLE; k++) sum += beadScale(angleOf(k - (VISIBLE - 1) / 2));
  return (TAU * RADIUS) / sum;
})();

function angleOf(u: number) {
  const x = Math.min(1, Math.abs(u) / (VISIBLE / 2)) * 256;
  const i = Math.min(255, Math.floor(x));
  return Math.sign(u) * (angleTable[i] + (angleTable[i + 1] - angleTable[i]) * (x - i));
}

let sprite: HTMLImageElement | null = null;
const loadSprite = () => {
  if (!sprite) {
    sprite = new Image();
    sprite.src = "/beads/rudraksha.webp";
  }
  return sprite;
};

/** Directional light, drawn unrotated over every bead. */
let lightSprite: HTMLCanvasElement | null = null;
function light() {
  if (lightSprite) return lightSprite;
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.beginPath();
  g.arc(64, 64, 55, 0, TAU);
  g.clip();
  const shade = g.createRadialGradient(46, 38, 10, 58, 54, 66);
  shade.addColorStop(0, "rgba(20,4,0,0)");
  shade.addColorStop(0.55, "rgba(20,4,0,0.06)");
  shade.addColorStop(1, "rgba(20,4,0,0.72)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 128, 128);
  const shine = g.createRadialGradient(46, 34, 0, 46, 34, 30);
  shine.addColorStop(0, "rgba(255,226,180,0.34)");
  shine.addColorStop(1, "rgba(255,226,180,0)");
  g.fillStyle = shine;
  g.fillRect(0, 0, 128, 128);
  return (lightSprite = c);
}

/** Stable per-bead variation, so no two neighbours look stamped. */
const vary = (k: number, salt: number) => {
  const h = Math.sin(((((k % MALA_BEADS) + MALA_BEADS) % MALA_BEADS) + 1) * 12.9898 + salt * 78.233) * 43758.5453;
  return h - Math.floor(h);
};

function draw(g: CanvasRenderingContext2D, w: number, position: number, press: number, colors: { cloth: string; gold: string; halo: string }) {
  const img = loadSprite();
  g.clearRect(0, 0, w, w * MALA_ASPECT);
  const cx = w / 2;
  const cy = w * CENTER_Y;
  const r = w * RADIUS;

  // Thread
  g.beginPath();
  g.arc(cx, cy, r, 0, TAU);
  g.lineWidth = w * 0.011;
  g.strokeStyle = colors.cloth;
  g.stroke();

  // Warm light on the bead being held
  const halo = g.createRadialGradient(cx, cy + r, w * 0.04, cx, cy + r, w * (0.17 + press * 0.03));
  halo.addColorStop(0, colors.halo);
  halo.addColorStop(1, `${colors.halo}00`);
  g.fillStyle = halo;
  g.fillRect(cx - w * 0.22, cy + r - w * 0.22, w * 0.44, w * 0.44);

  const first = Math.ceil(position - VISIBLE / 2);
  const beads = Array.from({ length: VISIBLE }, (_, i) => first + i)
    .map((k) => ({ k, theta: angleOf(k - position) }))
    .sort((a, b) => Math.abs(b.theta) - Math.abs(a.theta));

  for (const { k, theta } of beads) {
    const guru = ((k % MALA_BEADS) + MALA_BEADS) % MALA_BEADS === 0;
    // The two beads nearest the seam behind the loop ease in and out.
    const edge = Math.min(1, (VISIBLE / 2 - Math.abs(k - position)) * 2 + 0.35);
    const held = Math.max(0, 1 - Math.abs(k - position) * 1.6);
    const size = w * beadScale(theta) * fit * (guru ? 1.24 : 0.99 + vary(k, 1) * 0.07) * (1 + held * 0.06 - held * press * 0.09) * edge;
    const x = cx + Math.sin(theta) * r;
    const y = cy + Math.cos(theta) * r;

    if (guru) tassel(g, x, y, size, theta, colors);

    const shadow = g.createRadialGradient(x + size * 0.07, y + size * 0.16, size * 0.2, x + size * 0.07, y + size * 0.16, size * 0.62);
    shadow.addColorStop(0, "rgba(40,12,2,0.5)");
    shadow.addColorStop(1, "rgba(40,12,2,0)");
    g.fillStyle = shadow;
    g.fillRect(x - size, y - size, size * 2, size * 2);

    if (img.complete && img.naturalWidth) {
      // One bead forward is one fifth of a turn: the sprite's full loop.
      const roll = (((position * FRAMES + k * 5) % FRAMES) + FRAMES) % FRAMES;
      g.save();
      g.translate(x, y);
      g.rotate(-theta + (vary(k, 2) - 0.5) * 0.22);
      if (vary(k, 3) > 0.5) g.scale(-1, 1);
      g.drawImage(img, Math.floor(roll) * FRAME_PX, 0, FRAME_PX, FRAME_PX, -size * 0.58, -size * 0.58, size * 1.16, size * 1.16);
      g.restore();
      g.drawImage(light(), x - size * 0.58, y - size * 0.58, size * 1.16, size * 1.16);
    }
  }
}

function tassel(g: CanvasRenderingContext2D, x: number, y: number, size: number, theta: number, colors: { cloth: string; gold: string }) {
  g.save();
  g.translate(x, y);
  g.rotate(-theta);
  g.strokeStyle = colors.cloth;
  g.lineCap = "round";
  g.lineWidth = Math.max(1, size * 0.045);
  for (let i = -4; i <= 4; i++) {
    g.beginPath();
    g.moveTo(i * size * 0.02, size * 0.5);
    g.quadraticCurveTo(i * size * 0.05, size * 0.7, i * size * 0.062, size * (0.86 - Math.abs(i) * 0.012));
    g.stroke();
  }
  g.strokeStyle = colors.gold;
  g.lineWidth = size * 0.07;
  g.beginPath();
  g.moveTo(-size * 0.09, size * 0.62);
  g.lineTo(size * 0.09, size * 0.62);
  g.stroke();
  g.restore();
}

/**
 * The rudraksha mala. `position` is how many beads have passed; whenever it
 * changes the loop rolls to match. Draws only while something moves.
 */
export function Mala({ position, pressed = false }: { position: number; pressed?: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const still = useReducedMotion();
  const target = useRef({ position, pressed });
  const wake = useRef<() => void>(() => {});

  useEffect(() => {
    target.current = { position, pressed };
    wake.current();
  }, [position, pressed]);

  useEffect(() => {
    const el = canvas.current!;
    const g = el.getContext("2d")!;
    let at = target.current.position;
    let speed = 0;
    let press = 0;
    let frame = 0;
    let before = 0;
    let width = 0;
    let colors = { cloth: "#8a1c30", gold: "#a87c2c", halo: "#ffe3b0" };

    const paint = () => width && draw(g, width, at, press, colors);
    const tick = (time: number) => {
      const dt = Math.min(0.032, before ? (time - before) / 1000 : 0.016);
      before = time;
      const goal = target.current.position;
      // Far jumps (quick-add, reset) roll through the last few beads only.
      if (Math.abs(goal - at) > 7) at = goal - Math.sign(goal - at) * 7;
      if (still) {
        at = goal;
        speed = 0;
      } else {
        // A touch under critical damping: the bead settles against the next.
        for (let i = 0; i < 4; i++) {
          speed += ((goal - at) * 330 - speed * 27) * (dt / 4);
          at += speed * (dt / 4);
        }
      }
      press += ((target.current.pressed ? 1 : 0) - press) * (still ? 1 : Math.min(1, dt * 28));
      const resting = Math.abs(goal - at) < 0.002 && Math.abs(speed) < 0.02 && Math.abs(press - (target.current.pressed ? 1 : 0)) < 0.01;
      if (resting) at = goal;
      paint();
      frame = resting ? 0 : requestAnimationFrame(tick);
      if (resting) before = 0;
    };
    wake.current = () => {
      if (!frame) frame = requestAnimationFrame(tick);
    };

    const readColors = () => {
      const css = getComputedStyle(document.documentElement);
      const v = (name: string) => css.getPropertyValue(name).trim();
      colors = { cloth: v("--cloth"), gold: v("--gold"), halo: v("--halo") };
      paint();
    };
    const resize = new ResizeObserver(([entry]) => {
      width = entry.contentRect.width;
      const dpr = Math.min(3, window.devicePixelRatio || 1);
      el.width = Math.round(width * dpr);
      el.height = Math.round(width * MALA_ASPECT * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.imageSmoothingQuality = "high";
      paint();
    });
    const theme = new MutationObserver(readColors);
    const scheme = window.matchMedia("(prefers-color-scheme: dark)");

    readColors();
    resize.observe(el);
    theme.observe(document.documentElement, { attributeFilter: ["data-theme"] });
    scheme.addEventListener("change", readColors);
    const img = loadSprite();
    img.addEventListener("load", paint);
    return () => {
      cancelAnimationFrame(frame);
      wake.current = () => {};
      resize.disconnect();
      theme.disconnect();
      scheme.removeEventListener("change", readColors);
      img.removeEventListener("load", paint);
    };
  }, [still]);

  return <canvas ref={canvas} aria-hidden className="block w-full" style={{ aspectRatio: `1 / ${MALA_ASPECT}` }} />;
}
