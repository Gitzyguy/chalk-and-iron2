#!/usr/bin/env node
/* Checks eatout.json before it is published. Exits 1 and lists every problem if any check fails.
   Usage: node tools/check-eatout.js [eatout.json] [--base published.json] [--closed "Place A,Place B"]
   With --base (the eatout.json now on main), it also fails if the new file is built from an older Sheet
   revision or drops a restaurant, item or meal that is published, so a stale build can never undo newer data.
   --closed names the places moved to the Sheet's Closed places tab: only those may leave the published guide.
   Plain Node, no dependencies. */
'use strict';
const fs = require('fs');
const args = process.argv.slice(2), bi = args.indexOf('--base');
const baseFile = bi >= 0 ? args[bi + 1] : null;
if (bi >= 0) args.splice(bi, 2);
const ci = args.indexOf('--closed'), closed = new Set(ci >= 0 ? String(args[ci + 1] || '').split(',').map(x => x.trim()).filter(Boolean) : []);
if (ci >= 0) args.splice(ci, 2);
const file = args[0] || 'eatout.json';
const raw = fs.readFileSync(file, 'utf8');
const d = JSON.parse(raw);
const STYLES = ['Quick eats', 'Fast casual', 'Sit-down', 'Coffee & smoothies'], WHEN = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const TYPES = ['Breakfast', 'Mexican', 'Bowls', 'Chicken', 'Burgers & sandwiches', 'Salads', 'Asian', 'Grill plates', 'Italian', 'Pizza', 'Sides, add-ons & drinks'];
const LABELS = ['Official', 'Third-party', 'Estimate', 'Mixed'];
const SAUCE = ['Yes', 'No', 'None', 'Not stated'];
const bad = [];
const isNum = v => typeof v === 'number' && isFinite(v) && v >= 0;

if (d.schema !== 1) bad.push('schema must be 1');
if (!/^\d{4}-\d{2}-\d{2}$/.test(d.updated || '')) bad.push('updated must be YYYY-MM-DD');
if (!d.targets || !isNum(d.targets.protein) || !isNum(d.targets.fat)) bad.push('targets.protein and targets.fat must be numbers');
for (const k of ['restaurants', 'items', 'meals']) if (!Array.isArray(d[k]) || !d[k].length) bad.push(k + ' must be a non-empty list');
if (/[\u2013\u2014]/.test(raw)) bad.push('contains an en or em dash');

