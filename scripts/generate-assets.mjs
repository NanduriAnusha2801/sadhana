// Renders the rudraksha bead and app icons into public/. Run: npm run assets
//
// The bead is a ray-marched, displaced ellipsoid with five grooves (a
// panch-mukhi seed). Its surface repeats every 72 degrees, so FRAMES images
// covering one fifth of a turn loop as an endless roll. It is lit from the
// viewer so it can be rotated freely; the app adds directional light on top.
import { availableParallelism } from "node:os";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";

const FRAMES = 12;
const SIZE = 192;
const SS = 2;
const TAU = Math.PI * 2;

const mix = (a, b, t) => a + (b - a) * t;
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};

function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x, y, z) {
  const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
  const s = (t) => t * t * (3 - 2 * t);
  const u = s(x - X), v = s(y - Y), w = s(z - Z);
  const l = (dy, dz) => mix(hash(X, Y + dy, Z + dz), hash(X + 1, Y + dy, Z + dz), u);
  return mix(mix(l(0, 0), l(1, 0), v), mix(l(0, 1), l(1, 1), v), w) * 2 - 1;
}

/** Surface relief at a point: height plus how deep in a groove it is. */
function relief(px, py, pz, roll) {
  const r = Math.hypot(py, pz);
  const phi5 = (Math.atan2(py, pz) + roll) * 5;
  const wander = noise(px * 3, Math.cos(phi5) * 0.6 + 9, Math.sin(phi5) * 0.6) * 0.45;
  const groove = Math.abs(Math.sin((phi5 + wander) / 2)); // 0 in the groove
  const cut = Math.exp(-((groove / 0.125) ** 2));
  const lobe = Math.sqrt(groove);
  // Coordinates that repeat with each lobe.
  const f = 5.2;
  const cx = px * f, cy = Math.cos(phi5) * r * f * 0.24, cz = Math.sin(phi5) * r * f * 0.24;
  const wx = noise(cx * 0.8 + 4, cy + 1, cz) * 0.7;
  const ridge = 1 - Math.abs(noise(cx + wx, cy * 1.7 + wx, cz * 1.7 + 5)) * 2.1;
  const ridge2 = 1 - Math.abs(noise(cx * 2.1 + 7, cy * 3.4, cz * 3.4 + wx)) * 2;
  const grain = noise(cx * 5, cy * 8, cz * 8);
  const bumps = ridge * 0.085 + ridge2 * 0.042 + grain * 0.01;
  const pole = Math.exp(-((r / 0.17) ** 2)); // the thread hole
  const h = 0.07 * lobe + bumps * (1 - cut * 0.8) - cut * 0.12 - pole * 0.3;
  return { h, cut, ridge, ridge2, grain, pole };
}

function renderFrame(frame) {
  const roll = (frame / FRAMES) * (TAU / 5);
  const out = Buffer.alloc(SIZE * SIZE * 4);
  const R = 0.84, AX = 0.86; // radius, and squash along the thread axis
  const field = (x, y, z) => {
    const ax = x / AX;
    const len = Math.hypot(ax, y, z) || 1e-6;
    return len - R - relief(ax / len, y / len, z / len, roll).h * 0.9;
  };
  for (let j = 0; j < SIZE; j++)
    for (let i = 0; i < SIZE; i++) {
      let cr = 0, cg = 0, cb = 0, ca = 0;
      for (let s = 0; s < SS * SS; s++) {
        const x = ((i + ((s % SS) + 0.5) / SS) / SIZE) * 2 - 1;
        const y = ((j + (Math.floor(s / SS) + 0.5) / SS) / SIZE) * 2 - 1;
        const q = 0.98 ** 2 - (x / AX) ** 2 - y * y;
        if (q <= 0) continue;
        let z = Math.sqrt(q), hit = false;
        for (let k = 0; k < 26; k++) {
          const d = field(x, y, z);
          if (d < 0.004) { hit = true; break; }
          z -= Math.max(d * 0.55, 0.004);
          if (z < -0.1) break;
        }
        if (!hit) continue;
        const e = 0.012;
        let nx = field(x + e, y, z) - field(x - e, y, z);
        let ny = field(x, y + e, z) - field(x, y - e, z);
        let nz = field(x, y, z + e) - field(x, y, z - e);
        const nl = Math.hypot(nx, ny, nz) || 1;
        nx /= nl; ny /= nl; nz /= nl;
        const ax = x / AX, len = Math.hypot(ax, y, z);
        const m = relief(ax / len, y / len, z / len, roll);
        const height = clamp(m.ridge * 0.55 + m.ridge2 * 0.3 + 0.2);
        const occ = mix(0.3, 1, smooth(0.05, 0.85, height)) * (1 - m.cut * 0.72) * (1 - m.pole * 0.85);
        const diff = 0.3 + 0.86 * clamp(nz);
        const spec = clamp(nz) ** 26 * 0.2 * height;
        const t = clamp(height * 0.9 + m.grain * 0.18);
        // Oiled seed: near-black crevices, red-brown body, tan ridges.
        const col = [
          mix(mix(74, 164, smooth(0, 0.6, t)), 222, smooth(0.55, 1.1, t)),
          mix(mix(28, 84, smooth(0, 0.6, t)), 142, smooth(0.55, 1.1, t)),
          mix(mix(12, 40, smooth(0, 0.6, t)), 82, smooth(0.55, 1.1, t)),
        ];
        const light = occ * diff;
        cr += col[0] * light + 255 * spec;
        cg += col[1] * light + 222 * spec;
        cb += col[2] * light + 180 * spec;
        ca++;
      }
      if (!ca) continue;
      const o = (j * SIZE + i) * 4;
      out[o] = clamp(cr / ca, 0, 255);
      out[o + 1] = clamp(cg / ca, 0, 255);
      out[o + 2] = clamp(cb / ca, 0, 255);
      out[o + 3] = (ca / (SS * SS)) * 255;
    }
  return out;
}

