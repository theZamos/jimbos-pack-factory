// Cards added by other mods. The Pack Factory Exporter mod writes them to a file, and this turns that file into
// card types like the game's own. Like engine.js, nothing in here touches the page.
(function (root) {
  const PM = root.PM || require('./engine.js');
  const { T } = root.I18N || require('./i18n.js');
  const MODS = PM.MODS = {};               // {mod id: the cleaned file}
  const BAD = /[<>"]/g, clean = (s, n = 200) => typeof s === 'string' ? s.replace(BAD, '').slice(0, n) : '';
  const list = a => Array.isArray(a) ? a : [], int = (n, lo, hi) => Number.isInteger(n) && n >= lo && n <= hi;
  // Keys end up in Lua and in the page. These signs mean something in one of them.
  const goodKey = k => typeof k === 'string' && k.length < 160 && !/[<>"&|:/\\\s]/.test(k.replace(/ /g, '')) && k.trim() === k && !!k;
  const text = s => typeof s === 'string' ? s.slice(0, 2000) : '';
  const typeId = (mod, t) => mod.replace(/[^\w-]/g, '_') + '/' + t.set + (t.w === 71 && t.h === 95 ? '' : `/${t.w}x${t.h}`);

  // What the site can edit so far. "like" is the game's own type that behaves the same way.
  const like = t => t.set === 'Joker' || t.set === 'Voucher' ? t.set : t.consumable ? 'Tarot' : '';

  // Checks a file and keeps only what's needed. Reads both the exporter's files and the copies in saved packs.
  function readCards(o) {
    if (!o || o.format !== 'pack-factory-cards') throw new Error(T("That file isn't from the Pack Factory Exporter mod."));
    if (o.version !== 1) throw new Error(T('That file is from a newer exporter. Reload this page and try again.'));
    const m = o.mod || {}; if (!goodKey(m.id)) throw new Error(T("That file doesn't say which mod it's from."));
    const out = { format: o.format, version: 1, mod: { id: m.id, name: clean(m.name, 80).trim() || m.id, version: clean(m.version, 40), author: list(m.author).map(a => clean(a, 80)).filter(Boolean) }, colours: {}, types: [], others: [] };
    for (const [k, v] of Object.entries(o.colours || {})) if (/^\w{1,60}$/.test(k) && PM.hex(v, '')) out.colours[k.toLowerCase()] = PM.hex(v);
    for (const x of list(o.others)) if (x && clean(x.label) && int(x.n, 1, 99999)) out.others.push({ label: clean(x.label), n: x.n });
    for (const t of list(o.types)) {
      if (!t || !goodKey(t.set) || !int(t.w, 1, 1000) || !int(t.h, 1, 1000) || !int(t.columns, 1, 500) || !int(t.rows, 1, 2000)) continue;
      const cards = list(t.cards).filter(c => c && goodKey(c.key)), label = clean(t.label, 60) || t.set; if (!cards.length) continue;
      if (!like(t)) { out.others.push({ label, n: cards.length }); continue; }
      const spot = n => int(n, 0, t.columns * t.rows - 1) ? n : null, seen = new Set();
      out.types.push({
        set: t.set, label, w: t.w, h: t.h, columns: t.columns, rows: t.rows, consumable: !!t.consumable, colour: PM.hex(t.colour, ''),
        ...(typeof t.sheet === 'string' && /^[A-Za-z0-9+/=]+$/.test(t.sheet) ? { sheet: t.sheet } : {}),
        cards: cards.filter(c => !seen.has(c.key) && seen.add(c.key)).map(c => ({
          key: c.key, name: text(c.name).replace(/\{[^}]*\}/g, '') || c.key, text: list(c.text).map(text), vars: list(c.vars).map(v => text(String(v ?? ''))), cols: list(c.cols).map(x => PM.hex(x, 'FFFFFF')),
          badge: text(c.badge), badgeColour: PM.hex(c.badgeColour, ''), at: spot(c.at), ...(c.soul !== undefined && { soul: spot(c.soul) }), ...(c.fixed && { fixed: true }), ...(c.shown && int(c.shown.h, 1, t.h - 1) && { shown: { h: c.shown.h } })
        }))
      });
    }
    return out;
  }

  // Puts a mod's cards in the lists the rest of the site reads. Adding a mod again replaces it.
  function addCards(o) {
    dropTypes(o.mod.id); MODS[o.mod.id] = o;
    for (const t of o.types) {
      const id = typeId(o.mod.id, t), base = like(t), at = n => n === null || n === undefined ? [null, null] : [n % t.columns, Math.floor(n / t.columns)];
      const label = t.w === 71 && t.h === 95 ? t.label : `${t.label} (${t.w}x${t.h})`;
      const type = { id, set: t.set, mod: o.mod.id, modName: o.mod.name, like: base, label, title: `${o.mod.name} ${label}`, file: id, w: t.w, h: t.h, cols: t.columns, rows: t.rows, colour: t.colour, cards: [] };
      PM.TEXT[id] = {};
      for (const c of t.cards) {
        const [x, y] = at(c.at), [sx, sy] = at(c.soul), hovers = c.soul !== undefined;
        type.cards.push(hovers ? [c.key, c.name, x, y, sx, sy] : [c.key, c.name, x, y]);
        PM.CARD[id + ':' + c.key] = { key: c.key, name: c.name, x, y, soul: hovers ? { x: sx, y: sy } : null, fixed: !!c.fixed };
        // A mod can fail to give its numbers. The codes still work in the game, so they count as real.
        const vars = c.vars.slice(); for (const m of c.text.join(' ').matchAll(/#(\d{1,2})#/g)) while (vars.length < +m[1]) vars.push('?');
        PM.TEXT[id][c.key] = [c.name, c.text, vars, c.cols, c.badge, c.badgeColour];
        if (c.shown) PM.SHOWN[c.key] = { top: c.shown.h, of: t.h };
      }
      PM.TYPES.push(type); PM.TYPE[id] = type;
      for (const l of [PM.CAN_SOUL, PM.CAN_RENAME, PM.CAN_BADGE, PM.TEXT_ONLY]) if (l.includes(base)) l.push(id);
    }
    return PM.TYPES.filter(t => t.mod === o.mod.id);
  }
  function dropTypes(mod) {
    for (const t of PM.TYPES.filter(t => t.mod === mod)) {
      PM.TYPES.splice(PM.TYPES.indexOf(t), 1); delete PM.TYPE[t.id]; delete PM.TEXT[t.id];
      for (const [k] of t.cards) { delete PM.CARD[t.id + ':' + k]; delete PM.SHOWN[k]; }
      for (const l of [PM.CAN_SOUL, PM.CAN_RENAME, PM.CAN_BADGE, PM.TEXT_ONLY]) if (l.includes(t.id)) l.splice(l.indexOf(t.id), 1);
    }
  }
  const removeCards = mod => { dropTypes(mod); delete MODS[mod]; };

  // Brings back cards that a pack changes but a mod's file doesn't have, so opening either never loses any art.
  // They have no place on the sheet, so there's no original picture to show.
  function mergeCards(now, old, packs) {
    const out = { ...now, types: now.types.map(t => ({ ...t, cards: t.cards.slice() })) };
    for (const t of old.types) {
      const id = typeId(old.mod.id, t), used = t.cards.filter(c => packs.some(p => p.sets.some(s => s.type === id && s.cards[c.key]))); if (!used.length) continue;
      let into = out.types.find(x => typeId(now.mod.id, x) === id); if (!into) { const { sheet, ...rest } = t; into = { ...rest, cards: [] }; out.types.push(into); }
      for (const c of used) if (!into.cards.some(x => x.key === c.key)) into.cards.push({ ...c, at: null, ...(c.soul !== undefined && { soul: null }) });
    }
    return out;
  }

  // The mods a pack changes cards of, without their art: enough to open the pack somewhere else.
  const modsIn = packs => [...new Set(packs.flatMap(p => p.sets.map(s => (PM.TYPE[s.type] || {}).mod)).filter(Boolean))];
  const cardFiles = packs => modsIn(packs).map(id => {
    const { others, ...o } = MODS[id], used = new Set(packs.flatMap(p => p.sets.map(s => s.type)));
    return { ...o, types: o.types.filter(t => used.has(typeId(id, t))).map(({ sheet, ...t }) => t) };
  });

  Object.assign(PM, { readCards, addCards, removeCards, mergeCards, modsIn, cardFiles });
  if (typeof module !== 'undefined') module.exports = PM;
})(typeof window !== 'undefined' ? window : globalThis);
