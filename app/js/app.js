import * as L from './logic.js';
import * as DB from './db.js';
import { ING, RECIPES } from './data.js';

const $ = (s, root = document) => root.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const n = Math.round;
const byId = Object.fromEntries(RECIPES.map((r) => [r.id, r]));
const texts = new Map();
const text = (r) => { let t = texts.get(r.id); if (!t) texts.set(r.id, (t = L.searchText(r, ING))); return t; };

// ---------- state ----------
let S = L.normalize({});
let f = { ...L.NO_FILTER };
let shown = 40;
let tab = 'today';
const scrolls = {}; // scroll position of each list, restored when you come back from a recipe

const save = (...keys) => DB.save(Object.fromEntries(keys.map((k) => [k, S[k]]))).catch(() => toast('Could not save. Your phone may be out of space.'));
let persistAsked = false;
function persist() { if (!persistAsked) { persistAsked = true; navigator.storage?.persist?.().catch(() => {}); } }

// ---------- small pieces ----------
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2800);
}
function confirmTap(b) {
  if (b.classList.contains('armed')) return true;
  const html = b.innerHTML;
  b.classList.add('armed'); b.textContent = 'Tap again to confirm';
  setTimeout(() => { if (b.isConnected && b.classList.contains('armed')) { b.classList.remove('armed'); b.innerHTML = html; } }, 3500);
  return false;
}
// Recipes without a photo get a drawing of the kind of dish, so the space never looks like a picture that failed to load.
const DRAW = {
  drink: 'M8 9h16l-2 17H10zM9 14h14M19 9l2-6h4',
  bowl: 'M4 15h24a12 9 0 01-24 0zM11 26h10M12 11c-2-2 2-3 0-6M20 11c-2-2 2-3 0-6',
  salad: 'M4 16h24a12 10 0 01-24 0zM8 16c-1-6 5-8 7-4 1-6 9-5 8 0 2 0 3 2 2 4',
  plate: 'M16 6a10 10 0 100 20 10 10 0 000-20zM16 11a5 5 0 100 10 5 5 0 000-10zM3 6v7M3 17v9M29 6v20',
  pot: 'M6 13h20v9a4 4 0 01-4 4H10a4 4 0 01-4-4zM3 16h3M26 16h3M8 13a8 5 0 0116 0M16 8V6',
  cup: 'M8 14h16l-3 12H11zM8 14a8 7 0 0116 0M16 7V4',
};
const kind = (r) => (r.meal === 'dessert' ? 'cup' : /lassi|shake|smoothie|chaas|sharbat|\btea\b|coffee|mocha/i.test(r.name) ? 'drink' : r.salad ? 'salad' : r.soup || r.khichdi || r.meal === 'breakfast' ? 'bowl' : r.meal === 'lunch' ? 'plate' : 'pot');
const pic = (r, cls = 'thumb', big = false) => (r.photo ? `<img class="${cls}" src="${esc(big ? r.photo.src : r.photo.small)}" alt="" loading="lazy" decoding="async">` : `<span class="noimg ${cls} m-${r.meal}" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="${DRAW[kind(r)]}"/></svg></span>`);
const stepper = (k, v, label) => `<span class="step" role="group" aria-label="${label}"><button data-step="${k}" data-d="-1" aria-label="Fewer">−</button><output>${v}</output><button data-step="${k}" data-d="1" aria-label="More">+</button></span>`;
const facts = (r) => `${r.kcal} kcal, ${n(r.p)} g protein, ${r.min} min${r.vegan ? ', vegan' : ''}`;
const item = (r) => `<li><a class="item" href="#r/${r.id}">${pic(r, 'thumb')}<span class="grow"><b>${esc(r.name)}</b><small>${facts(r)}</small></span></a></li>`;
const select = (k, label, opts, v) => `<div class="field"><label for="f-${k}">${label}</label><select id="f-${k}" data-f="${k}"${opts.length < 2 ? ' disabled' : ''}>${opts.map(([o, t]) => `<option value="${esc(o)}"${o === v ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></div>`;

// ---------- today ----------
function today() {
  if (L.MEALS.some((m) => !byId[S.day[m]])) { L.deal(RECIPES, S, byId); save('day', 'keep', 'recent'); }
  const keys = [...L.MEALS, ...(S.pref.dessert && byId[S.day.dessert] ? ['dessert'] : [])], rs = keys.map((m) => byId[S.day[m]]), t = L.totals(rs);
  const over = t.kcal - L.BUDGET;
  return `<section class="hero"><div class="plate" aria-hidden="true">${rs.slice(0, 3).map((r) => `<div class="wedge ${r.meal}">${pic(r, '', true)}</div>`).join('')}</div>
    <h1><span>${n(t.kcal)} kcal,</span> <span>${n(t.p)} g protein</span></h1><p><span>${n(t.f)} g fat and ${n(t.c)} g carbs.</span> <span>With coffee, ${n(t.kcal + S.coffee.cups * S.coffee.kcal)} kcal.</span></p>
    ${over > 0 ? `<p class="over">This day is ${n(over)} kcal over ${L.BUDGET}.</p>` : ''}
    <button class="primary" data-act="deal">Change my day</button></section>
  <div class="wrap"><ul class="list meals">${keys.map((m, i) => { const r = rs[i]; return `<li><a class="item" href="#r/${r.id}">${pic(r, 'thumb')}<span class="grow"><small>${L.cap(m)}</small><b>${esc(r.name)}</b><small>${facts(r)}</small></span></a>
    <span class="row"><button class="small" data-act="swap" data-m="${m}">Swap</button><button class="small chip" data-act="keep" data-m="${m}" aria-pressed="${!!S.keep[m]}">${S.keep[m] ? 'Kept' : 'Keep'}</button></span></li>`; }).join('')}</ul>
    ${S.pref.dessert && keys.length < 4 ? '<p class="note">No dessert fits with the meals you kept. Release one, then change your day.</p>' : ''}
    <button class="wide" data-act="shop-day">Add today to shopping</button>
    <section class="section"><h2>What to plan</h2><div class="row"><select id="style" aria-label="Style of food">${L.STYLES.map(([v, l]) => `<option value="${v}"${S.pref.style === v ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <button class="chip" data-act="pref" data-k="vegan" aria-pressed="${S.pref.vegan}">Vegan</button><button class="chip" data-act="pref" data-k="dessert" aria-pressed="${S.pref.dessert}">Dessert</button></div></section>
    <section class="section"><h2>Coffee</h2><div class="row between">${stepper('cups', S.coffee.cups, 'Cups of coffee')}<label class="inline">kcal per cup <input id="ck" type="number" inputmode="numeric" min="0" max="400" value="${S.coffee.kcal}"></label></div></section></div>`;
}

// ---------- recipes ----------
const QUICK = [['vegan', 'Vegan'], ['onepan', 'One thing to wash'], ['prep', 'Meal prep'], ['noblend', 'No blender']];
const SHEET_KEYS = ['continent', 'region', 'country', 'state', 'ing', 'time', 'sort'];
const MEAL_TABS = [['', 'All'], ['breakfast', 'Breakfast'], ['lunch', 'Lunch'], ['dinner', 'Dinner'], ['khichdi', 'Khichdi'], ['soup', 'Soup'], ['salad', 'Salad'], ['dessert', 'Dessert']];
function results() {
  const c = L.browse(RECIPES, f, text), on = [...SHEET_KEYS, ...QUICK.map(([k]) => k)].filter((k) => f[k]).length;
  $('#wipe').hidden = !f.q;
  $('#count').textContent = c.length ? `${c.length} ${c.length === 1 ? 'recipe' : 'recipes'}` : 'Nothing matches. Remove a filter, or try one ingredient such as tofu.';
  $('#results').innerHTML = c.slice(0, shown).map(item).join('');
  $('#more').hidden = c.length <= shown;
  $('#filters').textContent = on ? `Filters (${on})` : 'Filters';
}
const recipes = () => `<div class="wrap title"><h1>Recipes</h1></div>
  <div class="search"><div class="wrap row nowrap"><div class="find"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/></svg><input type="text" inputmode="search" id="q" placeholder="Search" aria-label="Search by dish, ingredient or place" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(f.q)}"><button data-act="wipe" id="wipe" aria-label="Clear search"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg></button></div><button id="filters" data-act="filters">Filters</button></div></div>
  <div class="wrap"><div class="kinds" role="group" aria-label="Type of dish">${MEAL_TABS.map(([v, l]) => `<button class="chip" data-act="meal" data-v="${v}" aria-pressed="${f.meal === v}">${l}</button>`).join('')}</div>
  <p class="muted" id="count" role="status"></p><ul class="list" id="results"></ul><button class="wide" id="more" data-act="more">Show more</button></div>`;

const sheet = () => $('#sheet');
function filterSheet() {
  const top = sheet().scrollTop;
  const o = (k, any) => [['', any], ...L.options(RECIPES, f, k).map(([t, c]) => [t, `${t} (${c})`])];
  sheet().innerHTML = `<form method="dialog"><div class="head"><h2 id="sheet-title" tabindex="-1" autofocus>Filters</h2><button type="button" class="ghost" data-act="clear">Clear all</button></div>
    <div class="picks" role="group" aria-label="Only show">${QUICK.map(([k, l]) => `<button type="button" class="chip" data-act="quick" data-k="${k}" aria-pressed="${f[k]}">${l}</button>`).join('')}</div>
    ${select('continent', 'Continent', o('continent', 'Any'), f.continent)}${select('region', 'Sub-region', o('region', 'Any'), f.region)}${select('country', 'Country', o('country', 'Any'), f.country)}${select('state', 'State in India', o('state', 'Any'), f.state)}
    ${select('ing', 'Main ingredient', o('ing', 'Any'), f.ing)}${select('time', 'Time', [['', 'Any'], ['5', '5 min or less'], ['10', '10 min or less'], ['15', '15 min or less'], ['20', '20 min or less']], f.time)}
    ${select('sort', 'Sort by', [['', 'No order'], ['protein', 'Most protein'], ['kcal', 'Fewest calories'], ['carbs', 'Fewest carbs'], ['time', 'Quickest'], ['ing', 'Fewest ingredients'], ['wash', 'Least washing-up']], f.sort)}
    <div class="actions"><button class="primary" value="ok">Show ${L.browse(RECIPES, f, text).length} recipes</button></div></form>`;
  if (!sheet().open) sheet().showModal(); else sheet().scrollTop = top; // keep your place while choosing
}

// ---------- one recipe ----------
const tagKey = (r, t) => ['ing', 'state', 'country', 'region', 'continent'].find((k) => r.tags[k].includes(t));
function ingredients(r) {
  return `<ul class="ings">${r.ing.map(([i, g]) => { const [a, u] = L.amount(ING[i], g * S.servings); return `<li><b>${a}</b><span>${esc(ING[i].n)}${u ? ` <small>(about ${u})</small>` : ''}</span></li>`; }).join('')}<li><b>To taste</b><span>${r.spices.map(esc).join(', ') || 'No spices needed'}</span></li></ul>`;
}
function recipe(r) {
  const P = r.photo, sw = r.ing.map(([i]) => ING[i]).filter((i) => i.swap), k = r.meal;
  const kinds = [...r.suits, r.soup && 'Soup', r.salad && 'Salad', r.khichdi && 'Khichdi', r.prep && 'Meal prep'].filter(Boolean), places = [...new Set(['state', 'country', 'region', 'continent'].flatMap((x) => r.tags[x]))];
  const link = (u, t) => (/^https:\/\//.test(u || '') ? `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)}</a>` : esc(t));
  return `<article class="rec"><div class="banner">${pic(r, '', true)}<button class="back" data-act="back" aria-label="Back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></button></div>
  <div class="wrap">${P ? `<p class="credit">A similar dish, not this exact recipe. ${link(P.page, 'Photo')} by ${esc(P.by)}, ${link(P.licurl, P.lic)}, cropped.</p>` : ''}
    <h1>${esc(r.name)}</h1><p class="muted">${esc(r.cuisine)} ${r.meal}${r.vegan ? ', vegan' : ''}. ${r.min} minutes, ${r.pans === 1 ? '1 thing' : `${r.pans} things`} to wash${r.blender ? ', needs a blender' : ''}.</p>
    <dl class="macros"><div><dt>kcal</dt><dd>${r.kcal}</dd></div><div><dt>protein</dt><dd>${n(r.p)} g</dd></div><div><dt>fat</dt><dd>${n(r.f)} g</dd></div><div><dt>carbs</dt><dd>${n(r.c)} g</dd></div></dl>
    <div class="row"><button class="primary grow" data-act="cook">Start cooking</button><button class="chip" data-act="save" aria-pressed="${S.saved.includes(r.id)}">${S.saved.includes(r.id) ? 'Saved' : 'Save'}</button></div>
    <div class="row pair"><button data-act="use">${S.day[k] === r.id ? 'In today’s plan' : 'Add to today'}</button><button data-act="shop">Add to shopping</button></div>
    <section class="section"><div class="head"><h2>Ingredients</h2>${stepper('servings', S.servings, 'Servings')}</div>${ingredients(r)}</section>
    <section class="section"><h2>Method</h2>${S.servings > 1 ? `<p class="muted">The list above is for ${S.servings}. Any amount named in a step is for one serving.</p>` : ''}<ol class="steps">${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol><p class="note">${esc(r.tip)}</p>
    ${r.prep ? `<p class="note">Keeps ${r.prep.days} days in the fridge${r.prep.freeze ? ', and freezes well' : ''}. Cool it quickly, store toppings and drinks apart, and reheat hot dishes until steaming.</p>` : ''}</section>
    ${sw.length ? `<section class="section"><h2>Make it vegan</h2><ul class="ings swaps">${sw.map((i) => `<li><span>${esc(i.n)}</span><b>${esc(i.swap)}</b></li>`).join('')}</ul></section>` : ''}
    <section class="section"><h2>Find similar</h2><div class="tags">${kinds.map((t) => `<button class="tag k" data-act="kind" data-v="${esc(t)}">${esc(t)}</button>`).join('')}${places.map((t) => `<button class="tag p" data-act="tag" data-v="${esc(t)}">${esc(t)}</button>`).join('')}${r.tags.ing.map((t) => `<button class="tag" data-act="tag" data-v="${esc(t)}">${esc(t)}</button>`).join('')}</div></section>
    <p class="muted small-text">Nutrition is per serving, worked out from typical values.</p></div></article>`;
}

// ---------- cooking mode: one step at a time, screen stays on ----------
const C = { r: null, i: 0, lock: null };
const cook = () => $('#cook');
async function keepAwake() { try { if (!C.lock && !document.hidden) { C.lock = await navigator.wakeLock?.request('screen'); C.lock?.addEventListener('release', () => { C.lock = null; }); } } catch { /* not allowed */ } }
function drawCook() {
  const { r, i } = C, last = i === r.steps.length;
  cook().innerHTML = `<div class="ck-wrap"><div class="row between"><p id="cook-title">${esc(r.name)}</p><button data-act="cook-close">Close</button></div>
    <progress max="${r.steps.length}" value="${i}" aria-label="Steps done"></progress>
    <div class="ck-main" tabindex="-1">${i === 0 && !C.started ? `<h2>Get these ready${S.servings > 1 ? `, for ${S.servings}` : ''}</h2>${ingredients(r)}` : last ? `<h2>Done. Enjoy!</h2><p>${esc(r.tip)}</p>` : `<h2>Step ${i + 1} of ${r.steps.length}</h2><p class="ck-step">${esc(r.steps[i])}</p>`}</div>
    <div class="row">${C.started ? '<button class="grow" data-act="cook-prev">Back</button>' : ''}<button class="primary grow" data-act="cook-next">${!C.started ? 'Start' : last ? 'Finish' : i === r.steps.length - 1 ? 'Last step done' : 'Next step'}</button></div></div>`;
}

// ---------- shopping ----------
function shopping() {
  const items = S.shop.items.filter((x) => byId[x.id]), L2 = L.shopping(items, byId, ING), tick = new Set(S.shop.ticked);
  if (!items.length) return `<div class="wrap title"><h1>Shopping</h1></div><div class="wrap"><p>Your list is empty. Add today’s meals, or open a recipe and choose “Add to shopping”.</p><button class="primary wide" data-act="shop-day">Add today’s meals</button></div>`;
  return `<div class="wrap title head"><h1>Shopping</h1><button class="ghost" data-act="shop-clear">Clear list</button></div><div class="wrap">
    ${L2.aisles.map(([t, l]) => `<section class="aisle"><h2>${t}</h2><ul class="list">${l.map((x) => { const [a, u] = L.amount(ING[x.id], x.g); return `<li><label class="check"><input type="checkbox" data-tick="${x.id}"${tick.has(x.id) ? ' checked' : ''}><span class="grow">${esc(x.name)}</span><span class="qty"><b>${a}</b>${u ? `<small>${u}</small>` : ''}</span></label></li>`; }).join('')}</ul></section>`).join('')}
    ${L2.spices.length ? `<section class="aisle"><h2>Check your spices</h2><p>${L2.spices.map(esc).join(', ')}</p></section>` : ''}
    ${navigator.share ? '<button class="wide" data-act="share">Share this list</button>' : ''}
    <section class="section"><h2>For these recipes</h2><ul class="list">${items.map((x) => `<li><a class="grow" href="#r/${x.id}">${esc(byId[x.id].name)}<small>${x.servings} ${x.servings === 1 ? 'serving' : 'servings'}</small></a><button class="small" data-act="shop-remove" data-id="${x.id}">Remove</button></li>`).join('')}</ul></section></div>`;
}
function addShop(id, servings) {
  const x = S.shop.items.find((y) => y.id === id);
  if (x) x.servings = Math.min(24, x.servings + servings); else S.shop.items.push({ id, servings });
  const r = byId[id]; S.shop.ticked = S.shop.ticked.filter((t) => !r.ing.some(([i]) => i === t)); // need more of it again
}
const listText = () => L.shopping(S.shop.items, byId, ING).aisles.map(([t, l]) => `${t}\n${l.filter((x) => !S.shop.ticked.includes(x.id)).map((x) => `- ${x.name}, ${L.amount(ING[x.id], x.g)[0]}`).join('\n')}`).join('\n\n');

// ---------- saved ----------
const saved = () => { const l = S.saved.map((id) => byId[id]).filter(Boolean); return `<div class="wrap title"><h1>Saved</h1></div><div class="wrap">
  ${l.length ? `<ul class="list">${l.map(item).join('')}</ul>` : '<p>Nothing saved yet. Open a recipe and choose Save to keep it here.</p>'}
  <section class="section"><h2>Backup</h2><p class="muted">Your plan, saved recipes and shopping list are only on this phone. Export a file now and then, especially before changing phones.</p>
    <div class="row"><button data-act="export">Export</button><button data-act="import">Import</button><input type="file" id="file" accept="application/json,.json" hidden></div></section>
  <p class="muted small-text">Version ${L.APP_VERSION}, with ${RECIPES.length} recipes. Works without internet.</p></div>`; };

// ---------- navigation ----------
const TABS = { today, recipes, shopping, saved };
const route = () => { const h = decodeURIComponent(location.hash.slice(1)), r = h.startsWith('r/') ? byId[h.slice(2)] : null; return r ? { r, key: h } : { tab: TABS[h] ? h : 'today', key: TABS[h] ? h : 'today' }; };
let at = null, moved = 0;
function render(focus) {
  const R = route();
  if (at && at !== R.key) scrolls[at] = scrollY;
  if (R.r) $('#screen').innerHTML = recipe(R.r); else { tab = R.tab; $('#screen').innerHTML = TABS[tab](); if (tab === 'recipes') results(); }
  document.title = `${R.r ? R.r.name : L.cap(tab)} | Trami`;
  document.querySelectorAll('[data-tab]').forEach((b) => (b.dataset.tab === tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  if (at !== R.key) { scrollTo(0, R.r ? 0 : scrolls[R.key] || 0); if (at) $('#screen').focus({ preventScroll: true }); }
  at = R.key;
  if (focus) $(focus)?.focus({ preventScroll: true });
}
addEventListener('scroll', () => { if (at === route().key) scrolls[at] = scrollY; }, { passive: true });
addEventListener('hashchange', () => { moved++; if (cook().open) cook().close(); if (sheet().open) sheet().close(); render(); });
const go = (t) => { if (location.hash === `#${t}`) scrollTo(0, 0); else location.hash = t; };

// ---------- actions ----------
const A = {
  deal() { L.deal(RECIPES, S, byId); save('day', 'keep', 'recent'); render('[data-act=deal]'); },
  swap(d) { if (!L.swap(RECIPES, S, byId, d.m)) toast('No other dish fits here.'); save('day', 'keep', 'recent'); render(`[data-act=swap][data-m=${d.m}]`); },
  keep(d) { if (S.keep[d.m]) delete S.keep[d.m]; else S.keep[d.m] = true; save('keep'); render(`[data-act=keep][data-m=${d.m}]`); },
  pref(d) { S.pref[d.k] = !S.pref[d.k]; L.deal(RECIPES, S, byId); save('pref', 'day', 'keep', 'recent'); render(`[data-act=pref][data-k=${d.k}]`); },
  'shop-day'() { if (L.MEALS.some((m) => !byId[S.day[m]])) L.deal(RECIPES, S, byId); [...L.MEALS, 'dessert'].forEach((m) => byId[S.day[m]] && addShop(S.day[m], 1)); save('shop', 'day'); persist(); toast('Added to your shopping list'); if (tab === 'shopping') render(); },
  filters: filterSheet,
  clear() { f = { ...L.NO_FILTER, q: f.q }; shown = 40; filterSheet(); render(); },
  meal(d) { f.meal = d.v; shown = 40; document.querySelectorAll('[data-act=meal]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === f.meal)); results(); },
  quick(d) { f[d.k] = !f[d.k]; shown = 40; filterSheet(); $(`[data-act=quick][data-k=${d.k}]`, sheet()).focus(); results(); },
  wipe() { f.q = ''; shown = 40; $('#q').value = ''; results(); $('#q').focus(); },
  more() { shown += 40; results(); },
  back() { if (moved) history.back(); else go('recipes'); },
  save() { const { r } = route(), on = S.saved.includes(r.id); S.saved = on ? S.saved.filter((x) => x !== r.id) : [r.id, ...S.saved]; save('saved'); persist(); toast(on ? 'Removed from Saved' : 'Saved'); render('[data-act=save]'); },
  use() { const { r } = route(); S.day[r.meal] = r.id; S.keep[r.meal] = true; if (r.meal === 'dessert') S.pref.dessert = true; save('day', 'keep', 'pref'); toast(`Today’s ${r.meal} is set`); render('[data-act=use]'); },
  shop() { const { r } = route(); addShop(r.id, S.servings); save('shop'); persist(); toast(`Added for ${S.servings}`); },
  kind(d) { f = { ...L.NO_FILTER }; if (d.v === 'Meal prep') f.prep = true; else f.meal = d.v.toLowerCase(); shown = 40; scrolls.recipes = 0; go('recipes'); },
  tag(d) { const { r } = route(); f = { ...L.NO_FILTER, [tagKey(r, d.v)]: d.v }; shown = 40; scrolls.recipes = 0; go('recipes'); },
  cook() { C.r = route().r; C.i = 0; C.started = false; drawCook(); cook().showModal(); keepAwake(); },
  'cook-next'() { if (!C.started) C.started = true; else if (C.i === C.r.steps.length) return cook().close(); else C.i++; drawCook(); $('.ck-main', cook()).focus(); },
  'cook-prev'() { if (C.i) C.i--; else C.started = false; drawCook(); $('.ck-main', cook()).focus(); },
  'cook-close'() { cook().close(); },
  'shop-remove'(d) { S.shop.items = S.shop.items.filter((x) => x.id !== d.id); save('shop'); render(); },
  'shop-clear'(d, b) { if (confirmTap(b)) { S.shop = { items: [], ticked: [] }; save('shop'); render(); } },
  share() { navigator.share({ title: 'Shopping list', text: listText() }).catch(() => {}); },
  export() { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([L.makeBackup(S, Date.now())], { type: 'application/json' })); a.href = u; a.download = 'trami-backup.json'; a.click(); setTimeout(() => URL.revokeObjectURL(u), 10000); },
  import() { $('#file').click(); },
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button'); if (!b) return;
  const d = b.dataset;
  if (d.tab) return go(d.tab);
  if (d.act) return A[d.act](d, b);
  if (d.step) {
    const v = +d.d;
    if (d.step === 'cups') { S.coffee.cups = Math.min(12, Math.max(0, S.coffee.cups + v)); save('coffee'); } else { S.servings = Math.min(24, Math.max(1, S.servings + v)); save('servings'); }
    render(`[data-step=${d.step}][data-d="${d.d}"]`);
  }
});
document.addEventListener('input', (e) => { if (e.target.id === 'q') { f.q = e.target.value; shown = 40; results(); } });
document.addEventListener('change', async (e) => {
  const t = e.target;
  if (t.dataset.f) { f[t.dataset.f] = t.value; L.settlePlaces(RECIPES, f); shown = 40; filterSheet(); $(`#f-${t.dataset.f}`)?.focus({ preventScroll: true }); results(); }
  else if (t.dataset.tick) { const s = new Set(S.shop.ticked); if (t.checked) s.add(t.dataset.tick); else s.delete(t.dataset.tick); S.shop.ticked = [...s]; save('shop'); }
  else if (t.id === 'style') { S.pref.style = t.value; L.deal(RECIPES, S, byId); save('pref', 'day', 'keep', 'recent'); render('#style'); }
  else if (t.id === 'ck') { S.coffee.kcal = L.normalize({ coffee: { kcal: +t.value } }).coffee.kcal; save('coffee'); render('#ck'); }
  else if (t.id === 'file' && t.files[0]) {
    try { S = L.readBackup(await t.files[0].text()); await DB.save(S); render(); toast('Backup restored'); } catch (err) { toast(err.message); }
  }
});
sheet().addEventListener('click', (e) => { if (e.target === sheet()) sheet().close(); });
cook().addEventListener('close', () => { C.lock?.release().catch(() => {}); C.lock = null; });
document.addEventListener('visibilitychange', () => { if (!document.hidden && cook().open) keepAwake(); });

// ---------- boot ----------
async function boot() {
  try { S = L.normalize(await DB.loadAll()); } catch { toast('This browser blocked storage, so changes will not be kept.'); }
  render();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.ready.then((reg) => reg.active?.postMessage('photos')); // store the large photos for offline use
    const had = !!navigator.serviceWorker.controller;
    let pending = false;
    const busy = () => sheet().open || cook().open;
    // A new version took over: reload to run it, but never while you are cooking or choosing filters.
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) { if (busy()) pending = true; else location.reload(); } });
    for (const d of [sheet(), cook()]) d.addEventListener('close', () => { if (pending && !busy()) location.reload(); });
    navigator.serviceWorker.register('sw.js', { type: 'module', updateViaCache: 'none' })
      .then((reg) => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
  }
}
boot();