if (!isMainThread) {
  parentPort.postMessage(renderFrame(workerData));
} else {
  const { default: sharp } = await import("sharp");
  mkdirSync("public/beads", { recursive: true });
  mkdirSync("public/icons", { recursive: true });

  const frames = [];
  const queue = Array.from({ length: FRAMES }, (_, i) => i);
  const run = async () => {
    for (let i = queue.shift(); i !== undefined; i = queue.shift())
      frames[i] = await new Promise((ok, fail) =>
        new Worker(fileURLToPath(import.meta.url), { workerData: i }).once("message", (b) => ok(Buffer.from(b))).once("error", fail),
      );
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(6, availableParallelism() - 2)) }, run));

  const raw = { width: SIZE, height: SIZE, channels: 4 };
  await sharp({ create: { width: SIZE * FRAMES, height: SIZE, channels: 4, background: "#0000" } })
    .composite(frames.map((input, i) => ({ input, raw, left: i * SIZE, top: 0 })))
    .webp({ quality: 84, alphaQuality: 90 })
    .toFile("public/beads/rudraksha.webp");

  // One bead with the light baked in, for places that use it as an image.
  const light = Buffer.from(`<svg width="${SIZE}" height="${SIZE}"><defs>
    <radialGradient id="g" cx=".36" cy=".28" r=".78"><stop offset="0" stop-color="#fff2d8" stop-opacity=".2"/><stop offset=".38" stop-color="#fff2d8" stop-opacity="0"/><stop offset=".62" stop-color="#1a0502" stop-opacity="0"/><stop offset="1" stop-color="#1a0502" stop-opacity=".78"/></radialGradient>
    </defs><rect width="100%" height="100%" fill="url(#g)"/></svg>`);
  const lit = await sharp(frames[3], { raw }).composite([{ input: light, blend: "atop" }]).png().toBuffer();
  await sharp(lit).resize(112).webp({ quality: 86 }).toFile("public/beads/bead.webp");

  const flame = (scale, fill) =>
    `<g transform="translate(256 262) scale(${scale})"><path fill="${fill}" d="M0-92C34-46 48-20 48 10a48 48 0 0 1-96 0C-48-20-34-46 0-92Z"/>`;
  async function icon(size, file, { ring = 176, bead = 92, n = 12 } = {}) {
    const base = Buffer.from(`<svg width="512" height="512" viewBox="0 0 512 512"><defs><radialGradient id="b" cy=".45"><stop offset="0" stop-color="#8d2130"/><stop offset="1" stop-color="#4c0d18"/></radialGradient></defs>
      <rect width="512" height="512" fill="url(#b)"/><circle cx="256" cy="256" r="${ring}" fill="none" stroke="#c9973f" stroke-width="7"/>
      ${flame(1.05, "#e87722")}<path fill="#ffd98a" d="M0-40C18-14 25 0 25 16a25 25 0 0 1-50 0C-25 0-18-14 0-40Z"/></g></svg>`);
    const beads = await Promise.all(
      Array.from({ length: n }, async (_, i) => {
        const a = (i / n) * TAU - Math.PI / 2;
        const { data, info } = await sharp(frames[(i * 5) % FRAMES], { raw }).resize(bead).png().toBuffer({ resolveWithObject: true })
          .then(({ data }) => sharp(data).rotate((a * 180) / Math.PI + 90, { background: "#0000" }).png().toBuffer({ resolveWithObject: true }));
        return { input: data, left: Math.round(256 + Math.cos(a) * ring - info.width / 2), top: Math.round(256 + Math.sin(a) * ring - info.height / 2) };
      }),
    );
    const full = await sharp(base).composite(beads).png().toBuffer();
    await sharp(full).resize(size).png({ compressionLevel: 9 }).toFile(file);
  }
  await Promise.all([
    icon(192, "public/icons/icon-192.png"),
    icon(512, "public/icons/icon-512.png"),
    icon(512, "public/icons/maskable-512.png", { ring: 140, bead: 73 }),
    icon(180, "src/app/apple-icon.png"),
    icon(64, "src/app/icon.png", { ring: 178, bead: 120, n: 9 }),
    sharp(Buffer.from(`<svg width="96" height="96" viewBox="156 146 200 200">${flame(0.95, "#fff")}</g></svg>`)).png().toFile("public/icons/badge-96.png"),
  ]);
  console.log("Assets written to public/");
}
