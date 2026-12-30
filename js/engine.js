// Pure logic: sheet layouts, Lua and JSON output, Malverk's icon rules, checks.
// Nothing in here touches the page, so it also runs under Node for testing.
(function (root) {
  const TYPES = root.PM_TYPES || require('./data.js');
  const TEXT = root.PM_TEXT || require('./text.js');
  const RUNTIME = root.PM_RUNTIME || require('./runtime.js');
  const I18N = root.I18N || require('./i18n.js'), { T, N, K, and, or } = I18N;
  const TYPE = Object.fromEntries(TYPES.map(t => [t.id, t]));
  const CARD = {};
  // The pictures the collection shows for cards the player hasn't unlocked or found yet. They sit on the same sheets.
  // The floating question mark is on another sheet: its place there comes last.
  const HIDDEN = {
    Joker: [['joker_locked', K('Locked Joker'), 8, 9], ['joker_undiscovered', K('Undiscovered Joker'), 9, 9, 5]],
    Tarot: [['tarot_undiscovered', K('Undiscovered Tarot'), 6, 2, 6]], Planet: [['planet_undiscovered', K('Undiscovered Planet'), 7, 2, 6]], Spectral: [['spectral_undiscovered', K('Undiscovered Spectral'), 5, 2, 6]],
    Voucher: [['voucher_locked', K('Locked Voucher'), 8, 3], ['voucher_undiscovered', K('Undiscovered Voucher'), 8, 2, 6]],
    Booster: [['booster_undiscovered', K('Undiscovered Booster'), 0, 5, 6]], Back: [['back_locked', K('Locked Deck'), 4, 0]],
    Tag: [['tag_undiscovered', K('Undiscovered Tag'), 3, 4]], Blind: [['blind_undiscovered', K('Undiscovered Blind'), 0, 30]]
  };
  for (const t of TYPES) for (const [key, name, x, y, sx, sy] of t.cards)
    CARD[t.id + ':' + key] = { key, name, x, y, soul: sx === undefined ? null : { x: sx, y: sy } };
  for (const [type, l] of Object.entries(HIDDEN)) for (const [key, name, x, y, mark] of l) {
    CARD[type + ':' + key] = { key, name, x, y, hidden: key.split('_')[1], soul: mark ? { x: mark, y: 3, from: 'Enhanced' } : null };
    if (!TYPE[type].cards.some(c => c[0] === key)) TYPE[type].cards.push([key, name, x, y]);
  }

  // Types whose cards can carry a hovering layer, a new name, or a custom badge in Malverk.
  const CAN_SOUL = ['Joker', 'Tarot', 'Planet', 'Spectral', 'Voucher'];
  const CAN_RENAME = ['Joker', 'Tarot', 'Planet', 'Spectral', 'Voucher', 'Booster', 'Back', 'Enhanced', 'Tag', 'Blind', 'Stake'];
  const CAN_BADGE = ['Joker', 'Tarot', 'Planet', 'Spectral'];
  // Malverk can apply text on its own (without art) only for these.
  const TEXT_ONLY = ['Joker', 'Tarot', 'Planet', 'Spectral', 'Voucher', 'Booster', 'Back', 'Enhanced'];

  // Jokers the game doesn't show at full size. "size" shrinks the card, "top" is how much of the picture it keeps, in 1x pixels.
  const SHOWN = { j_wee: { size: .7 }, j_half: { top: 95 / 1.7 }, j_photograph: { top: 95 / 1.2 }, j_square: { top: 71 } };

  // Ways a hovering layer can move. The code for each is in runtime.js.
  const MOVES = [['', K('Normal')], ['still', K('Stay still')], ['sway', K('Sway')], ['bounce', K('Bounce')], ['spin', K('Spin')], ['pulse', K('Pulse')], ['circle', K('Circle')], ['hologram', K('Hologram')]];
  // The game's own colour for each blind.
  const BLIND_COLOUR = { small: '1679B4', big: 'AE7C1B', ox: 'B95B08', hook: 'A84024', mouth: 'AE718E', fish: '3E85BD', club: 'B9CB92', manacle: '575757', tooth: 'B52D2D', wall: '8A59A5', house: '5186A8', mark: '6A3847', final_bell: '009CFD', wheel: '50BF7C', arm: '6865F3', psychic: 'EFC03C', goad: 'B95C96', water: 'C6E0EB', eye: '4B71E4', plant: '709284', needle: '5C6E31', head: 'AC9DB4', final_leaf: '56A786', final_vessel: '8A71E1', window: 'A9A295', serpent: '439A4F', pillar: '7E6752', flint: 'E56A2F', final_acorn: 'FDA200', final_heart: 'AC3232' };
  // Card skins. A skin can have several colour versions: each is a set whose "of" is the id of the skin's first one.
  const SUITS = [['Hearts', 'F03464', 'F83B2F'], ['Clubs', '235955', '008EE6'], ['Diamonds', 'F06B3F', 'E29000'], ['Spades', '403995', '4F31B9']];
  const RANK = { T: '10', J: 'Jack', Q: 'Queen', K: 'King', A: 'Ace' };
  const isSkin = s => s.type === 'Skin';
  const lookOf = s => (s.look || '').trim() || (s.hc ? T('High contrast') : T('Low contrast'));

  // Cards from other mods have types of their own. In the game they're part of the same set as the game's own cards.
  const nameOf = type => TYPE[type].title || TYPE[type].label, setOf = type => TYPE[type].set || type, like = type => (TYPE[type] || {}).like || type;
  const cardInfo = (type, key) => CARD[type + ':' + key];
  const slug = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['\u2019]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
  const hasText = c => !!(c && ((c.name || '').trim() || (c.text || '').trim() || (c.badge || '').trim() || c.badgeColour));

  // Shows the cards in another language, with the game's own words from lang/game/. null goes back to English.
  // Cards of other mods stay as the mod's file has them.
  const EN = { label: {}, name: {}, text: {} };
  for (const t of TYPES) { EN.label[t.id] = t.label; EN.name[t.id] = Object.fromEntries(t.cards.map(c => [c[0], c[1]])); EN.text[t.id] = TEXT[t.id]; }
  function speak(game) {
    const g = game || { types: {}, names: {}, text: {} };
    for (const t of TYPES) if (!t.mod) {
      const names = g.names[t.id] || {}, text = g.text[t.id] || {}, own = EN.text[t.id]; t.label = g.types[t.id] || T(EN.label[t.id]);
      for (const c of t.cards) { const [k] = c, en = EN.name[t.id][k]; c[1] = CARD[t.id + ':' + k].name = names[k] || (text[k] || [])[0] || T(en); }
      if (own) TEXT[t.id] = Object.fromEntries(Object.entries(own).map(([k, o]) => { const x = text[k]; return [k, x ? [x[0], x[1] || [], x[2] || o[2], o[3], x[3] || o[4], o[5], x[4] || o[6], x[5] || o[7]] : o]; }));
    }
  }
  const englishName = (type, key) => (EN.name[type] || {})[key] || cardInfo(type, key).name;

  // What the game shows on an unchanged card.
  const original = (type, key) => {
    const o = (TEXT[type] || {})[key]; if (!o) return null;
    return { name: o[0], text: o[1].join('\n'), vars: o[2] || [], cols: o[3] || [], badge: o[4] || '', badgeColour: o[5] || '', colour: type === 'Blind' ? BLIND_COLOUR[key.slice(3)] || '' : '', before: o[6] || '', after: o[7] || '' };
  };
  // A badge with only a new colour keeps the game's own word, which the game then shows in the player's language.
  const OWN_BADGE = { Common: 'k_common', Uncommon: 'k_uncommon', Rare: 'k_rare', Legendary: 'k_legendary', Tarot: 'k_tarot', Planet: 'k_planet', 'Dwarf Planet': 'k_dwarf_planet', 'Planet?': 'k_planet_q', Spectral: 'k_spectral' };
  const ownBadge = (type, key, c) => !(c.badge || '').trim() && c.badgeColour ? OWN_BADGE[((EN.text[type] || {})[key] || [])[4]] || '' : '';
  const badgeName = (type, key, c) => (c.badge || '').trim() || (c.badgeColour ? (original(type, key) || {}).badge || '' : '');
  const numbers = s => [...new Set([...String(s || '').matchAll(/#(\d+)#/g)].map(m => +m[1]))];
  // Number codes a new description leaves out, and ones the card doesn't have.
  const codeTrouble = (type, key, text) => {
    const o = original(type, key); if (!o || !(text || '').trim()) return { missing: [], unknown: [] };
    const now = numbers(text); return { missing: numbers(o.text).filter(n => !now.includes(n)), unknown: now.filter(n => n > o.vars.length) };
  };

  let uid = 0;
  const newId = () => 's' + Date.now().toString(36) + (uid++).toString(36);

  // A pack is one entry in Malverk's Textures menu. A mod is what gets installed: it holds one or more packs.
  const newPack = () => ({ v: 2, id: newId(), name: '', packText: '', iconSet: '', dynamicIcon: true, by: '', sets: [] });
  const newMod = () => ({ id: newId(), name: '', author: '', desc: '', modId: '', prefix: '', version: '1.0.0', badgeColour: '3FC7EB', badgeText: 'FFFFFF', badgeLabel: '', modicon: null, packs: [] });
  // Each pack keeps the key it got when it joined, so later changes don't reset players' settings.
  const addPack = (mod, id) => { let k = 'pack', n = 2; while (mod.packs.some(x => x.key === k)) k = 'pack_' + n++; mod.packs.push({ id, key: k }); };
  // Everything an export needs: the mod with its packs filled in.
  const bundle = (mod, packs) => ({ mod, items: mod.packs.map(x => ({ key: x.key, pack: packs.find(p => p.id === x.id) })).filter(x => x.pack) });
  // Projects saved before mods could hold several packs.
  function fromV1(o) {
    const pack = { ...newPack(), name: o.name, packText: o.packText, iconSet: o.iconSet, dynamicIcon: o.dynamicIcon, sets: o.sets }, mod = newMod();
    for (const k of ['author', 'desc', 'prefix', 'version', 'badgeColour', 'badgeText', 'badgeLabel', 'modicon']) if (o[k]) mod[k] = o[k];
    mod.modId = o.id || ''; addPack(mod, pack.id); return { mod, packs: [pack] };
  }
  function newSet(type, name) {
    return { id: newId(), type, name: name || nameOf(type), on: true, group: '', cards: {}, iconKey: '', iconArt: null };
  }
  // Blank mod details are taken from the packs inside.
  const modName = b => (b.mod.name || '').trim() || (b.items[0] && b.items[0].pack.name || '').trim() || T('My Texture Pack');
  const modText = b => (b.mod.desc || '').trim() ? b.mod.desc : b.items.length === 1 ? b.items[0].pack.packText || '' : b.items.length ? T('Adds {packs}\nand {last}', { packs: b.items.slice(0, -1).map(x => x.pack.name || T('My Texture Pack')).join(',\n'), last: b.items[b.items.length - 1].pack.name || T('My Texture Pack') }) : '';
  // Names in other alphabets have no letters that work in a prefix, so those get a short code made from the name.
  const codeOf = (s, start = 'pack_') => { let h = 5381; for (const c of s) h = (h * 33 ^ c.codePointAt(0)) >>> 0; return start + h.toString(36); };
  const prefixOf = b => {
    if (slug(b.mod.prefix)) return slug(b.mod.prefix);
    const n = modName(b), s = slug(n).slice(0, 24).replace(/_+$/, '');
    return !/[a-z]/.test(s) && /\p{L}/u.test(n) ? codeOf(n) : s || 'mypack';
  };
  const idOf = b => (b.mod.modId || '').trim() || prefixOf(b);

  // A hovering layer works on its own: the card under it is then see-through.
  const canSoul = (type, key) => { const i = key && cardInfo(type, key); return i && i.hidden ? !!i.soul : CAN_SOUL.includes(type); };
  const hasArt = (type, c, key) => !!(c && (c.art || c.soul && canSoul(type, key)));
  // Keys of the cards in a set that change how a card looks, in vanilla order.
  const artKeys = set => TYPE[set.type].cards.map(c => c[0]).filter(k => hasArt(set.type, set.cards[k], k));

  // ---- Translations ----------------------------------------------------
  // A pack's texts can be there in the game's other languages too. Packs, sets, cards and mods keep theirs under
  // tr[language][field], next to the main text, which players see wherever a translation is missing. A translation
  // without a main text is left out.
  const LANGS = I18N.LANGS.map(l => l[0]), gameLang = l => l === 'en' ? 'en-us' : l;
  const langsOf = o => LANGS.filter(l => o.tr && o.tr[l] && Object.values(o.tr[l]).some(x => (x || '').trim()));
  const inLang = (o, l, k) => (o[k] || '').trim() && o.tr && o.tr[l] && (o.tr[l][k] || '').trim() ? (/text|desc/i.test(k) ? o.tr[l][k] : o.tr[l][k].trim()) : '';
  const cardIn = (c, l) => { const badge = inLang(c, l, 'badge'); return { name: inLang(c, l, 'name'), text: inLang(c, l, 'text'), badge, badgeColour: badge && c.badgeColour }; };
  function translate(o, l, k, v) {
    const all = { ...o.tr }, t = { ...all[l] }; if ((v || '').trim()) t[k] = v; else delete t[k];
    if (Object.keys(t).length) all[l] = t; else delete all[l];
    if (Object.keys(all).length) o.tr = all; else delete o.tr;
  }
  // The cards in a set whose text ends up in the download. Boosters of one kind share the first one's.
  const wordy = (type, l) => { const seen = new Set(); return l.filter(({ key, c }) => { const k = textKey(type, key), yes = (c.name || '').trim() || (c.text || '').trim() || (c.badge || '').trim(); if (!yes || seen.has(k)) return false; seen.add(k); return true; }); };
  // Everything there is to translate in a pack and its mod. Texts that are the same on the same card, like in two variants, are one.
  function textsOf(p, mod) {
    const out = [], by = {}, add = (part, id, k, o, more) => { if (!(o[k] || '').trim()) return; const x = `${part}|${id}|${k}|${o[k].trim()}`; if (by[x]) by[x].of.push(o); else out.push(by[x] = { id: x, part, k, main: o[k], of: [o], ...more }); };
    add('pack', '', 'name', p); add('pack', '', 'packText', p);
    if (mod) { add('mod', '', 'name', mod); add('mod', '', 'desc', mod); }
    for (const s of orderedSets(p)) add('set', '', 'name', s, { type: s.type });
    for (const l of skinsOf(p)) { const first = p.sets.find(x => x.id === (l[0].of || l[0].id)); add('skin', '', 'name', first); for (const s of l) add('skin', '', 'look', s); }
    const cards = [...usable(p).filter(s => CAN_RENAME.includes(s.type)).flatMap(s => wordy(s.type, artKeys(s).filter(k => k !== 'c_base').map(key => ({ type: s.type, key, c: s.cards[key], hc: s.hc })))), ...textOnly(p)];
    for (const { type, key, c } of cards) for (const k of ['name', 'text', ...(CAN_BADGE.includes(type) ? ['badge'] : [])]) add('card', type + ':' + key, k, c, { type, key, c });
    return out;
  }
  // Names nobody chose, like "Jokers" and "Jokers 2", in another language. game is its file from lang/game/, or null for English.
  function ownName(s, game) {
    const m = [TYPE[s.type].title, TYPE[s.type].label, EN.label[s.type]].filter(Boolean).map(n => s.name === n ? [''] : s.name.startsWith(n) && s.name.slice(n.length).match(/^ \d+$/)).find(Boolean);
    const n = m && !TYPE[s.type].mod && (game ? game.types[s.type] : EN.label[s.type]); return n ? n + m[0] : '';
  }
  const isDone = (x, l) => x.of.every(o => !!inLang(o, l, x.k));
  // The languages a pack has been given, also ones without any text yet.
  const packLangs = p => LANGS.filter(l => (p.langs || []).includes(l));
  // Number codes the main text has and a translation doesn't, or that the card doesn't have at all.
  const trTrouble = (x, l, t = inLang(x.of[0], l, x.k)) => {
    if (x.part !== 'card' || x.k !== 'text' || !t) return { missing: [], unknown: [] };
    const now = numbers(t), had = numbers(x.main); return { missing: had.filter(n => !now.includes(n)), unknown: codeTrouble(x.type, x.key, t).unknown.filter(n => !had.includes(n)) };
  };

  // Unique AltTexture key for each set. Steamodded doesn't add the mod's prefix to a key that already
  // starts with it, so those get a different start.
  function setKeys(p, key = 'pack', prefix = '') {
    const seen = {}, out = {}, safe = k => prefix && k.startsWith(prefix + '_') ? (prefix === 'art' ? 'tex_' : 'art_') + k : k;
    for (const s of p.sets) {
      const base = safe((key === 'pack' ? '' : key + '_') + (slug(s.name) || slug(s.type)) + (isSkin(s) && s.of ? '_' + (slug(lookOf(s)) || 'alt') : ''));
      let k = base, n = 2;
      while (seen[k]) k = base + '_' + n++;
      seen[k] = 1; out[s.id] = k;
    }
    return out;
  }

  // Sets of one type that share a group are variants: players use one at a time.
  // Keeps exactly one of them on, and turns the last one standing on.
  function normalise(p) {
    // Skins are always on offer. If a skin's first version is deleted, the next one takes its place.
    for (const s of p.sets.filter(isSkin)) {
      s.group = ''; s.on = true; const first = s.of && p.sets.find(x => x.id === s.of); if (!s.of) continue;
      if (first && isSkin(first) && !first.of) { s.name = first.name; for (const l of LANGS) if (first.tr || s.tr) translate(s, l, 'name', ((first.tr || {})[l] || {}).name); } else { const old = s.of; s.of = ''; p.sets.forEach(x => { if (x !== s && x.of === old) x.of = s.id; }); }
    }
    for (const t of TYPES) {
      if (t.id === 'Skin') continue;
      const g = p.sets.filter(s => s.type === t.id && s.group);
      if (g.length === 1) { g[0].group = ''; g[0].on = true; }
      else if (g.length) { const first = g.find(s => s.on) || g[0]; g.forEach(s => { s.group = t.id; s.on = s === first; }); }
    }
    return p;
  }
  // A set with no art isn't exported, so its last remaining alternative has to start on.
  function startsOn(p, s) {
    if (s.on || !s.group) return s.on;
    const g = usable(p).filter(x => x.group === s.group);
    return g[0] === s && !g.some(x => x.on);
  }

  // Sets with art, and the ones among them that go through Malverk. Card skins use the game's own menu instead.
  const filled = p => p.sets.filter(s => artKeys(s).length);
  const usable = p => filled(p).filter(s => !isSkin(s));
  // Each skin with its colour versions, the first one first.
  const skinsOf = p => p.sets.filter(s => isSkin(s) && !s.of).map(s => [s, ...p.sets.filter(x => x.of === s.id)].filter(x => artKeys(x).length)).filter(l => l.length);

  // The set whose picture represents the pack.
  function iconSetOf(p) {
    const u = usable(p);
    const chosen = u.find(s => s.id === p.iconSet) || u.find(s => !['Sticker', 'Logo'].includes(s.type)) || u[0];
    if (!chosen || !p.dynamicIcon || !chosen.group) return chosen;
    return u.find(s => s.group === chosen.group && startsOn(p, s)) || chosen;
  }

  // Order matters twice in Malverk: later textures cover earlier ones, and the
  // pack icon is found by walking the list from the start. The icon's set goes
  // first, and in each "pick one" choice the default goes before its alternatives.
  function orderedSets(p) {
    const u = usable(p), icon = iconSetOf(p), out = [];
    if (!icon) return out;
    const add = s => { if (!out.includes(s)) out.push(s); };
    const addChoice = s => {
      if (!s.group) return add(s);
      const g = u.filter(x => x.group === s.group);
      g.filter(x => startsOn(p, x)).forEach(add);
      g.filter(x => !startsOn(p, x)).forEach(add);
    };
    if (!p.dynamicIcon) add(icon);
    addChoice(icon);
    u.forEach(addChoice);
    return out;
  }
  const isIconVariant = (p, s) => {
    const icon = iconSetOf(p);
    return s === icon || !!(p.dynamicIcon && icon && icon.group && s.group === icon.group);
  };

  // Exact copy of the lookup in Malverk 1.1.5's create_texture_card.
  // order: [{id, display}], on: Set of enabled ids. Returns the id used as the icon.
  function malverkIcon(order, on, dynamic) {
    if (!order.length) return null;
    let hit = order[0], i = 0;
    if (dynamic) while (!on.has(order[i].id) && i < order.length - 1) { i++; if (order[i].display) hit = order[i]; }
    return hit.id;
  }

  // Where every image goes on the exported sheet, and the matching Lua options.
  function layoutOf(set, displayed) {
    const t = TYPE[set.type], changed = artKeys(set), hidden = changed.filter(k => cardInfo(set.type, k).hidden), keys = changed.filter(k => !hidden.includes(k)), info = k => cardInfo(set.type, k);
    const L = { w: t.w, h: t.h, cells: [], stickers: [], keys: null, soulKeys: null, original: false, frames: 0, display: null, soulFile: null, hidden: {} };
    // Where a locked or undiscovered card ends up on the sheet. mark: its question mark, or false for none.
    const hide = (k, at, mark) => { const c = set.cards[k]; L.hidden[k] = { ...(c.art ? at : {}), ...(mark ? { mark } : c.nomark && c.art && info(k).soul ? { mark: false } : {}) }; };
    const soulArt = k => CAN_SOUL.includes(set.type) && k !== 'c_soul' ? set.cards[k].soul : null;
    if (set.cards.c_soul && set.cards.c_soul.soul) L.soulFile = set.cards.c_soul.soul;

    if (isSkin(set)) return { ...L, original: true, cols: t.cols, rows: t.rows, cells: keys.map(k => ({ x: info(k).x, y: info(k).y, img: set.cards[k].art })) };
    if (set.type === 'Blind') {
      // Animated sheets only look right in the vanilla layout: one row per blind.
      L.original = true; L.keys = keys;
      L.frames = Math.max(1, ...changed.map(k => set.cards[k].art.f || 1));
      L.cols = L.frames; L.rows = t.rows;
      hidden.forEach(k => hide(k, { x: 0, y: info(k).y }));
      for (const k of changed) for (let f = 0; f < L.frames; f++)
        L.cells.push({ x: f, y: info(k).y, img: set.cards[k].art, frame: f % (set.cards[k].art.f || 1) });
      if (displayed) {
        if (set.iconArt) {
          L.rows = t.rows + 1; L.display = { x: 0, y: t.rows };
          for (let f = 0; f < L.frames; f++) L.cells.push({ x: f, y: t.rows, img: set.iconArt, frame: f % (set.iconArt.f || 1) });
        } else L.display = { x: 0, y: info(changed.includes(set.iconKey) ? set.iconKey : changed[0]).y };
      }
      return L;
    }

    const all = t.cards.map(c => c[0]).filter(k => k !== 'c_base' && !info(k).hidden);
    const full = all.every(k => keys.includes(k)) && all.every(k => !!soulArt(k) === !!info(k).soul) && !['Sticker', 'Stake', 'Logo'].includes(t.id) && !t.mod;
    const base = keys.includes('c_base');
    // Wee Joker shares Joker's spot on the vanilla sheet, so different art needs a compact sheet.
    const spots = {};
    const shared = keys.some(k => { const c = info(k), at = c.x + ',' + c.y, a = set.cards[k].art || {}, id = (a.b || '') + (a.a || ''); if (spots[at] !== undefined && spots[at] !== id) return true; spots[at] = id; return false; });
    if ((full && !shared) || base) {
      L.original = true; L.cols = t.cols; L.rows = t.rows;
      L.keys = keys;
      for (const k of keys) {
        const c = info(k);
        if (set.cards[k].art) L.cells.push({ x: c.x, y: c.y, img: set.cards[k].art });
        if (c.soul && soulArt(k)) L.cells.push({ x: c.soul.x, y: c.soul.y, img: soulArt(k) });
      }
      let more = 0; const spare = img => { const at = { x: more % t.cols, y: t.rows + Math.floor(more / t.cols) }; more++; L.rows = at.y + 1; L.cells.push({ ...at, img }); return at; };
      for (const k of hidden) { const c = info(k), a = set.cards[k]; if (a.art) L.cells.push({ x: c.x, y: c.y, img: a.art }); hide(k, { x: c.x, y: c.y }, c.soul && a.soul && spare(a.soul)); }
      if (displayed) {
        if (set.iconArt) L.display = spare(set.iconArt);
        else { const c = info(changed.includes(set.iconKey) ? set.iconKey : keys[0]); L.display = { x: c.x, y: c.y }; }
      }
      return L;
    }

    // Compact sheet: only the cards being changed, hovering layers right after their card.
    // Malverk gives the icon the first card's hovering layer, so order the first card to match.
    let order = keys.slice();
    const needsSoul = k => !!soulArt(k) || !!info(k).soul;
    if (displayed) {
      const first = set.iconArt || hidden.includes(set.iconKey) ? order.find(k => !needsSoul(k)) : order.find(k => k === set.iconKey);
      if (first) order = [first, ...order.filter(k => k !== first)];
    }
    const cells = [], stickers = [], pos = {};
    L.keys = order; L.soulKeys = [];
    for (const k of order) {
      pos[k] = cells.length;
      cells.push(set.cards[k].art || null);
      if (set.type === 'Stake') stickers.push(set.cards[k].sticker || null);
      if (needsSoul(k)) { L.soulKeys.push(k); cells.push(soulArt(k) || null); } // null = transparent
    }
    if (!L.soulKeys.length) L.soulKeys = null;
    const spots2 = {}; for (const k of hidden) { const c = set.cards[k]; if (c.art) { pos[k] = cells.length; cells.push(c.art); } if (c.soul && info(k).soul) { spots2[k] = cells.length; cells.push(c.soul); } }
    let iconAt = null;
    if (displayed) {
      if (set.iconArt) { iconAt = cells.length; cells.push(set.iconArt); }
      else { const k = hidden.includes(set.iconKey) || !order.length ? (hidden.includes(set.iconKey) ? set.iconKey : hidden[0]) : order[0]; iconAt = pos[k] ?? spots2[k]; }
    }
    L.cols = Math.min(10, cells.length); L.rows = Math.ceil(cells.length / L.cols);
    const at = i => ({ x: i % L.cols, y: Math.floor(i / L.cols) });
    for (const k of hidden) hide(k, k in pos ? at(pos[k]) : {}, k in spots2 && at(spots2[k]));
    cells.forEach((img, i) => { if (img) L.cells.push({ ...at(i), img }); });
    if (stickers.some(Boolean)) stickers.forEach((img, i) => { if (img) L.stickers.push({ ...at(i), img }); });
    if (iconAt !== null) L.display = at(iconAt);
    return L;
  }

  // ---- Lua -------------------------------------------------------------
  const q = s => "'" + String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\r?\n/g, '\\n') + "'";
  const lines = s => String(s || '').replace(/\r/g, '').replace(/\s+$/, '').split('\n');
  const luaKey = k => /^[A-Za-z_]\w*$/.test(k) ? k : '[' + q(k) + ']';
  const listOf = (arr, pad) => !arr.length ? '{}' : arr.length <= 3 ? '{ ' + arr.map(q).join(', ') + ' }'
    : '{\n' + arr.reduce((l, k) => { const s = q(k) + ',', at = l.length - 1; if (l.length && (l[at] + ' ' + s).length < 88) l[at] += ' ' + s; else l.push(s); return l; }, []).map(s => pad + '    ' + s).join('\n') + '\n' + pad + '}';
  const hex = (s, d) => /^[0-9a-f]{6}$/i.test(String(s || '').replace('#', '')) ? String(s).replace('#', '').toUpperCase() : d;

  function badgeKey(prefix, c) { const s = slug(c.label); return prefix + '_' + (c.own || (/[a-z]/.test(s) || !/\p{L}/u.test(c.label) ? s || 'badge' : codeOf(c.label, 'badge_'))) + (c.badgeColour ? '_' + hex(c.badgeColour, '').toLowerCase() : ''); }

  // Boosters share one name between the art variations: p_arcana_normal_1 -> p_arcana_normal
  const textKey = (type, key) => type === 'Booster' ? key.replace(/_\d+$/, '') : key;

  function textEntry(card, prefix, type, key, pad) {
    const c = { ...card, label: badgeName(type, key, card), own: ownBadge(type, key, card) };
    const out = [];
    if ((c.name || '').trim()) out.push(`${pad}    name = ${q(c.name.trim())},`);
    if ((c.text || '').trim()) out.push(`${pad}    text = {\n${lines(c.text).map(l => `${pad}        ${q(l)},`).join('\n')}\n${pad}    },`);
    if (c.label && CAN_BADGE.includes(type)) out.push(`${pad}    badge = ${q(badgeKey(prefix, c))},`);
    return out.join('\n');
  }
  function textTable(entries, prefix, pad, whole) {      // entries: [{type,key,c}]. A pack's own text looks boosters up by their whole key.
    const seen = new Set(), out = [];
    for (const { type, key, c } of entries) {
      const k = whole ? key : textKey(type, key), body = textEntry(c, prefix, type, key, pad + '    ');
      if (!body || seen.has(k)) continue;
      seen.add(k); out.push(`${pad}    ${luaKey(k)} = {\n${body}\n${pad}    },`);
    }
    return out.length ? `{\n${out.join('\n')}\n${pad}}` : '';
  }

  // The same texts in each language, under the game's name for it. body(language) gives what goes in the table.
  const langTable = (p, pad, body) => {
    const l = packLangs(p).map(x => [gameLang(x), body(x)]).filter(x => x[1]);
    return l.length ? `{\n${l.map(([k, v]) => `${pad}    ${luaKey(k)} = {\n${v}\n${pad}    },`).join('\n')}\n${pad}}` : '';
  };
  // A name for Steamodded to choose from, or just the name when it isn't translated.
  const nameTable = (p, o, k, pad) => {
    const l = packLangs(p).map(x => [gameLang(x), inLang(o, x, k)]).filter(x => x[1]);
    return l.length ? `{\n${[['default', o[k]], ...l].map(([x, v]) => `${pad}    ${luaKey(x)} = ${q(v.trim())},`).join('\n')}\n${pad}}` : q(o[k].trim());
  };
  const textLines = (s, pad) => `{\n${lines(s).map(l => `${pad}    ${q(l)},`).join('\n')}\n${pad}}`;

  // Renames on cards that have no new art: applied by the pack itself.
  const textOnly = p => {
    const seen = new Set(), out = [];
    for (const s of p.sets) if (TEXT_ONLY.includes(s.type)) for (const [key, c] of Object.entries(s.cards))
      if (!hasArt(s.type, c, key) && hasText(c) && key !== 'c_base' && !seen.has(key)) { seen.add(key); out.push({ type: s.type, key, c }); }
    return out;
  };

  function buildLua(b) {
    const prefix = prefixOf(b), out = [`-- ${modName(b).replace(/[\r\n]+/g, ' ')}\n-- Made with Jimbo's Pack Factory\n`], badges = {};
    const addBadge = (type, k, card) => { for (const x of [card, ...langsOf(card).map(l => cardIn(card, l))]) { const c = { ...x, label: badgeName(type, k, x), own: ownBadge(type, k, x) }; if (c.label && CAN_BADGE.includes(type)) badges[badgeKey(prefix, c)] = c; } };
    for (const { pack } of b.items) {
      for (const s of orderedSets(pack)) for (const [k, c] of Object.entries(s.cards)) if (hasArt(s.type, c, k)) addBadge(s.type, k, c);
      for (const e of textOnly(pack)) addBadge(e.type, e.key, e.c);
    }
    const art = b.items.some(x => usable(x.pack).length);
    if (art) out.push(`local AltTexture, TexturePack, Badges = assert(SMODS.load_file('textures.lua'))()\n`);
    for (const [k, c] of Object.entries(art ? badges : {})) {
      const colour = hex(c.badgeColour, '') ? `HEX('${hex(c.badgeColour)}')` : 'get_type_colour(self or card.config, card)';
      out.push(`Badges.${k} = function(self, card, badges)\n    badges[#badges + 1] = create_badge(${c.own ? `localize('${c.own}')` : q(c.label)}, ${colour}, nil, 1.2)\nend\n`);
    }
    for (const { pack, key } of b.items) if (usable(pack).length) out.push(...packLua(pack, key, prefix));
    for (const { pack, key } of b.items) out.push(...skinLua(pack, key, prefix));
    out.push(`-- Light text without a white box in the Mods menu\nSMODS.current_mod.description_loc_vars = function()\n    return { background_colour = G.C.CLEAR, text_colour = G.C.WHITE, scale = ${DESC_SCALE}, shadow = true }\nend\n`);
    if (b.mod.modicon) out.push(`SMODS.Atlas({\n    key = 'modicon',\n    path = 'modicon.png',\n    px = 34,\n    py = 34,\n})\n`);
    return out.join('\n');
  }

  // Card skins go straight to Steamodded: one per suit, with each colour version as a palette.
  function skinLua(p, key, prefix) {
    const names = setKeys(p, key, prefix), out = [], list = a => '{ ' + a.map(q).join(', ') + ' }';
    for (const looks of skinsOf(p)) {
      // Steamodded has a place for translated palette names but looks for them under another key, so they're put there too.
      const fixed = looks.some(s => (s.look || '').trim() && packLangs(p).some(x => inLang(s, x, 'look')));
      for (const s of looks) out.push(`SMODS.Atlas({\n    key = ${q(names[s.id])},\n    path = ${q(names[s.id] + '.png')},\n    px = 71,\n    py = 95,\n})\n`);
      for (const [suit] of SUITS) {
        const used = {}, pals = looks.map(s => {
          const ranks = artKeys(s).filter(k => k[0] === suit[0]).map(k => RANK[k[2]] || k[2]); if (!ranks.length) return '';
          // Steamodded shows its own translated names for lc and hc, and any other key as it is.
          let id = (s.look || '').trim() || (s.hc ? 'hc' : 'lc'), n = 2; const first = id; while (used[id]) id = first + ' ' + n++; used[id] = 1;
          const colour = hex((s.colours || {})[suit], '');
          return `        {\n            key = ${q(id)},\n            ranks = ${list(ranks)},\n            display_ranks = ${list([...ranks].reverse())},\n            atlas = ${q(prefix + '_' + names[s.id])},\n            pos_style = 'deck',${s.hc ? '\n            hc_default = true,' : ''}${colour ? `\n            colour = HEX(${q(colour)}),` : (s.look || '').trim() && s.hc ? `\n            colour = G.C.SO_2.${suit},` : ''}${fixed && (s.look || '').trim() && packLangs(p).some(x => inLang(s, x, 'look')) ? `\n            loc_txt = ${nameTable(p, s, 'look', '            ')},` : ''}\n        },`;
        }).filter(Boolean);
        if (pals.length) out.push(`SMODS.DeckSkin({\n    key = ${q(names[looks[0].id] + '_' + suit.toLowerCase())},\n    suit = ${q(suit)},\n    loc_txt = ${(looks[0].name || '').trim() ? nameTable(p, looks[0], 'name', '    ') : q('My Card Skin')},\n    palettes = {\n${pals.join('\n')}\n    },${fixed ? `\n    process_loc_text = function(self)\n        SMODS.DeckSkin.process_loc_text(self)\n        local names = G.localization.misc.collab_palettes[self.key]\n        for i in ipairs(self.palettes) do names[i] = names[i .. ''] end\n    end,` : ''}\n})\n`);
      }
    }
    return out;
  }

  function packLua(p, key, prefix) {
    const names = setKeys(p, key, prefix), order = orderedSets(p), extra = textOnly(p), out = [];
    for (const s of order) {
      const L = layoutOf(s, isIconVariant(p, s)), k = names[s.id], a = []; let words = () => '';
      a.push(`    key = ${q(k)},`, `    set = ${q(setOf(s.type))},`, `    path = ${q(k + '.png')},`);
      const t = TYPE[s.type]; if (t.mod) a.push(`    needs = ${q(t.mod)},`);
      if (s.type === 'Logo' || t.mod && (t.w !== 71 || t.h !== 95)) a.push(`    px = ${L.w},`, `    py = ${L.h},`);
      if (L.frames) a.push(`    frames = ${L.frames},`);
      if (L.original) a.push('    original_sheet = true,');
      if (L.keys) a.push(`    keys = ${listOf(L.keys, '    ')},`);
      if (L.soulKeys) a.push(`    soul_keys = ${listOf(L.soulKeys, '    ')},`);
      if (L.soulFile) a.push(`    soul = ${q(k + '_soul.png')},`);
      if (L.stickers.length) a.push('    stickers = true,');
      if (L.display) a.push(`    display_pos = { x = ${L.display.x}, y = ${L.display.y} },`);
      for (const kind of ['locked', 'undiscovered']) {
        const at = p => `x = ${p.x}, y = ${p.y}`, l = Object.entries(L.hidden).filter(([x]) => cardInfo(s.type, x).hidden === kind).map(([, h]) => `${s.type} = { ${[h.x === undefined ? '' : at(h), h.mark ? `mark = { ${at(h.mark)} }` : h.mark === false ? 'mark = false' : ''].filter(Boolean).join(', ')} }`);
        if (l.length) a.push(`    ${kind}_art = { ${l.join(', ')} },`);
      }
      if (CAN_RENAME.includes(s.type)) {
        const l = artKeys(s).filter(x => x !== 'c_base').map(key => ({ type: s.type, key, c: s.cards[key] })), t = textTable(l, prefix, '    ');
        words = x => textTable(wordy(s.type, l).map(e => ({ ...e, c: cardIn(e.c, x) })), prefix, '            ');
        if (t) a.push(`    localization = ${t},`);
      }
      const extra = (name, of) => { const l = artKeys(s).map(k => [k, of(s.cards[k])]).filter(x => x[1]); if (l.length) a.push(`    ${name} = {\n${l.map(([k, v]) => `        ${luaKey(k)} = ${v},`).join('\n')}\n    },`); };
      if (s.type === 'Blind') extra('blind_colours', c => hex(c.colour, '') && `HEX('${hex(c.colour)}')`);
      extra('hover_moves', c => c.soul && canSoul(s.type) && MOVES.some(m => m[0] && m[0] === c.move) && q(c.move));
      a.push(`    loc_txt = { name = ${q(s.name || nameOf(s.type))} },`);
      const tr = langTable(p, '    ', x => { const n = inLang(s, x, 'name'), t = words(x); return [n && `            name = ${q(n)},`, t && `            localization = ${t},`].filter(Boolean).join('\n'); });
      if (tr) a.push(`    translations = ${tr},`);
      out.push(`AltTexture({\n${a.join('\n')}\n})\n`);
    }
    const a = [`    key = ${q(key)},`, `    textures = ${listOf(order.map(s => prefix + '_' + names[s.id]), '    ')},`];
    const off = order.filter(s => !startsOn(p, s));
    if (off.length) a.push(`    toggle_textures = ${listOf(off.map(s => prefix + '_' + names[s.id]), '    ')},`);
    if (p.dynamicIcon && order.length > 1 && order.filter(s => isIconVariant(p, s)).length > 1) a.push('    dynamic_display = true,');
    const loc = textTable(extra, prefix, '        ', true);
    if (loc) a.push('    localization = true,');
    const desc = lines(p.packText || T('A custom texture pack'));
    a.push(`    loc_txt = {\n        name = ${q(p.name || T('My Texture Pack'))},\n        text = {\n${desc.map(l => '            ' + q(l) + ',').join('\n')}\n        },${loc ? `\n        localization = ${loc},` : ''}\n    },`);
    const tr = langTable(p, '    ', x => { const n = inLang(p, x, 'name'), d = inLang(p, x, 'packText'), t = textTable(extra.map(e => ({ ...e, c: cardIn(e.c, x) })), prefix, '            ', true); return [n && `            name = ${q(n)},`, d && `            text = ${textLines(d, '            ')},`, t && `            localization = ${t},`].filter(Boolean).join('\n'); });
    if (tr) a.push(`    translations = ${tr},`);
    out.push(`TexturePack({\n${a.join('\n')}\n})\n`);
    return out;
  }

  // The Mods menu shows colours and effects for descriptions that come from a localization file. main.lua makes its
  // box see-through and its text light and this much bigger, like descriptions without colours. Steamodded leaves two
  // things out of that: text with its own size, and text with an effect or a box but no colour, which would stay dark.
  const DESC_SCALE = 1.2;
  const lightText = l => l.replace(/\{([^{}]+)\}/g, (_, c) => {
    const codes = c.split(',').map(x => /^s:\d*\.?\d+$/.test(x) ? 's:' + +(x.slice(2) * DESC_SCALE).toFixed(3) : x), has = k => codes.some(x => x.startsWith(k + ':'));
    return `{${(has('E') || has('B') || has('X')) && !has('C') && !has('V') ? 'C:white,' : ''}${codes.join(',')}}`;
  });
  // Every mod ends its description with where it was made. It's added on export, never to the artist's own text, so
  // opening a mod here again and downloading it doesn't add it twice. The
  // empty line above it holds a space, so there's something to give it height in the game.
  const SITE = 'jimbospackfactory.com';
  const modDesc = (b, text = modText(b)) => `${lines(text.trim() ? text : T('A texture pack.')).join('\n')}\n \n{s:0.8}Made with {C:attention,s:0.8}Jimbo's Pack Factory{}\n{C:blue,s:0.8}${SITE}{}`;
  // The mod's own name and description in a language, or null when neither is translated. A mod that takes them from its pack takes the translations too.
  const modLangs = b => LANGS.filter(l => b.items.some(x => packLangs(x.pack).includes(l)));
  function modIn(b, l) {
    const p = b.items[0] && b.items[0].pack; if (!p || !modLangs(b).includes(l)) return null;
    const name = (b.mod.name || '').trim() ? inLang(b.mod, l, 'name') : inLang(p, l, 'name');
    const text = (b.mod.desc || '').trim() ? inLang(b.mod, l, 'desc') : b.items.length === 1 ? inLang(p, l, 'packText') : '';
    return name || text ? { name: name.trim() || modName(b), text: text || modText(b) } : null;
  }
  // -> { default, fr, ... }: what goes in the mod's localization folder.
  const buildLocs = b => Object.fromEntries([['default', buildLoc(b)], ...modLangs(b).map(l => [gameLang(l), modIn(b, l)]).filter(x => x[1]).map(([l, m]) => [l, buildLoc(b, m)])]);
  function buildLoc(b, m = { name: modName(b), text: modText(b) }) {
    return `return {\n    descriptions = {\n        Mod = {\n            ${luaKey(idOf(b))} = {\n                name = ${q(m.name)},\n                text = {\n${lines(modDesc(b, m.text)).map(l => '                    ' + q(lightText(l)) + ',').join('\n')}\n                },\n            },\n        },\n    },\n}\n`;
  }

  function buildJson(b) {
    const plain = modText(b).replace(/\{[^}]*\}/g, '').replace(/\s+/g, ' ').trim() || T('A texture pack.');
    const p = b.mod, j = {
      id: idOf(b), name: modName(b), display_name: p.badgeLabel || modName(b),
      author: (p.author || 'Unknown').split(',').map(s => s.trim()).filter(Boolean),
      description: `${plain}${/[.!?]$/.test(plain) ? '' : '.'} Made with Jimbo's Pack Factory: https://${SITE}/`,
      prefix: prefixOf(b), main_file: 'main.lua', version: p.version || '1.0.0', priority: 0,
      badge_colour: hex(p.badgeColour, '3FC7EB'), badge_text_colour: hex(p.badgeText, 'FFFFFF'),
      dependencies: []
    };
    return JSON.stringify(j, null, 2) + '\n';
  }

  // ---- Checks ----------------------------------------------------------
  // level 'stop' blocks the download; 'warn' and 'tip' do not.
  function check(b) {
    const out = [], add = (level, msg) => out.push({ level, msg, where: 'mod' }), p = b.mod;
    if (!b.items.length) add('stop', T('Choose at least one pack to put in the mod.'));
    if (!(p.author || '').trim()) add('stop', T('Add an author name.'));
    if (p.modId && !/^[A-Za-z0-9_-]+$/.test(p.modId)) add('stop', T('The mod ID can only use letters, numbers, _ and -.'));
    if (/^(malverk|steamodded|balatro|lovely)$/i.test(idOf(b)) || /^(malverk|smods|alt_tex|texpack|b|c|j|m|p|v|e)$/i.test(prefixOf(b))) add('stop', T('"{prefix}" is already used by the game or another mod. Pick a different name or prefix.', { prefix: prefixOf(b) }));
    if (!/^\d+\.\d+\.\d+([~.a-zA-Z0-9-]*)$/.test(p.version || '')) add('stop', T('The version should look like 1.0.0.'));
    // Only the Mods menu shows a name when there's nothing but card skins, so that's the one to ask for.
    const first = b.items[0] && b.items[0].pack; if (first && !(p.name || '').trim() && !(first.name || '').trim() && onlySkins(first)) add('stop', T('Give your mod a name.'));
    for (const { pack } of b.items) if (pack.by && pack.by !== p.author) add('tip', T('"{pack}" is by {author}. Ask before you share it, and credit them.', { pack: pack.name, author: pack.by }));
    const other = [...new Set(b.items.flatMap(x => filled(x.pack)).map(s => TYPE[s.type].modName).filter(Boolean))];
    if (other.length) add('tip', N(other.length, 'Players only see your {mods} cards if they have that mod. Everything else works without it.', 'Players only see your {mods} cards if they have those mods. Everything else works without them.', { mods: and(other) }));
    for (const { pack } of b.items) for (const x of checkPack(pack, p)) out.push({ ...x, pack: pack.id, msg: b.items.length > 1 ? `${pack.name || T('Unnamed pack')}: ${x.msg}` : x.msg });
    return out;
  }
  const lower = s => I18N.lang !== 'en' ? s : s.toLowerCase(); // Other languages have capitals inside, or none.
  const onlySkins = p => filled(p).length > 0 && !usable(p).length;
  function checkPack(p, mod) {
    const out = [], add = (level, msg, where) => out.push({ level, msg, where });
    const u = usable(p), all = filled(p), skins = skinsOf(p);
    if (!(p.name || '').trim() && !onlySkins(p)) add('stop', T('Give your pack a name.'), 'info');
    if (!all.length) add('stop', T('Add art to at least one card.'), 'cards');
    if (u.length && !(p.packText || '').trim()) add('tip', T('There is no description for the Textures menu.'), 'info');

    for (const [s] of skins) if (!(s.name || '').trim() || [TYPE.Skin.label, EN.label.Skin].includes(s.name)) add('tip', T('Give your card skin its own name. Players see it under Customize Deck.'), 'cards');
    for (const s of p.sets) {
      const keys = artKeys(s), label = s.name || nameOf(s.type);
      if (!keys.length) { if (Object.keys(s.cards).length === 0) add('tip', T('"{name}" has no cards, so it will be left out.', { name: label }), 'cards'); }
      const orphan = Object.entries(s.cards).filter(([k, c]) => !c.art && hasText(c) && !TEXT_ONLY.includes(s.type));
      if (orphan.length) add('warn', T('"{name}": {cards} has new text but no art. Malverk can only change the text of {type} that have new art.', { name: label, cards: orphan.map(([k]) => cardInfo(s.type, k).name).join(I18N.comma), type: lower(TYPE[s.type].label) }), 'cards');
      if (!keys.length) continue;
      if (CAN_SOUL.includes(s.type)) {
        const flat = keys.filter(k => cardInfo(s.type, k).soul && !cardInfo(s.type, k).hidden && !s.cards[k].soul);
        if (flat.length) add('warn', N(flat.length, '"{name}": {cards} normally has a hovering layer. Without one, only the card itself will show.', '"{name}": {cards} normally have a hovering layer. Without one, only the card itself will show.', { name: label, cards: flat.map(k => cardInfo(s.type, k).name).join(I18N.comma) }), 'cards');
      }
      if (s.type === 'Stake') {
        const st = keys.filter(k => s.cards[k].sticker);
        if (st.length && st.length < keys.length) add('stop', T('"{name}": add a Joker sticker to every stake you changed, or to none. The others would turn invisible.', { name: label }), 'cards');
      }
      if (s.type === 'Booster') {
        const names = {};
        for (const k of keys) { const c = s.cards[k]; if (hasText(c)) (names[textKey('Booster', k)] = names[textKey('Booster', k)] || new Set()).add((c.name || '') + '|' + (c.text || '')); }
        if (Object.values(names).some(x => x.size > 1)) add('warn', T('"{name}": booster packs of the same kind share one name, so only the first name you gave each kind is used.', { name: label }), 'cards');
      }
    }

    for (const s of p.sets) for (const [k, c] of Object.entries(s.cards)) if (CAN_RENAME.includes(s.type)) {
      const t = codeTrouble(s.type, k, c.text), n = cardInfo(s.type, k).name;
      if (t.missing.length) add('warn', N(t.missing.length, "{card}: the new description leaves out {codes}, so players won't see that number.", "{card}: the new description leaves out {codes}, so players won't see those numbers.", { card: n, codes: t.missing.map(x => `#${x}#`).join(I18N.comma) }), 'cards');
      if (t.unknown.length) add('warn', T('{card} has no {codes}, so the game will show "ERROR" there.', { card: n, codes: or(t.unknown.map(x => `#${x}#`)) }), 'cards');
    }

    for (const l of packLangs(p)) {
      const name = I18N.LANGS.find(x => x[0] === l)[1], texts = textsOf(p, mod), done = texts.filter(x => isDone(x, l)).length, where = 'words:' + l;
      for (const x of texts) {
        const t = trTrouble(x, l), card = () => `${name}, ${cardInfo(x.type, x.key).name}`, codes = c => c.map(n => `#${n}#`);
        if (t.missing.length) add('warn', T('{card}: the translation leaves out {codes}.', { card: card(), codes: codes(t.missing).join(I18N.comma) }), where);
        if (t.unknown.length) add('warn', T('{card} has no {codes}, so the game will show "ERROR" there.', { card: card(), codes: or(codes(t.unknown)) }), where);
      }
      if (done < texts.length) add('tip', T('{language}: {done} of {all} texts translated. Players see your main text for the rest.', { language: name, done, all: texts.length }), where);
    }

    // Same card in two sets that both start on: the later one wins.
    const owner = {}, clash = new Set();
    for (const s of orderedSets(p)) if (startsOn(p, s)) for (const k of artKeys(s)) {
      if (owner[k] && !clash.has(owner[k].id + s.id)) { clash.add(owner[k].id + s.id); add('warn', T('"{first}" and "{second}" both change some of the same cards and both start on. "{second}" will win.', { first: owner[k].name, second: s.name }), 'variants'); }
      owner[k] = s;
    }
    const icon = iconSetOf(p);
    if (icon && icon.iconArt && !['Blind'].includes(icon.type)) {
      const L = layoutOf(icon, true);
      if (L.soulKeys && L.soulKeys.includes(L.keys[0])) add('warn', T('Every card in "{name}" hovers, so Malverk will draw {card}\'s hovering layer over your custom pack icon.', { name: icon.name, card: cardInfo(icon.type, L.keys[0]).name }), 'variants');
    }
    return out;
  }

  // What each card looks like with a given selection of sets enabled.
  function resolved(p, on) {
    const out = {};
    for (const s of orderedSets(p)) if (on.has(s.id)) for (const k of artKeys(s)) out[s.type + ':' + k] = { set: s, key: k, card: s.cards[k] };
    return out;
  }

  const api = { CARD, TEXT, speak, englishName, lower, nameOf, setOf, like, canSoul, MOVES, SUITS, RUNTIME, lookOf, isSkin, filled, skinsOf, SHOWN, hasArt, original, badgeName, codeTrouble, normalise, startsOn, newPack, newMod, addPack, bundle, fromV1, modName, modText, modDesc, checkPack, buildLoc, buildLocs, ownName, LANGS, inLang, translate, textsOf, isDone, packLangs, trTrouble, langsOf, TYPES, TYPE, CAN_SOUL, CAN_RENAME, CAN_BADGE, TEXT_ONLY, cardInfo, slug, hasText, newId, newSet, prefixOf, idOf, artKeys, setKeys, usable, iconSetOf, orderedSets, isIconVariant, malverkIcon, layoutOf, buildLua, buildJson, check, resolved, lines, textKey, hex };
  root.PM = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
