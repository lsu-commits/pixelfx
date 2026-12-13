#!/usr/bin/env node
// Export an acted-out effect as video for YouTube editing: crisp nearest-neighbour upscale, hit-stop and shake baked in.
//
//   node tools/youtube.mjs melee/thunder-cleave                  1920x1080 mp4 on the effect's own backdrop
//   node tools/youtube.mjs impacts/power-punch --shorts          1080x1920 for Shorts
//   node tools/youtube.mjs melee/thunder-cleave --green          green screen mp4 (key it out in any editor)
//   node tools/youtube.mjs melee/thunder-cleave --alpha          ProRes 4444 .mov with real transparency (Premiere, Resolve, Final Cut)
//   node tools/youtube.mjs melee/thunder-cleave --fx-only        just the effect, no dummy and no target: overlay it on your own footage
//   --opts JSON (palette, radius...), --slowmo N (play N times slower, for a replay), --loops N, --out DIR
//
// Needs ffmpeg. Output: records/youtube/<category>-<name>[...].mp4|.mov

import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { ROOT, loadEffect, renderAct, renderFrames } from "./lib/fxlib.mjs";

const args = process.argv.slice(2), flags = {}, ids = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (!a.startsWith("--")) ids.push(a);
  else if (["shorts", "green", "alpha", "fx-only"].includes(a.slice(2))) flags[a.slice(2)] = true;
  else flags[a.slice(2)] = args[++i];
}
if (!ids.length) {
  console.error("usage: node tools/youtube.mjs <category/name> [--shorts] [--green] [--alpha] [--fx-only] [--slowmo N] [--opts JSON]");
  process.exit(1);
}
const [W, H] = flags.shorts ? [1080, 1920] : [1920, 1080];
const outDir = flags.out ?? join(ROOT, "records", "youtube");
mkdirSync(outDir, { recursive: true });

for (const id of ids) {
  const fx = await loadEffect(id), options = flags.opts ? JSON.parse(flags.opts) : undefined;
  const clear = flags.green || flags.alpha;
  const r = flags["fx-only"]
    ? renderFrames(fx, { fps: 60, bg: clear ? "none" : undefined, actor: false, options })
    : renderAct(fx, { fps: 60, bg: clear ? "none" : undefined, options, hold: 0.5 });
  const frames = r.frames.map((f) => (flags["fx-only"] ? (clear ? f.clear : f.color) : f.color));
  // the biggest whole-number scale that fits, leaving a margin, so every art pixel is an exact square
  const k = Math.max(1, Math.floor(Math.min((W * 0.9) / r.w, (H * (flags.shorts ? 0.5 : 0.9)) / r.h)));
  const sw = r.w * k, sh = r.h * k, slow = Math.max(1, +(flags.slowmo ?? 1)), loops = Math.max(1, +(flags.loops ?? 1));
  const tag = [flags.shorts && "shorts", flags.green && "green", flags.alpha && "alpha", flags["fx-only"] && "fx", slow > 1 && `slow${slow}x`].filter(Boolean).join("-");
  const file = join(outDir, `${id.replace("/", "-")}${tag ? "-" + tag : ""}.${flags.alpha ? "mov" : "mp4"}`);
  const parts = [];
  for (let l = 0; l < loops; l++) for (const f of frames) parts.push(Buffer.from(f.buffer, f.byteOffset, f.byteLength));
  const padColor = flags.green ? "0x00FF00" : flags.alpha ? "0x00000000" : "0x0c0b10";
  // green: lay the transparent frames over solid green; others: pad round the art
  const up = `scale=${sw}:${sh}:flags=neighbor`; // nearest neighbour, done by ffmpeg
  const vf = flags.green
    ? `color=c=0x00FF00:s=${W}x${H}:r=${60 / slow}[bg];[0:v]format=rgba,${up}[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2:shortest=1,format=yuv420p`
    : `${up},pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:${padColor}${flags.alpha ? ",format=yuva444p10le" : ",format=yuv420p"}`;
  const a = ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${r.w}x${r.h}`, "-r", String(60 / slow), "-i", "-"];
  a.push(flags.green ? "-filter_complex" : "-vf", vf);
  if (flags.alpha) a.push("-c:v", "prores_ks", "-profile:v", "4444", "-pix_fmt", "yuva444p10le");
  else a.push("-c:v", "libx264", "-crf", "12", "-preset", "slow", "-tune", "animation", "-r", "60", "-movflags", "+faststart");
  a.push(file);
  const res = spawnSync("ffmpeg", a, { input: Buffer.concat(parts), maxBuffer: 2 ** 31 });
  if (res.error) throw new Error("ffmpeg not found: install it to export video");
  if (res.status !== 0) throw new Error(`ffmpeg failed: ${res.stderr}`);
  console.log(`${id}  ${frames.length} frames x${k} (${sw}x${sh} in ${W}x${H})${slow > 1 ? `, ${slow}x slow` : ""}  ->  ${file}`);
}
