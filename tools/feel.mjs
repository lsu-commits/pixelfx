#!/usr/bin/env node
// Game-feel timing check: wind-up, hit-stop, shake and knockback in an effect's act. It runs alongside tools/check.mjs.
// check.mjs only warns when a freeze passes 0.3 s. This one checks the ranges where a hit still feels punchy instead of laggy.
//
//   node tools/feel.mjs melee/thunder-cleave impacts/power-punch
//   node tools/feel.mjs melee --json            machine-readable, e.g. to feed a Roblox or Unity hit system
//
// Rules (seconds unless said; tuned against the library's own acts):
//   freeze  0.03..0.20 per hit. Past 0.20 it starts to read as a dropped frame; past 0.30 it is a stall (FAIL).
//   shake   must outlast the freeze (shake >= freeze), or the screen sits dead still while frozen = "lag".
//   amp     1..4 px at pixel scale; above 4 the picture tears.
//   push    > 0 so the target reacts (knockback); a freeze with no reaction looks like a hitch.
//   lead    act start to first hit >= 0.15 and >= the freeze: anticipation should be longer than the pause it pays off.
//   budget  total freeze in any 0.5 s window <= 0.30, and <= 25 % of the whole act.

import { resolveIds, loadEffect } from "./lib/fxlib.mjs";
import { actTiming } from "../src/core/index.js";

const args = process.argv.slice(2), json = args.includes("--json"), ids = resolveIds(args.filter((a) => !a.startsWith("--")));
const out = [];
let fails = 0;
const f60 = (s) => Math.round(s * 60);

for (const id of ids) {
  const { mod, meta } = await loadEffect(id);
  const a = actTiming(mod);
  if (!a || !a.hits.length) continue;
  const errs = [], warns = [], hits = a.hits;
  for (const h of hits) {
    const at = `hit @${h.t}s`;
    if (h.freeze > 0.3) errs.push(`${at}: freeze ${h.freeze}s is a stall (> 0.30)`);
    else if (h.freeze > 0.2) warns.push(`${at}: freeze ${h.freeze}s (${f60(h.freeze)}f@60) may read as lag (> 0.20)`);
    else if (h.freeze > 0 && h.freeze < 0.03) warns.push(`${at}: freeze ${h.freeze}s is too short to register (< 0.03)`);
    // micro-stops (< 0.06 s, quick jabs and flurries) don't need a shake; real hit-stops do
    if (h.freeze >= 0.06 && h.shake < h.freeze) errs.push(`${at}: shake ${h.shake}s ends before the freeze ${h.freeze}s: the frame sits dead still`);
    if (h.amp > 4) warns.push(`${at}: shake amp ${h.amp}px tears the picture (> 4)`);
    if (h.freeze >= 0.06 && h.amp <= 0) warns.push(`${at}: a freeze with no shake`);
    // push may be negative (pulled towards the caster, a launcher); 0 is fine for a ground hit with no target
    if (h.freeze >= 0.08 && !h.push) warns.push(`${at}: heavy freeze with no knockback: fine on a ground hit, a hitch on a body hit`);
  }
  const maxFreeze = Math.max(...hits.map((h) => h.freeze));
  // anticipation: from the start of the act to the first contact (a cast can wind up inside the effect itself)
  const lead = a.windup + hits[0].t;
  if (lead < 0.15) warns.push(`anticipation ${lead.toFixed(2)}s before the first hit is short (< 0.15)`);
  if (lead < maxFreeze) errs.push(`anticipation ${lead.toFixed(2)}s is shorter than the freeze ${maxFreeze}s`);
  for (const h of hits) {
    const win = hits.filter((q) => q.t >= h.t && q.t < h.t + 0.5).reduce((s, q) => s + q.freeze, 0);
    if (win > 0.3) { errs.push(`freezes add up to ${win.toFixed(2)}s inside 0.5s from ${h.t}s: combos stutter`); break; }
  }
  const total = hits.reduce((s, h) => s + h.freeze, 0), length = a.windup + meta.duration + a.recovery + total, ratio = total / length;
  if (ratio > 0.25) errs.push(`frozen ${(ratio * 100).toFixed(0)}% of the act (> 25%)`);
  // a single score: 100 is the sweet spot, the freeze near 0.10..0.15 with shake covering it and a real push
  const ideal = (h) => 100 - Math.min(60, Math.abs(h.freeze - 0.125) * 400) - (h.shake >= h.freeze ? 0 : 25) - (h.push ? 0 : 10);
  // judged on the heaviest hit (the one players feel), clamped 0..100
  const main = hits.reduce((m, h) => (h.freeze > m.freeze ? h : m), hits[0]);
  const score = Math.max(0, Math.min(100, Math.round(ideal(main) - errs.length * 20 - warns.length * 5)));
  if (errs.length) fails++;
  out.push({ id, score, windup: +a.windup.toFixed(3), recovery: +a.recovery.toFixed(3), frozenRatio: +ratio.toFixed(3), hits, errs, warns });
}

if (json) console.log(JSON.stringify(out, null, 1));
else {
  for (const r of out) {
    console.log(`${r.errs.length ? "FAIL" : r.warns.length ? "warn" : "ok  "}  ${r.id}   feel ${r.score}/100   wind-up ${r.windup}s  recovery ${r.recovery}s  frozen ${(r.frozenRatio * 100).toFixed(1)}%`);
    for (const h of r.hits) console.log(`        hit @${h.t}s  freeze ${h.freeze}s (${f60(h.freeze)}f@60 / ${Math.round(h.freeze * 30)}f@30)  shake ${h.shake}s x ${h.amp}px  push ${h.push}${h.skin ? "  skin " + h.skin : ""}`);
    for (const e of r.errs) console.log("      ✗ " + e);
    for (const w of r.warns) console.log("      ! " + w);
  }
  console.log(`\n${out.length} acts: ${out.length - fails} pass, ${fails} fail`);
}
process.exit(fails ? 1 : 0);
