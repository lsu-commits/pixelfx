// Custom effect. The crescent, trace and glint recipe comes through ./_lib.js, adapted from Sprite Fusion's
// open-source slash (https://www.spritefusion.com/pixel-art-vfx/slash), MIT License, Copyright (c) 2026 Hugo Duprez.
import { Particles, Lights, P, Rng, fit, sparkle, flare, bolt, forks, clamp, ease, WHITE, READY, TAU } from "../../core/index.js";
import { swing, slash, slashEnd, shavings } from "./_lib.js";

export const meta = {
  name: "Thunder cleave",
  desc: "A held wind-up, then a wide electric crescent snaps down: two white hero frames, a forked bolt grounds at the target, sparks spray along the blow.",
  tags: ["melee", "slash", "sword", "lightning", "electric", "heavy", "combat", "directional", "one-shot", "custom"],
  size: [176, 112],
  origin: [48, 96],
  duration: 0.9,
  loop: false,
  fps: 30,
  bg: "ground",
  actor: 2,
  options: {
    // main ramp, dark to bright: the crescent, the bolt and the light all come from it
    palette: ["#0a0f2e", "#172a78", "#2550d0", "#3f8cff", "#7cc8ff", "#c8f0ff", "#ffffff"],
    sparks: ["#ffffff", "#c8f0ff", "#7cc8ff", "#3f8cff"],
    radius: 46, // size of the swing circle, px (32 tight .. 64 huge)
    arc: 190, // how far the blade sweeps, degrees (110 a flick .. 230 a full cleave)
    tilt: 22, // the swing plane's tilt, degrees (0 level, 45 steep overhead chop)
    bolts: 3, // forks of lightning off the impact
    seed: 11,
  },
};

const STANCE = { ...READY, weapon: "sword", fx: 12, fy: -21, sa: -0.85 };
// the wind-up goes the opposite way to the blow: back, up, weight on the back foot
const COCK = { ...STANCE, x: -9, crouch: 5, lean: -5, fx: -8, fy: -36, sa: -2.7, bx: 9, by: -25, armsFront: true, ffx: 9, fbx: -9 };
const CUT = { ...STANCE, x: 1, crouch: 2, lean: 4, fx: 17, fy: -36, sa: -1.4, bx: -7, by: -24, ffx: 12, fbx: -10, ghost: 1 };
const DOWN = { ...STANCE, x: 4, crouch: 6, lean: 6, fx: 21, fy: -19, sa: 0.7, bx: -9, by: -24, ffx: 14, fbx: -10, toeB: true };

const HIT = 0.06; // the edge reaches the target: freeze here
export const act = {
  target: { x: 62 },
  poses: [
    [-0.62, { ...STANCE, x: -8 }],
    [-0.34, COCK],
    [-0.1, { ...COCK, crouch: 6, lean: -6 }], // a held beat at the top: that's the anticipation
    [0, CUT, "snap"],
    [HIT, DOWN, "snap"],
    [0.36, { ...DOWN, x: 5, crouch: 7 }], // follow-through overshoots and sinks
    [0.62, { ...STANCE, x: 2, crouch: 3, fx: 15, fy: -21, sa: 0.1, bx: -5, by: -21, ffx: 9, fbx: -7 }],
    [0.92, { ...STANCE, x: -8 }],
  ],
  // 0.14 s freeze on contact, a heavier shake than a plain slash, the target knocked back and shocked
  hits: [{ t: HIT, stop: 0.14, shake: 0.22, amp: 3, push: 4, straw: 22, skin: "shock", shiver: 0.25 }],
  dust: [{ t: HIT, x: 18, n: 8, dir: 1 }, { t: HIT, x: -12, n: 5, dir: -1 }],
};

