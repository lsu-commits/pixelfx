#!/usr/bin/env node
// Export an effect for Roblox: a sprite sheet that fits Roblox's 1024 x 1024 image limit, plus a Luau ModuleScript
// holding its frame grid and its game-feel timing (wind-up, hit-stop, shake, knockback) for roblox/HitFeel.luau.
//
//   node tools/roblox.mjs melee/thunder-cleave                 the effect alone (your own Roblox character acts it out)
//   node tools/roblox.mjs impacts/power-punch --act            the whole act baked in: dummy, target and all (cutscenes, thumbnails)
//   node tools/roblox.mjs melee/thunder-cleave --name FireCleave --opts '{"palette":["#2a0c10","#a3241a","#ff8a2a","#fff0a0","#ffffff"]}'
//
// Writes roblox/out/<Name>.png and roblox/out/<Name>.luau. Upload the PNG (Creator Hub > Decals/Images), paste its
// rbxassetid into the module's `image`, and play it with roblox/SpriteFlipbook.luau.

import { join } from "node:path";
import { ROOT, loadEffect, renderFrames, renderAct, canvas, save } from "./lib/fxlib.mjs";
import { actTiming } from "../src/core/index.js";

const args = process.argv.slice(2), flags = {}, ids = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (!a.startsWith("--")) ids.push(a);
  else if (a === "--act") flags.act = true;
  else flags[a.slice(2)] = args[++i];
}
if (!ids.length) {
  console.error("usage: node tools/roblox.mjs <category/name>... [--act] [--name Name] [--opts JSON] [--fps N] [--out DIR]");
  process.exit(1);
}
const LIMIT = 1024, outDir = flags.out ?? join(ROOT, "roblox", "out");
const pascal = (s) => s.replace(/(^|[-_/\s])(\w)/g, (_, __, c) => c.toUpperCase());

for (const id of ids) {
  const fx = await loadEffect(id), options = flags.opts ? JSON.parse(flags.opts) : undefined;
  const fps = flags.fps ? +flags.fps : flags.act ? 30 : fx.meta.fps;
  const r = flags.act ? renderAct(fx, { fps, bg: "none", hold: 0.1, options }) : renderFrames(fx, { fps, bg: "none", options });
  let frames = r.frames.map((f) => (flags.act ? f.color : f.clear)), step = 1;
  const { w, h } = r;
  if (w > LIMIT || h > LIMIT) throw new Error(`${id}: one frame is ${w}x${h}, over Roblox's ${LIMIT}px`);
  // fit the grid inside 1024 x 1024: drop every other frame (halving the fps) until it does
  const fits = (n) => {
    const perRow = Math.floor(LIMIT / w), rows = Math.ceil(n / perRow);
    return rows * h <= LIMIT ? { cols: Math.min(n, perRow), rows } : null;
  };
  let grid;
  while (!(grid = fits(Math.ceil(frames.length / step)))) step++;
  frames = frames.filter((_, i) => i % step === 0);
  const outFps = fps / step;
  const img = canvas(grid.cols * w, grid.rows * h, [0, 0, 0, 0]);
  // copy, don't blend: cells never overlap and Roblox wants straight (not premultiplied) alpha
  frames.forEach((f, i) => {
    const X = (i % grid.cols) * w, Y = Math.floor(i / grid.cols) * h;
    for (let y = 0; y < h; y++) img.data.set(f.subarray(y * w * 4, (y + 1) * w * 4), ((Y + y) * img.w + X) * 4);
  });

  const name = flags.name ?? pascal(id.split("/")[1]) + (flags.act ? "Act" : "");
  const timing = actTiming(fx.mod);
  const pivot = flags.act ? r.pivot : fx.meta.origin;
  // in act mode the frames already contain the freeze, so the game must not freeze the sprite again
  const hits = (timing?.hits ?? []).map((q) => `\t\t{ t = ${q.t}, freeze = ${q.freeze}, shake = ${q.shake}, amp = ${q.amp}, push = ${q.push}${q.skin ? `, skin = "${q.skin}"` : ""} },`).join("\n");
  const lua = `-- ${fx.meta.name} (${id}), exported by pixelfx tools/roblox.mjs. Do not edit by hand: re-export instead.
-- ${fx.meta.desc}
return {
\timage = "rbxassetid://0", -- TODO: upload ${name}.png and paste its asset id here
\tsheetSize = Vector2.new(${img.w}, ${img.h}),
\tframeSize = Vector2.new(${w}, ${h}),
\tcolumns = ${grid.cols},
\tframes = ${frames.length},
\tfps = ${+outFps.toFixed(3)},
\tloop = ${!!fx.meta.loop},
\tpivot = Vector2.new(${pivot[0]}, ${pivot[1]}), -- the effect's anchor (feet / point of impact) inside one frame, px
\tbakedAct = ${!!flags.act}, -- true: wind-up, freeze and knockback are already in the frames
\t-- game feel, in seconds of effect time (t = 0 is the effect's first frame; wind-up starts before it)
\twindup = ${timing ? +timing.windup.toFixed(3) : 0},
\trecovery = ${timing ? +timing.recovery.toFixed(3) : 0},
\thits = {
${hits}
\t},
}
`;
  save(join(outDir, `${name}.png`), img.png());
  save(join(outDir, `${name}.luau`), lua);
  console.log(`${id}  ${frames.length} frames${step > 1 ? ` (every ${step}th, ${outFps} fps)` : ""} of ${w}x${h} in ${grid.cols}x${grid.rows}  ->  ${img.w}x${img.h}  ${join(outDir, name)}.png/.luau`);
}
