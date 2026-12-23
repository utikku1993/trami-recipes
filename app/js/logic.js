// Pure functions: no DOM, no storage. Everything here is unit tested.
export const APP_VERSION = 4; // set by tools/export.py; must match sw.js
export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const BUDGET = 1000;
export const PROTEIN = 120;
// With dessert on, the three meals come from the lighter recipes so the whole day still fits the budget.
export const LIGHT = { breakfast: 225, lunch: 338, dinner: 337 };
export const PLACES = ['continent', 'region', 'country', 'state'];
export const STYLES = [['', 'Any food'], ['Kashmiri', 'Kashmiri'], ['Indian', 'Indian'], ['Mexican', 'Mexican'], ['World', 'Not Indian']];
export const cap = (s) => s[0].toUpperCase() + s.slice(1);

export const DEFAULTS = {
  day: {}, keep: {}, recent: [], saved: [], servings: 1,
  pref: { style: '', vegan: false, dessert: false },
  coffee: { cups: 2, kcal: 40 },
  shop: { items: [], ticked: [] },
};
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
const strs = (x, max) => (Array.isArray(x) ? [...new Set(x.filter((s) => typeof s === 'string' && s.length < 200))].slice(0, max) : []);
const int = (x, lo, hi, d) => (Number.isFinite(x) ? Math.min(hi, Math.max(lo, Math.round(x))) : d);

/** Makes any stored or imported object safe to use. Unknown keys are dropped. */
export function normalize(d) {
  d = isObj(d) ? d : {};
  const day = {}, keep = {};
  for (const m of [...MEALS, 'dessert']) {
    if (typeof d.day?.[m] === 'string') day[m] = d.day[m];
    if (d.keep?.[m] === true && day[m]) keep[m] = true;
  }
  return {
    day, keep, recent: strs(d.recent, 60), saved: strs(d.saved, 5000), servings: int(d.servings, 1, 24, 1),
    pref: { style: STYLES.some(([v]) => v === d.pref?.style) ? d.pref.style : '', vegan: d.pref?.vegan === true, dessert: d.pref?.dessert === true },
    coffee: { cups: int(d.coffee?.cups, 0, 12, 2), kcal: int(d.coffee?.kcal, 0, 400, 40) },
    shop: {
      items: (Array.isArray(d.shop?.items) ? d.shop.items : []).filter((x) => isObj(x) && typeof x.id === 'string').slice(0, 200).map((x) => ({ id: x.id, servings: int(x.servings, 1, 24, 1) })),
      ticked: strs(d.shop?.ticked, 1000),
    },
  };
}

export const makeBackup = (state, now) => JSON.stringify({ app: 'trami', format: 1, exportedAt: new Date(now).toISOString(), data: state });
export function readBackup(text) {
  let d;
  try { d = JSON.parse(text); } catch { throw new Error('That file is not a Trami backup.'); }
  if (!isObj(d) || d.app !== 'trami' || !isObj(d.data)) throw new Error('That file is not a Trami backup.');
  if (d.format !== 1) throw new Error('That backup comes from a newer version of the app. Update the app first.');
  return normalize(d.data);
}

// ---------- day planner ----------
export const totals = (rs) => rs.reduce((t, r) => ({ kcal: t.kcal + r.kcal, p: t.p + r.p, f: t.f + r.f, c: t.c + r.c }), { kcal: 0, p: 0, f: 0, c: 0 });
export const styleOk = (r, style, indian) => !style || (style === 'Indian' ? indian(r) : style === 'World' ? !indian(r) : r.cuisine === style);
export const isIndian = (r) => r.tags.country.includes('India');

/** Picks one recipe for a meal, avoiding proteins, dishes and cuisines already used. rnd is injectable for tests. */
export function pick(all, m, S, byId, rnd = Math.random, not = null) {
  const meal = all.filter((r) => r.meal === m && r.id !== not);
  let c = meal.filter((r) => (!S.pref.vegan || r.vegan) && styleOk(r, S.pref.style, isIndian));
  if (!c.length) c = meal.filter((r) => !S.pref.vegan || r.vegan);
  if (!c.length) return null;
  const others = MEALS.filter((x) => x !== m).map((x) => byId[S.day[x]]).filter(Boolean);
  const narrow = (t) => { const n = c.filter(t); if (n.length) c = n; };
  if (S.pref.dessert) narrow((r) => r.kcal <= LIGHT[m]);
  narrow((r) => !others.some((o) => o.main === r.main));
  narrow((r) => !S.recent.includes(r.id));
  if (!S.pref.style) narrow((r) => !others.some((o) => o.cuisine === r.cuisine));
  return c[Math.floor(rnd() * c.length)].id;
}
export function pickDessert(all, S, byId, rnd = Math.random, not = null) {
  const left = BUDGET - totals(MEALS.map((m) => byId[S.day[m]]).filter(Boolean)).kcal;
  let c = all.filter((r) => r.meal === 'dessert' && r.kcal <= left && r.id !== not && (!S.pref.vegan || r.vegan));
  const fresh = c.filter((r) => !S.recent.includes(r.id));
  if (fresh.length) c = fresh;
  return c.length ? c[Math.floor(rnd() * c.length)].id : null;
}
const remember = (S, id) => { S.recent = [id, ...S.recent.filter((x) => x !== id)].slice(0, 60); };
/** Fills every meal that is not kept. Changes and returns S. */
export function deal(all, S, byId, rnd = Math.random) {
  const open = MEALS.filter((m) => !S.keep[m] || !byId[S.day[m]]);
  for (const m of open) delete S.day[m];
  for (const m of open) { const id = pick(all, m, S, byId, rnd); if (id) { S.day[m] = id; remember(S, id); } }
  if (!S.pref.dessert) { delete S.day.dessert; delete S.keep.dessert; }
  else if (!S.keep.dessert || !byId[S.day.dessert]) {
    const id = pickDessert(all, S, byId, rnd);
    if (id) { S.day.dessert = id; remember(S, id); } else delete S.day.dessert;
  }
  return S;
}
/** Swaps a single meal for another one. */
export function swap(all, S, byId, m, rnd = Math.random) {
  const id = m === 'dessert' ? pickDessert(all, S, byId, rnd, S.day.dessert) : pick(all, m, S, byId, rnd, S.day[m]);
  if (id) { S.day[m] = id; delete S.keep[m]; remember(S, id); }
  return !!id;
}