export function create(o) {
  const C = fit(o.palette, 7), Rg = new Rng(o.seed), floor = () => 0;
  const ps = new Particles({ rng: Rg, ground: floor, sparks: o.sparks }), lights = new Lights();
  const R0 = clamp(o.radius, 24, 72), span = clamp(o.arc, 60, 260) * (Math.PI / 180), rot = -clamp(o.tilt, -20, 60) * (Math.PI / 180);
  // the swing circles his chest and ends down in front, where the target stands
  const W = 8 + R0 * 0.12, A1 = 0.95;
  const main = swing({ cx: 6, cy: -26, R: R0, sy: 0.6, rot, a0: A1 - span, dir: 1, span, W, t0: 0, sweep: HIT, hold: 0.07, trail: 0.26, ramp: C });
  const echo = { ...main, R: R0 * 0.78, W: W * 0.4, t0: 0.018, hold: 0.04, trail: 0.2, ramp: C.slice(0, 6) };
  const end = slashEnd(main), X = end.x, Y = end.y, th = Math.atan2(end.dy, end.dx);
  // the bolt: from the contact point down and forward into the floor, with forks; re-drawn a few times so it flickers
  const strikes = [0, 1, 2].map(() => {
    const fx = X + Rg.range(8, 18), path = bolt(Rg, X, Y, fx, 0, { jag: 0.28, depth: 5 });
    return { path, forks: forks(Rg, path, { count: Math.round(o.bolts), len: 16, spread: 1 }) };
  });
  let t = 0, hit = false;
  return {
    update(dt) {
      t += dt;
      // static crawls up the blade during the swing
      if (t < HIT && Rg.chance(0.8)) {
        const [x, y] = [end.x + Rg.range(-6, 6), end.y + Rg.range(-6, 6)];
        ps.spawn(P.STREAK, x, y, Rg.range(-40, 40), Rg.range(-40, 40), 0.08, C[5]);
      }
      if (!hit && t >= HIT) {
        hit = true;
        lights.add(X, Y, 22, WHITE, 0.9, 0.09);
        lights.add(X, Y, 48, C[3], 0.55, 0.55);
        lights.add(X + 14, -2, 40, C[4], 0.35, 0.5); // the floor catches it
        // sparks spray along the blow, a few kick back
        for (let i = 0; i < 22; i++) {
          const a = th + Rg.range(-0.7, 0.7) - 0.2, sp = Rg.range(160, 380);
          ps.spawn(P.SPARK, X, Y, Math.cos(a) * sp, Math.sin(a) * sp - 40, Rg.range(0.15, 0.42));
        }
        for (let i = 0; i < 6; i++) {
          const a = th + Math.PI + Rg.range(-0.5, 0.5), sp = Rg.range(80, 160);
          ps.spawn(P.SPARK, X, Y, Math.cos(a) * sp, Math.sin(a) * sp - 60, Rg.range(0.12, 0.25));
        }
        shavings(ps, Rg, main, 14, [C[4], C[5]]);
        for (let i = 0; i < 6; i++) ps.spawn(P.STAR, X + Rg.range(-16, 16), Y + Rg.range(-12, 10), 0, -5, Rg.range(0.2, 0.45), Rg.chance(0.5) ? C[5] : WHITE, Rg.range(1, 2.2), Rg.range(0.04, 0.2));
        for (let i = 0; i < 5; i++) ps.spawn(P.VAPOUR, X + 14 + Rg.range(-10, 10), -Rg.range(1, 5), Rg.range(-30, 30), -Rg.range(5, 18), Rg.range(0.5, 0.8), C[2], Rg.range(3, 5));
      }
      ps.update(dt);
      lights.update(dt);
    },
    draw(p) {
      const q = t - HIT;
      // two white hero frames on contact
      main.hot = echo.hot = q >= 0 && q < 0.066 ? 1 : 0;
      slash(p, echo, t);
      slash(p, main, t);
      // the glint at the edge as it arrives
      const g = t - HIT * 0.6;
      if (g > 0 && g < 0.2) sparkle(p, end.x, end.y, 8 * ease.outBack(Math.min(1, g / 0.05)) * (1 - g / 0.2), C[5], C[3], 0.55);
      // the bolt flickers between takes for 0.2 s, thinning and cooling
      if (q >= 0 && q < 0.22) {
        const k = q / 0.22, s = strikes[Math.floor(q / 0.045) % strikes.length], c = k < 0.3 ? WHITE : k < 0.65 ? C[5] : C[4];
        if (k < 0.5) for (let dx = -1; dx <= 1; dx += 2) p.polyline(s.path.map(([x, y]) => [x + dx * 0.5, y]), C[3], 0.6);
        p.polyline(s.path, c);
        for (const f of s.forks) p.polyline(f, k < 0.5 ? C[5] : C[3], 1 - k);
        for (let i = 0; i < s.path.length; i += 3) p.glow(s.path[i][0], s.path[i][1], 10, C[4], 0.35 * (1 - k));
        // a scorch star where it grounds
        const [bx] = s.path[s.path.length - 1];
        p.glow(bx, -1, 24, C[4], 0.5 * (1 - k));
        sparkle(p, bx, -1, 6 * (1 - k), WHITE, C[4], 0.6);
      }
      if (q >= 0 && q < 0.3) {
        const k = q / 0.3;
        flare(p, X, Y, 26 * Math.pow(1 - k, 1.3), 1 - k, C);
        p.glow(X, Y, 40, C[4], 0.4 * (1 - k));
      }
      // the edge carries light while it moves
      if (t > 0 && t < 0.26) {
        const e = slashEnd({ ...main, span: main.span * ease.outExpo(clamp(t / main.sweep)) });
        p.glow(e.x, e.y, 34, C[3], 0.5 * (1 - t / 0.26));
      }
      ps.draw(p);
      lights.draw(p);
    },
  };
}
