/* Builds home.json from tools/home-src.js: sums each recipe's ingredients by weight and divides by servings.
   Usage: node tools/build-home.js > home.json */
const {U, ITEMS, RECIPES} = require('./home-src.js');
const SEASON = require('./home-season.json');  // spices and condiments with amounts, by recipe name; counted as 0
for (const x of RECIPES) if (!SEASON[x.name]) throw new Error('No seasonings entry in home-season.json for ' + x.name);
for (const k of Object.keys(SEASON)) if (!RECIPES.some(x => x.name === k)) throw new Error('home-season.json names an unknown recipe: ' + k);
const PLAN = require('./home-plan.json');   // the two-week family dinner plan, plates and macros as written there
const r1 = v => Math.round(v * 2) / 2;            // nearest 0.5 g
const sum = parts => {
  const t = {kcal: 0, p: 0, f: 0, c: 0};
  for (const [k, g] of parts) {
    const u = U[k]; if (!u) throw new Error('Unknown ingredient ' + k);
    t.kcal += u[1] * g / 100; t.p += u[2] * g / 100; t.f += u[3] * g / 100; t.c += u[4] * g / 100;
  }
  return t;
};
const per = (t, n) => ({kcal: Math.round(t.kcal / n / 5) * 5, p: r1(t.p / n), f: r1(t.f / n), c: r1(t.c / n)});
const ing = (parts, n = 1) => parts.filter(([k]) => k !== 'spices').map(([k, g]) => ({name: U[k][0], g, mine: Math.round(g / n)}));
const num = s => parseFloat(String(s).replace(/[^0-9.]/g, ''));
const out = {
  schema: 1, updated: new Date().toISOString().slice(0, 10),
  source: 'USDA reference values per 100 g, summed by weight. Packaged foods vary by brand: check your label.',
  /* macros = numbers copied from a product label (label says whose); fib = fiber and sugar alcohol inside the carbs */
  items: ITEMS.map(x => ({kind: 'item', name: x.name, cat: x.cat, store: x.store, how: x.how,
    ...(x.macros ? {kcal: x.macros[0], p: x.macros[1], f: x.macros[2], c: x.macros[3]} : per(sum(x.parts), 1)),
    ...(x.label ? {label: x.label} : {}), ...(x.fib ? {fib: x.fib} : {}), ingredients: x.parts ? ing(x.parts) : []})),
  recipes: RECIPES.map(x => ({kind: 'recipe', name: x.name, cat: x.cat, gear: x.gear, time: x.time, serves: x.serves,
    ...per(sum(x.parts), x.serves), batch: per(sum(x.parts), 1), ingredients: ing(x.parts, x.serves), season: SEASON[x.name], steps: x.steps, family: x.family || '', mine: x.mine || ''}))
    .concat(PLAN.map(p => {
      const plates = p.mac.map(r => ({who: r[0], kcal: num(r[1]), p: num(r[2]), f: num(r[3]), c: num(r[4])})), you = plates[0];
      return {kind: 'plan', name: p.title, cat: 'Your 2-week plan', gear: p.gear, time: p.time, kcal: you.kcal, p: you.p, f: you.f, c: you.c,
        plates, who: p.plates, shares: p.shares, household: p.ing.map(([n, a]) => ({name: n, amount: a})), also: p.also,
        steps: p.steps, notes: p.notes.concat(p.lighter ? [p.lighter] : []), meta: p.meta};
    }))
};
process.stdout.write(JSON.stringify(out, null, 1) + '\n');
