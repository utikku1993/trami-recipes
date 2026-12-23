import test from 'node:test';
import assert from 'node:assert/strict';
import * as L from '../app/js/logic.js';
import { ING, RECIPES } from '../app/js/data.js';

const byId = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
const rng = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
const text = (r) => L.searchText(r, ING);
const F = (o) => ({ ...L.NO_FILTER, ...o });
const days = (pref, k = 250) => { const rnd = rng(7), out = []; const S = L.normalize({ pref }); for (let i = 0; i < k; i++) { L.deal(RECIPES, S, byId, rnd); out.push([...L.MEALS, 'dessert'].map((m) => byId[S.day[m]]).filter(Boolean)); } return out; };

test('every planned day stays within 1000 kcal and reaches 120 g protein', () => {
  for (const pref of [{}, { vegan: true }, { style: 'Kashmiri' }, { style: 'Mexican' }, { dessert: true }, { dessert: true, vegan: true }])
    for (const d of days(pref)) { const t = L.totals(d); assert.ok(t.kcal <= 1000 && t.p >= 119.9, `${JSON.stringify(pref)} ${t.kcal} kcal ${t.p} g`); }
});
test('vegan plans are fully vegan and styles are respected', () => {
  assert.ok(days({ vegan: true }).flat().every((r) => r.vegan));
  assert.ok(days({ style: 'Kashmiri' }).flat().every((r) => r.cuisine === 'Kashmiri'));
  assert.ok(days({ style: 'World' }).flat().every((r) => !r.tags.country.includes('India')));
});
test('kept meals survive a new day, and swap changes only one meal', () => {
  const S = L.deal(RECIPES, L.normalize({}), byId, rng(3)), kept = S.day.lunch;
  S.keep.lunch = true; L.deal(RECIPES, S, byId, rng(4)); assert.equal(S.day.lunch, kept);
  const before = { ...S.day }; assert.ok(L.swap(RECIPES, S, byId, 'dinner', rng(5)));
  assert.notEqual(S.day.dinner, before.dinner); assert.equal(S.day.breakfast, before.breakfast); assert.equal(S.day.lunch, kept);
});
test('recipes keep the hard rules', () => {
  const banned = /\b(clear whey|protein (water|cooler|drink)|gelatine?|fish sauce|anchov(y|ies)|parmesan)\b/i;
  for (const r of RECIPES) {
    const max = { breakfast: 250, dessert: 250 }[r.meal] || 375;
    assert.ok(r.kcal <= max && r.ing.length <= 7 && r.spices.filter((x) => !/\b(salt|water|stock|ice)\b/i.test(x)).length <= 4 && r.steps.length <= 5 && r.min <= 30 && r.pans <= 2, r.name);
    assert.ok(r.tags.country.length && r.tags.region.length && r.tags.continent.length, r.name);
    assert.ok(!r.ing.some(([i]) => i === 'clear_whey') && !banned.test([r.name, ...r.steps].join(' ')), r.name);
    for (const [i] of r.ing) assert.ok(ING[i], `${r.name}: ${i}`);
  }
});
test('place filters narrow each other and clear when they stop matching', () => {
  const f = F({ continent: 'Asia', region: 'South Asia', country: 'India', state: 'Kashmir' });
  assert.ok(L.browse(RECIPES, f, text).every((r) => r.tags.state.includes('Kashmir')));
  assert.ok(!L.options(RECIPES, F({ continent: 'Asia' }), 'region').some(([t]) => t === 'Western Europe'));
  f.country = 'Nepal'; L.settlePlaces(RECIPES, f); assert.equal(f.state, ''); assert.equal(f.country, 'Nepal');
});
test('search ignores accents and finds khichdi by any spelling', () => {
  const ids = (q) => L.browse(RECIPES, F({ q }), text).map((r) => r.id).sort();
  assert.ok(ids('khichdi').length); assert.deepEqual(ids('khichri'), ids('khichdi')); assert.deepEqual(ids('khichuri'), ids('khichdi'));
  const accented = RECIPES.find((r) => /[éèüöñşğ]/.test(r.name));
  if (accented) assert.ok(ids(accented.name.normalize('NFD').replace(/\p{M}/gu, '').split(' ')[0]).includes(accented.id));
});
test('amounts use grams with friendly units', () => {
  assert.deepEqual(L.amount({ g: 5, u: 'tsp' }, 10), ['10 g', '2 tsp']);
  assert.deepEqual(L.amount({ g: 240, u: 'cup' }, 360), ['360 g', '1½ cups']);
  assert.deepEqual(L.amount({ g: 0, u: '' }, 1500), ['1.5 kg', '']);
});
test('shopping adds up servings and lists every ingredient once', () => {
  const [a, b] = RECIPES.filter((r) => r.meal === 'lunch'), out = L.shopping([{ id: a.id, servings: 2 }, { id: b.id, servings: 1 }, { id: 'gone', servings: 1 }], byId, ING), rows = out.aisles.flatMap(([, l]) => l);
  const want = {}; for (const [r, k] of [[a, 2], [b, 1]]) for (const [i, g] of r.ing) want[i] = (want[i] || 0) + g * k;
  assert.deepEqual(Object.fromEntries(rows.map((x) => [x.id, x.g])), want);
});
test('backup round-trips and rejects other files', () => {
  const S = L.normalize({ saved: ['a', 'b'], servings: 3, shop: { items: [{ id: 'a', servings: 2 }], ticked: ['x'] }, coffee: { cups: 3, kcal: 55 } });
  assert.deepEqual(L.readBackup(L.makeBackup(S, 0)), S);
  for (const bad of ['', '{}', '{"app":"other","data":{}}', '[]']) assert.throws(() => L.readBackup(bad), /not a Trami backup/);
  assert.throws(() => L.readBackup('{"app":"trami","format":9,"data":{}}'), /newer version/);
});
test('normalize survives junk', () => {
  for (const x of [null, 5, 'x', [], { day: 5, saved: 'no', servings: 'NaN', shop: { items: [null, { id: 4 }] }, coffee: null }]) assert.deepEqual(L.normalize(x), L.normalize({}));
});
