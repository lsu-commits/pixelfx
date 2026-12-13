// Custom effect. The spark spray and light pop follow Sprite Fusion's open-source impact
// (https://www.spritefusion.com/pixel-art-vfx/impact), MIT License, Copyright (c) 2026 Hugo Duprez.
import { Particles, Lights, P, Rng, fit, sparkle, clamp, ease, WHITE, READY, TAU } from "../../core/index.js";

export const meta = {
  name: "Power punch",
  desc: "A loaded fist lands: a white hero frame, a squashed shockwave ring, speed lines flung along the blow, sparks and dust; built for combo finishers.",
  tags: ["impact", "hit", "punch", "fist", "shockwave", "combo", "combat", "directional", "one-shot", "custom"],
  size: [152, 96],
  origin: [44, 80],
  duration: 0.7,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: {
    palette: ["#3a0a08", "#8c1a10", "#d8401a", "#ff8a2a", "#ffd23c", "#fff3a6", "#ffffff"],
    radius: 22, // how far the shockwave ring opens, px (12 jab .. 36 finisher)
    aim: 0, // direction of the blow, degrees (0 straight ahead, -30 an uppercut, 30 a downward smash)
    lines: 12, // speed lines
    seed: 7,
  },
};

const GUARD = { ...READY, fx: 9, fy: -24, bx: 4, by: -26 };
const LOAD = { ...GUARD, x: -6, crouch: 5, lean: -5, twist: -1, fx: -6, fy: -23, bx: 8, by: -27 };
const JAB = { ...GUARD, x: 6, crouch: 3, lean: 6, fx: 20, fy: -25, bx: -3, by: -22, ffx: 12, fbx: -9, toeB: true, ghost: 1 };
const HIT = 0.04;
export const act = {
  target: { x: 46 },
  poses: [
    [-0.5, { ...GUARD, x: -4 }],
    [-0.28, LOAD],
    [-0.08, { ...LOAD, crouch: 6, x: -7 }],
    [0, { ...JAB, x: 3, fx: 14 }, "snap"],
    [HIT, JAB, "snap"],
    [0.3, { ...JAB, x: 7, crouch: 4 }],
    [0.55, { ...GUARD, x: 2, crouch: 2 }],
    [0.8, { ...GUARD, x: -4 }],
  ],
  hits: [{ t: HIT, stop: 0.14, shake: 0.2, amp: 3, push: 4.5, straw: 20, flash: 0.07 }],
  dust: [{ t: HIT, x: 12, n: 6, dir: 1 }, { t: HIT, x: -8, n: 4, dir: -1 }],
};

export function create(o) {
  const C = fit(o.palette, 7), Rg = new Rng(o.seed), floor = () => 0;
  const ps = new Particles({ rng: Rg, ground: floor, sparks: [C[6], C[5], C[4], C[3]] }), lights = new Lights();
  const A = (clamp(o.aim, -80, 80) * Math.PI) / 180, RAD = clamp(o.radius, 8, 48);
  const X = 22, Y = -25; // the fist at the moment of contact
  const lines = Array.from({ length: Math.round(o.lines) }, () => ({ a: A + Rg.range(-0.55, 0.55), r0: Rg.range(6, 12), len: Rg.range(10, 24), v: Rg.range(160, 320), t0: Rg.range(0, 0.04) }));
  let t = 0, hit = false;
  return {
    update(dt) {
      t += dt;
      if (!hit && t >= HIT) {
        hit = true;
        lights.add(X, Y, 18, WHITE, 0.9, 0.08);
        lights.add(X, Y, 44, C[4], 0.5, 0.35);
        for (let i = 0; i < 16; i++) {
          const a = A + Rg.range(-0.8, 0.8), sp = Rg.range(150, 340);
          ps.spawn(P.SPARK, X, Y, Math.cos(a) * sp, Math.sin(a) * sp - 50, Rg.range(0.15, 0.4));
        }
        for (let i = 0; i < 6; i++) ps.spawn(P.STAR, X + Math.cos(A) * Rg.range(6, 20), Y + Rg.range(-10, 10), 0, -4, Rg.range(0.15, 0.35), Rg.chance(0.5) ? C[5] : WHITE, Rg.range(1, 2), Rg.range(0.03, 0.15));
        for (let i = 0; i < 6; i++) ps.spawn(P.DUST, X + Rg.range(-4, 8), Y + Rg.range(-4, 4), Math.cos(A) * Rg.range(30, 70), Rg.range(-25, 10), Rg.range(0.35, 0.6), C[2], Rg.range(2, 3.5));
      }
      ps.update(dt);
      lights.update(dt);
    },
    drawBack(p) {
      // the far half of the ring sits behind the target
      const q = t - HIT;
      if (q > 0 && q < 0.3) ring(p, q, -1);
    },
    draw(p) {
      const q = t - HIT;
      if (q >= 0 && q < 0.3) ring(p, q, 1);
      // hero frames: a white disc and a squashed flash, two frames
      if (q >= 0 && q < 0.066) {
        p.circle(X, Y, 7, WHITE);
        p.ellipse(X + Math.cos(A) * 6, Y + Math.sin(A) * 6, 14, 5, C[5], 0.8);
        p.glow(X, Y, 36, C[5], 0.7);
      } else if (q >= 0.066 && q < 0.16) {
        const k = (q - 0.066) / 0.094;
        p.circle(X, Y, 5 * (1 - k), C[5]);
        sparkle(p, X, Y, 12 * (1 - k), WHITE, C[4], 0.6);
      }
      // speed lines thrown off along the blow, thinning as they go
      for (const l of lines) {
        const u = q - l.t0;
        if (u < 0 || u > 0.22) continue;
        const k = u / 0.22, r = l.r0 + l.v * u * (1 - k * 0.5), L = l.len * (1 - k);
        const c = Math.cos(l.a), s = Math.sin(l.a);
        p.line(X + c * r, Y + s * r, X + c * (r + L), Y + s * (r + L), k < 0.35 ? WHITE : k < 0.7 ? C[5] : C[4], 1 - k);
      }
      ps.draw(p);
      lights.draw(p);
    },
  };

  // a shockwave ring on the plane facing the blow: opens fast, thins, cools
  function ring(p, q, half) {
    const k = clamp(q / 0.3), r = RAD * ease.outExpo(clamp(q / 0.18)), sy = 0.45, w = 3 * (1 - k) + 0.6;
    const c = Math.cos(A + Math.PI / 2), s = Math.sin(A + Math.PI / 2);
    for (let g = 0; g < TAU; g += 0.6 / Math.max(4, r)) {
      if ((Math.sin(g) < 0 ? -1 : 1) !== half) continue;
      // the ring's axis is the blow: it stands across it, squashed along it
      const lx = Math.cos(g) * r * sy, ly = Math.sin(g) * r;
      for (let d = 0; d < w; d += 0.5) {
        const f = (r - d) / Math.max(r, 1);
        p.dot(X + Math.cos(A) * (lx * f + 4) + c * ly * f, Y + Math.sin(A) * (lx * f + 4) + s * ly * f, d < 1 && k < 0.4 ? WHITE : k < 0.6 ? C[5] : C[4], (1 - k) * (half < 0 ? 0.6 : 1));
      }
    }
    if (half > 0) p.glow(X + Math.cos(A) * 4, Y, r + 8, C[4], 0.3 * (1 - k));
  }
}