// ---------- browsing ----------
export const NO_FILTER = { q: '', meal: '', continent: '', region: '', country: '', state: '', ing: '', time: '', sort: '', vegan: false, prep: false, onepan: false, noblend: false };
export const within = (r, f, upto = 4) => PLACES.slice(0, upto).every((k) => !f[k] || r.tags[k].includes(f[k]));
const KH = ' khichdi khichri kichdi khichadi khichuri';
export const searchText = (r, ING) => [r.name, r.khichdi ? KH : '', r.cuisine, ...r.ing.map(([i]) => ING[i].n), ...PLACES.flatMap((k) => r.tags[k])].join(' ').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
const mealOk = (r, m) => !m || (m === 'soup' ? r.soup : m === 'salad' ? r.salad : m === 'khichdi' ? !!r.khichdi : r.suits.includes(cap(m)));
export function browse(all, f, text) {
  const q = f.q.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').split(/\s+/).filter(Boolean);
  const out = all.filter((r) => mealOk(r, f.meal) && within(r, f) && (!f.ing || r.tags.ing.includes(f.ing)) && (!f.time || r.min <= +f.time)
    && (!f.vegan || r.vegan) && (!f.prep || r.prep) && (!f.onepan || r.pans === 1) && (!f.noblend || !r.blender) && q.every((w) => text(r).includes(w)));
  const s = { protein: (a, b) => b.p - a.p, kcal: (a, b) => a.kcal - b.kcal, carbs: (a, b) => a.c - b.c, time: (a, b) => a.min - b.min, ing: (a, b) => a.ing.length - b.ing.length, wash: (a, b) => a.pans - b.pans || a.min - b.min }[f.sort];
  return s ? out.sort(s) : out;
}
/** Choices for one place filter, given the levels above it: [[name, count], ...] */
export function options(all, f, k) {
  const m = {}, i = PLACES.indexOf(k);
  for (const r of all) if (i < 0 || within(r, f, i)) for (const t of r.tags[k]) m[t] = (m[t] || 0) + 1;
  return Object.entries(m).sort((a, b) => a[0].localeCompare(b[0]));
}
/** Clears lower place filters that no longer match the ones above. */
export function settlePlaces(all, f) { for (const k of PLACES) if (f[k] && !options(all, f, k).some(([t]) => t === f[k])) f[k] = ''; return f; }

// ---------- amounts and shopping ----------
const FR = { 0: '', 0.25: '¼', 0.5: '½', 0.75: '¾' };
export function amount(i, g) {
  const gr = g >= 1000 ? `${(g / 1000).toFixed(2).replace(/\.?0+$/, '')} kg` : `${g < 10 ? Math.round(g * 10) / 10 : Math.round(g)} g`;
  let about = '';
  if (i.g) {
    const q = Math.round((g / i.g) * 4) / 4;
    if (q >= 0.25) { const w = Math.floor(q); about = `${w || ''}${FR[q - w]} ${i.u}${q > 1 && !['tsp', 'tbsp'].includes(i.u) ? 's' : ''}`; }
  }
  return [gr, about];
}
export const AISLES = [['Vegetables and herbs', ['veg', 'herb']], ['Fruit', ['fruit']], ['Dairy and chilled', ['dairy']], ['Protein', ['protein']], ['Pulses and grains', ['legume', 'grain']], ['Everything else', null]];
/** Adds up ingredients over all recipes on the list. -> { aisles: [[title, [{ id, name, g }]]], spices: [] } */
export function shopping(items, byId, ING) {
  const g = {}, sp = new Set();
  for (const { id, servings } of items) { const r = byId[id]; if (!r) continue; for (const [i, w] of r.ing) g[i] = (g[i] || 0) + w * servings; r.spices.forEach((s) => sp.add(s)); }
  const known = AISLES.flatMap(([, k]) => k || []);
  const aisles = AISLES.map(([t, k]) => [t, Object.keys(g).filter((i) => (k ? k.includes(ING[i].kind) : !known.includes(ING[i].kind))).map((i) => ({ id: i, name: ING[i].n, g: g[i] })).sort((a, b) => a.name.localeCompare(b.name))]).filter(([, l]) => l.length);
  return { aisles, spices: [...sp].sort() };
}