const names = new Set((d.restaurants || []).map(r => r.name));
(d.restaurants || []).forEach((r, i) => {
  if (!r.name) bad.push(`restaurant ${i + 1}: no name`);
  if (!['Usual', 'Fast food'].includes(r.type)) bad.push(`${r.name}: type "${r.type}"`);
  if (r.style && !STYLES.includes(r.style)) bad.push(`${r.name}: style "${r.style}" (use ${STYLES.join(', ')})`);
  for (const w of r.when || []) if (!WHEN.includes(w)) bad.push(`${r.name}: meal time "${w}" (use ${WHEN.join(', ')})`);
  if (!/^https:\/\//.test(r.source || '')) bad.push(`${r.name}: source must be an https link`);
});
/* Est. cost: "$12-15" or "$4", a Dallas-area estimate before tax and tip. Blank is allowed. */
const costOk = (x, where) => { if (x.cost && !/^\$\d+(-\d+)?$/.test(x.cost)) bad.push(`${where}: cost "${x.cost}" (use $12-15 or $4)`); };
const macros = (x, where) => {
  for (const k of ['kcal', 'p', 'f', 'c']) if (!isNum(x[k])) bad.push(`${where}: ${k} is not a number`);
  if (isNum(x.kcal) && isNum(x.p) && isNum(x.f) && isNum(x.c) && x.kcal > 0) {
    const calc = 4 * x.p + 4 * x.c + 9 * x.f, off = Math.abs(calc - x.kcal);
    if (off > 40 && off > 0.12 * x.kcal && !/4P\+4C\+9F/.test(x.notes || '')) bad.push(`${where}: ${x.kcal} kcal but macros give ${Math.round(calc)}`);
  }
};
(d.items || []).forEach((x, i) => {
  const w = `item ${i + 2} (${x.restaurant} | ${x.item})`;
  if (!x.item) bad.push(`${w}: no name`);
  if (!names.has(x.restaurant)) bad.push(`${w}: restaurant not in restaurants`);
  if (!TYPES.includes(x.type)) bad.push(`${w}: meal type "${x.type}"`);
  if (!LABELS.includes(x.data)) bad.push(`${w}: data label "${x.data}"`);
  if (!SAUCE.includes(x.sauce)) bad.push(`${w}: sauce "${x.sauce}"`);
  if (!['Yes', 'No'].includes(x.verified)) bad.push(`${w}: verified "${x.verified}"`);
  if (x.checked != null && !/^\d{4}-\d{2}-\d{2}$/.test(x.checked)) bad.push(`${w}: checked "${x.checked}"`);
  if (!/^https:\/\//.test(x.source || '')) bad.push(`${w}: source must be an https link`);
  macros(x, w); costOk(x, w);
});
(d.meals || []).forEach((x, i) => {
  const w = `meal ${i + 2} (${x.restaurant})`;
  if (!names.has(x.restaurant)) bad.push(`${w}: restaurant not in restaurants`);
  if (!x.order) bad.push(`${w}: no order text`);
  macros(x, w); costOk(x, w);
});

const itemKeys = new Set((d.items || []).map(x => x.restaurant + '|' + x.item)), ren = d.renamed || {};
for (const [k, v] of Object.entries(ren)) { let to = k.split('|')[0] + '|' + v; for (let i = 0; i < 5 && !itemKeys.has(to) && ren[to]; i++) to = k.split('|')[0] + '|' + ren[to]; if (names.has(k.split('|')[0]) && !itemKeys.has(to)) bad.push(`renamed: ${k} points to "${v}", which is not in the guide`); }
const twice = {};
(d.items || []).forEach(x => { const k = x.restaurant + ' | ' + x.item; if (twice[k]) bad.push(`items: two rows named ${k}`); twice[k] = 1; });

const rk = {};
(d.meals || []).forEach(m => { const k = m.restaurant + ' rank ' + m.rank; if (rk[k]) bad.push(`meals: two meals for ${k}`); rk[k] = 1; });
for (const r of d.restaurants || []) if (!(d.items || []).some(x => x.restaurant === r.name)) bad.push(`${r.name}: no items`);

const noStyle = (d.restaurants || []).filter(r => !r.style || !(r.when || []).length).map(r => r.name);
if (noStyle.length) console.warn(`Warning: ${noStyle.length} place(s) have no Style or Meals (columns G and H); the app guesses from Type:\n- ` + noStyle.join('\n- '));
const noCost = (d.items || []).concat(d.meals || []).filter(x => !x.cost).map(x => `${x.restaurant} | ${x.item || x.order}`);
if (noCost.length) console.warn(`Warning: ${noCost.length} item(s) or meal(s) have no Est. cost:\n- ` + noCost.join('\n- '));
const thin = (d.items || []).filter(x => (x.order || '').length < 25).map(x => `${x.restaurant} | ${x.item}`);
if (thin.length) console.warn(`Warning: ${thin.length} item(s) have short How to order text (under 25 characters):\n- ` + thin.join('\n- '));

if (baseFile) {
  const b = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
  if ((d.sheetRevision || 0) < (b.sheetRevision || 0)) bad.push(`built from Sheet revision ${d.sheetRevision}, older than the published ${b.sheetRevision}`);
  const key = x => x.restaurant + ' | ' + (x.item || 'meal ' + x.rank + ': ' + x.order);
  const have = new Set([...(d.items || []), ...(d.meals || [])].map(key)), names = new Set((d.restaurants || []).map(r => r.name));
  for (const r of b.restaurants || []) if (!names.has(r.name) && !closed.has(r.name)) bad.push(`drops published restaurant ${r.name} (if it closed, name it with --closed)`);
  for (const c of closed) if (names.has(c)) bad.push(`${c} is named as closed but is still in the guide`);
  const gone = [...(b.items || []), ...(b.meals || [])].filter(x => !closed.has(x.restaurant) && !(x.item && ren[x.restaurant + '|' + x.item])).map(key).filter(k => !have.has(k));
  if (gone.length) console.warn(`Warning: ${gone.length} published item(s) or meal(s) are not in the new file (renamed or removed in the Sheet?):\n- ` + gone.join('\n- '));
}

if (bad.length) { console.error(bad.length + ' problem(s) in ' + file + ':\n- ' + bad.join('\n- ')); process.exit(1); }
console.log(`OK: ${d.items.length} items, ${d.meals.length} meals, ${d.restaurants.length} restaurants, updated ${d.updated}, sheet revision ${d.sheetRevision}`);
