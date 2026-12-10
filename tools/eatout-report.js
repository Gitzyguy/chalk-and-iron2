#!/usr/bin/env node
/* Report on eatout.json: gaps to fill in the next guide update (places with no tested meals or one item,
   missing costs, stale checks) and the leanest and best-value picks. Not a pass or fail check; see check-eatout.js.
   Usage: node tools/eatout-report.js [eatout.json]
   Plain Node, no dependencies. */
'use strict';
const d = JSON.parse(require('fs').readFileSync(process.argv[2] || 'eatout.json', 'utf8'));
const out = (t, xs) => { if (xs.length) console.log(`\n## ${t} (${xs.length})\n- ` + xs.slice(0, 25).join('\n- ')); };
const R = d.restaurants.map(r => r.name);
const byR = n => d.items.filter(x => x.restaurant === n);
const mealsR = n => d.meals.filter(x => x.restaurant === n);
const ratio = x => x.kcal ? x.p / x.kcal * 100 : 0;
out('Restaurants with no tested meals', R.filter(n => !mealsR(n).length));
out('Restaurants with fewer than 2 items', R.filter(n => byR(n).length < 2).map(n => `${n}: ${byR(n).length}`));
out('Items without cost', d.items.filter(x => !x.cost).map(x => x.restaurant + ' | ' + x.item));
out('Meals without cost', d.meals.filter(x => !x.cost).map(x => x.restaurant + ' | ' + x.order));
const dup = {}; d.items.forEach(x => { const k = x.restaurant + '|' + x.item.toLowerCase(); dup[k] = (dup[k] || 0) + 1; });
out('Duplicate items', Object.entries(dup).filter(([, n]) => n > 1).map(([k]) => k));
out('Meals with rank not 1-3 or Extra', d.meals.filter(m => !/^(1|2|3|Extra)$/.test(m.rank)).map(m => m.restaurant + ' rank ' + m.rank));
const rk = {}; d.meals.forEach(m => { const k = m.restaurant + '#' + m.rank; rk[k] = (rk[k] || 0) + 1; });
out('Duplicate meal ranks', Object.entries(rk).filter(([, n]) => n > 1).map(([k]) => k));
out('Main items under 20 g protein (not sides)', d.items.filter(x => x.type !== 'Sides, add-ons & drinks' && x.p < 20).map(x => `${x.restaurant} | ${x.item}: ${x.p} g`));
out('Meals under 30 g protein', d.meals.filter(m => m.p < 30).map(m => `${m.restaurant} #${m.rank}: ${m.p} g, ${m.kcal} kcal`));
out('Meals over 32.5 g fat (half the day)', d.meals.filter(m => m.f > 32.5).map(m => `${m.restaurant} #${m.rank}: ${m.f} g`));
const old = d.items.filter(x => x.checked && x.checked < '2026-06-01');
out('Items checked before June 2026', old.map(x => x.restaurant + ' | ' + x.item + ' ' + x.checked));
out('Items never checked', d.items.filter(x => !x.checked).map(x => x.restaurant + ' | ' + x.item));
const dataMix = {}; d.items.forEach(x => dataMix[x.data] = (dataMix[x.data] || 0) + 1); console.log('\nData labels:', dataMix);
const types = {}; d.items.forEach(x => types[x.type] = (types[x.type] || 0) + 1); console.log('Meal types:', types);
console.log('Restaurant types:', d.restaurants.reduce((a, r) => (a[r.type] = (a[r.type] || 0) + 1, a), {}));
out('Restaurant names with odd characters', R.filter(n => /[^\w\s'.&!-]/.test(n)));
out('Order text very long (over 220 chars)', d.items.filter(x => (x.order || '').length > 220).map(x => x.restaurant + ' | ' + x.item + ': ' + x.order.length));
out('Top 10 lean mains', d.items.filter(x => x.type !== 'Sides, add-ons & drinks').sort((a, b) => ratio(b) - ratio(a)).slice(0, 10).map(x => `${x.restaurant} | ${x.item} ${ratio(x).toFixed(1)} ${x.cost}`));
out('Best meal per $ of protein (g protein per $ mid)', d.meals.map(m => { const mm = /^\$(\d+)(?:-(\d+))?$/.exec(m.cost || ''); const mid = mm ? (+mm[1] + +(mm[2] || mm[1])) / 2 : null; return [m, mid ? m.p / mid : 0]; }).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([m, v]) => `${m.restaurant} #${m.rank}: ${v.toFixed(1)} g/$ (${m.p} g, ${m.cost})`));
