#!/usr/bin/env node
/* Builds eatout.json (the app's Eating out guide) from the Eat Out Macro Guide Sheet.
   Inputs are readCells results from the Eat Out Macro Guide Sheet, saved as JSON files:
     Items A1:S<last>, Meals A1:O<last>, Restaurants A1:F<last>, and optionally How it works A11:E13.
   Usage: node tools/build-eatout.js items.json meals.json restaurants.json [howitworks.json] > eatout.json
   Any of the first three can be a comma-separated list of reads of the same tab (items1.json,items2.json).
   When an item gets a new name in the Sheet, add "Place|Old name": "New name" to tools/eatout-renamed.json. The guide
   carries that list, and the app moves a starred item to its new name instead of losing it.
   Plain Node, no dependencies. */
'use strict';
const fs = require('fs'), path = require('path');

/* A readCells result as saved by the tool: plain JSON, or a list of {type, text} blocks whose text holds the JSON
   (sometimes after a short notice line). Both are accepted. */
function load(file) {
  const raw = fs.readFileSync(file, 'utf8');
  let j = JSON.parse(raw);
  if (Array.isArray(j)) {
    const text = j.map(b => (b && b.text) || '').join('');
    const at = text.indexOf('{"verdict"') >= 0 ? text.indexOf('{"verdict"') : text.indexOf('{');
    j = JSON.parse(text.slice(at));
  }
  return j;
}
/* A tab can come in several reads (a large Items tab is too big for one): pass them comma-separated, in any order. */
function rowsOf(files) {
  const parts = String(files).split(',').filter(Boolean).map(f => rowsOf1(f));
  const rows = {}; let rev = 0;
  for (const p of parts) { rev = Math.max(rev, p.rev || 0); p.keys.forEach((k, i) => { rows[k] = p.rows[i]; }); }
  const keys = Object.keys(rows).map(Number).sort((a, b) => a - b);
  return {rev, rows: keys.map(k => rows[k])};
}
function rowsOf1(file) {
  const j = load(file);
  const v = j.value || j;                       // a whole tool result, or just its value
  if (!v.rows) throw new Error(file + ': no rows (expected a readCells result)');
  const keys = Object.keys(v.rows).map(Number).sort((a, b) => a - b);
  return {rev: v.revision, keys, rows: keys.map(k => v.rows[k])};
}
const val = c => (c && typeof c === 'object' && 'value' in c) ? c.value : c;          // formula cells
const str = c => { const v = val(c); return v == null ? '' : typeof v === 'object' ? (v.date || v.dateTime || v.markdown || '') : String(v).trim(); };
/* Est. cost is text like "$12-15"; a single price can come back from the Sheet as a currency number, so turn it back into "$N". */
const cost = c => { const v = val(c); return v && typeof v === 'object' && typeof v.number === 'number' ? '$' + v.number : typeof v === 'number' ? '$' + v : str(c); };
const num = c => { const v = val(c); const n = typeof v === 'object' && v ? v.number : v; return n === '' || n == null ? null : Number(n); };

const [itemsF, mealsF, restF, howF] = process.argv.slice(2);
if (!restF) { console.error('Usage: node tools/build-eatout.js items.json meals.json restaurants.json [howitworks.json]'); process.exit(2); }
const I = rowsOf(itemsF), M = rowsOf(mealsF), R = rowsOf(restF);

let targets = {protein: 200, fat: 65};
if (howF) {
  for (const r of rowsOf(howF).rows) if (str(r[0]) === 'Training day') targets = {protein: num(r[2]), fat: num(r[4])};
}

const out = {
  schema: 1,
  updated: new Date().toISOString().slice(0, 10),
  sheetRevision: Math.max(I.rev || 0, M.rev || 0, R.rev || 0),
  targets,
  restaurants: R.rows.slice(1).filter(r => str(r[0])).map(r => ({
    name: str(r[0]), type: str(r[1]), data: str(r[2]), avoid: str(r[3]), tip: str(r[4]), source: str(r[5]),
    /* 3.12.0: Style (Quick eats, Fast casual, Sit-down, Coffee & smoothies) and the meal times it fits (Breakfast, Lunch, Dinner, Snack). */
    style: str(r[6]), when: str(r[7]).split(',').map(w => w.trim()).filter(Boolean)})),
  items: I.rows.slice(1).filter(r => str(r[0])).map(r => ({
    type: str(r[0]), restaurant: str(r[1]), item: str(r[2]), order: str(r[3]),
    kcal: num(r[4]), p: num(r[5]), f: num(r[6]), c: num(r[7]), cost: cost(r[18]),
    data: str(r[10]), source: str(r[11]), notes: str(r[12]),
    checked: str(r[13]) || null, verified: str(r[14]) || 'No', sauce: str(r[15]) || 'Not stated',
    comes: str(r[17]) || ''})),
  meals: M.rows.slice(1).filter(r => str(r[0])).map(r => ({
    restaurant: str(r[0]), rank: str(r[1]), order: str(r[3]),
    kcal: num(r[4]), p: num(r[5]), f: num(r[6]), c: num(r[7]), cost: cost(r[13]),
    data: str(r[10]), notes: str(r[11]), how: str(r[14])}))
};
const RENAMED = JSON.parse(fs.readFileSync(path.join(__dirname, 'eatout-renamed.json'), 'utf8'));
const have = new Set(out.items.map(x => x.restaurant + '|' + x.item));
out.renamed = {};
for (const [k, v] of Object.entries(RENAMED)) if (!have.has(k)) out.renamed[k] = v;   // the old name is really gone
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
