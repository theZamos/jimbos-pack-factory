// The interface. Every change goes through commit(), which handles undo and autosave.
(function () {
  const $ = s => document.querySelector(s), esc = PT.esc, { T, N, K } = I18N;
  const TABS = [['cards', K('Textures')], ['variants', K('Variants')], ['info', K('Pack info')], ['mod', K('Make a mod')]];
  // Playing cards come first in lists. The order in PM.TYPES also decides how files are recognised, so it stays as it is.
  // Cards from other mods come last.
  const typeList = () => [PM.TYPE.Skin, ...PM.TYPES.filter(t => t.id !== 'Skin')];
  // D is everything saved in this browser. P is the pack being edited and M the mod on the last tab.
  let D = { packs: [PM.newPack()], mods: [], pack: '', mod: '' }, P, M, undo = [], redo = [];
  const bind = () => { if (!D.packs.length) D.packs.push(PM.newPack()); P = D.packs.find(p => p.id === D.pack) || D.packs[0]; D.pack = P.id; M = D.mods.find(m => m.id === D.mod) || D.mods.find(m => m.packs.some(x => x.id === P.id)) || null; D.mod = M ? M.id : ''; };
  bind();
  const S = { tab: 'cards', type: 'Joker', set: '', show: 'all', find: '', on: null, dialog: null, queue: [], code: 'main.lua', edit: '', pick: null, open: {}, lang: '', left: false };

  // Strings are shared between copies, so undo steps stay cheap even with lots of art.
  const clone = o => Array.isArray(o) ? o.map(clone) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, clone(v)])) : o;
  let saveT, stored = []; const dirty = new Set();
  const save = all => {
    (all ? D.packs : [P]).forEach(p => dirty.add(p.id)); clearTimeout(saveT);
    saveT = setTimeout(async () => {
      const ids = D.packs.map(p => p.id), put = [['state', { v: 2, ids, mods: D.mods, pack: D.pack, mod: D.mod, cards: Object.keys(PM.MODS) }], ...D.packs.filter(p => dirty.has(p.id)).map(p => ['pack:' + p.id, p])], del = stored.filter(x => !ids.includes(x)).map(x => 'pack:' + x);
      dirty.clear(); try { await PF.saveAll(put, del); stored = ids; } catch { toast(T('This browser won\'t autosave. Use "Save file" under My packs to keep your work.'), true); }
    }, 400);
  };
  const mark = () => { undo.push(clone(D)); if (undo.length > 60) undo.shift(); redo = []; };
  const commit = (f, all) => { mark(); const r = f(); bind(); PM.normalise(P); S.on = null; save(all); render(); return r; };
  const step = (from, to) => { if (!from.length) return; to.push(D); D = from.pop(); bind(); S.on = null; S.pick = null; S.edit = ''; save(true); render(); };
  const bundle = (m = M) => PM.bundle(m, D.packs);
  const modOf = p => M && M.packs.some(x => x.id === p.id) ? M : D.mods.find(m => m.packs.some(x => x.id === p.id));
  const toast = (msg, bad) => { const d = document.createElement('div'); d.textContent = msg; if (bad) d.className = 'bad'; $('#toasts').append(d); setTimeout(() => d.remove(), Math.max(4200, msg.length * 75)); };
  const btn = (act, label, cls = '', arg = '', extra = '') => `<button type="button" class="btn ${cls}" data-act="${act}" data-arg="${esc(arg)}" ${extra}>${label}</button>`;
  // A 1x and a 2x button for saving a picture.
  const saver = (act, label, arg = '') => `<div class="saver" role="group" aria-label="${esc(label)}"><span>${label}</span>${[1, 2].map(n => btn(act, n + 'x', 'small grey', n + '|' + arg, `aria-label="${esc(T('{label} at {n}x', { label, n }))}"`)).join('')}</div>`;
  const toggle = (act, arg, on, label, role = 'checkbox') => `<button type="button" class="tog" role="${role}" aria-checked="${!!on}" data-act="${act}" data-arg="${esc(arg)}"><i></i><span>${label}</span></button>`;
  const more = (id, label, body, open) => `<details data-open="${id}" ${S.open[id] ?? open ? 'open' : ''}><summary>${label}</summary><div class="stack">${body}</div></details>`;
  const sizes = t => T('{small} or {big} pixels', { small: `${t.w} × ${t.h}`, big: `${t.w * 2} × ${t.h * 2}` });
  // What one thing of each type is called, in English. Other languages say "card" or "picture" instead of {noun}, because its form would depend on the sentence.
  const NOUN = { Joker: 'Joker', Voucher: 'voucher', Booster: 'booster pack', Back: 'deck', Seal: 'seal', Skin: 'playing card', Tag: 'tag', Blind: 'blind', Stake: 'stake', Sticker: 'sticker', Logo: 'logo' }, noun = t => NOUN[PM.like(t)] || 'card', cap = x => x[0].toUpperCase() + x.slice(1);
  const sizeNote = k => { const z = PM.SHOWN[k]; return !z ? '' : z.size ? ' ' + T('The game shows this card smaller than the others.') : ' ' + T('The game only shows the top {n} pixels ({big} at 2x).', { n: Math.round(z.top), big: Math.round(z.top * 2) }); };
  const cardsN = n => N(n, '{n} card', '{n} cards'), picturesN = n => N(n, '{n} picture', '{n} pictures');

  // ---- Text, drawn the way the game draws it ---------------------------
  const badge = (label, col, text = 'ffffff') => `<span class="gb" style="background:#${PM.hex(col, '5f7377')};color:#${PM.hex(text, 'FFFFFF')}">${PT.moving(label, 'float', .396)}</span>`;
  const cardTip = (type, key, c) => {
    const o = PM.original(type, key) || {}, own = (c.text || '').trim(), i = PM.cardInfo(type, key), label = PM.CAN_BADGE.includes(type) ? PM.badgeName(type, key, c) || o.badge : o.badge;
    const body = [o.before, own ? c.text : o.text, o.after].filter(Boolean).join('\n');
    const col = type === 'Blind' && PM.hex(c.colour || o.colour, '');
    return `<div class="gt"><div class="gt-in" ${col ? `style="background:color-mix(in srgb,#${col} 60%,#374244)"` : ''}>${PT.title((c.name || '').trim() || o.name || i.name)}${body ? `<div class="gt-d">${PT.render(body, o)}</div>` : ''}${label ? `<div>${badge(label, c.badgeColour || o.badgeColour)}</div>` : ''}</div></div>`;
  };
  const packTip = () => {
    const m = modOf(P) || PM.newMod();
    const n = {}; const kind = {}; for (const s of PM.usable(P)) { const t = PM.setOf(s.type); kind[t] = kind[t] || PM.TYPE[s.type]; n[t] = (n[t] || 0) + PM.artKeys(s).length; }
    const col = { Joker: '#708b91', Tarot: '#a782d1', Planet: '#13afce', Spectral: '#4584fa', Voucher: '#fd682b', Enhanced: '#8389dd' };
    return `<div class="gt pack"><div class="gt-in">${PT.title(P.name || T('My Texture Pack'), .5)}<div class="gt-d"><div>${PT.render(P.packText || T('A custom texture pack'))}</div></div>
      <div class="gt-d chg"><div>${Object.entries(n).map(([t, c]) => `<div>Changes ${c} <span style="color:${col[t] || (kind[t].colour ? '#' + kind[t].colour : '#ff9a00')}">${(PM.TYPE[t] || kind[t]).label}</span></div>`).join('') || T('No cards yet')}</div></div><div>${badge(m.badgeLabel || (modOf(P) ? PM.modName(bundle(m)) : P.name || T('My Texture Pack')), m.badgeColour, m.badgeText)}</div></div></div>`;
  };

  const modIcon = () => M.modicon ? `<span class="pic" style="--w:34;--h:34">${imgTag(M.modicon)}</span>` : PF.game ? `<span class="pic" style="--w:34;--h:34">${orig('Tag', 0, 0)}</span>` : '<span class="pic none" style="--w:34;--h:34"></span>';
  const modTip = () => { const b = bundle(), a = M.author.split(',').map(x => x.trim()).filter(Boolean); return `<div class="gt pack"><div class="gt-in">${PT.title(PM.modName(b), .5)}<div class="moddesc"><div class="auth">${a.length > 1 ? T('Authors') : T('Author')}: ${esc(a.join(', ') || T('Unknown'))}</div><div class="gt-d"><div>${PT.render(PM.modDesc(b))}</div></div></div></div></div>`; };

  // A text box that reads like the game until you click it, then shows the codes.
  const PICK = [['attention', K('orange')], ['red', K('red')], ['blue', K('blue')], ['green', K('green')], ['money', K('money')], ['gold', K('gold')], ['purple', K('purple')], ['tarot', K('tarot')], ['planet', K('planet')], ['spectral', K('spectral')], ['legendary', K('legendary')], ['enhanced', K('enhanced')], ['inactive', K('faded')], ['white', K('white')], ['edition', K('pastel shift')], ['dark_edition', K('colour shift')]];
  const FX = [['E|1', K('wavy'), '{E:1,C:white}'], ['E|2', K('bouncy'), '{E:2,C:white}'], ['s|0.8', K('small'), '{s:0.85,C:white}'], ['s|1.3', K('big'), '{s:1.2,C:white}'], ['u|', K('underline'), '{u:white,C:white}'], ['st|', K('strikethrough'), '{st:white,C:white}', K('strike')], ['O|', K('outline'), '{O:374244,C:white}'], ['X|', K('box'), '{X:mult,C:white}']];
  const field = (id, bind, label, raw, shown, extra = '', lang = '') => `<div class="rf ${S.edit === id ? 'editing' : ''}" data-rf="${id}"><span class="lab" id="${id}-l">${label}</span>
    <button type="button" class="rf-show" data-act="rfedit" data-arg="${id}" aria-describedby="${id}-l"><span class="rf-text" ${shown.startsWith('<span class="ph"') ? '' : lang}>${shown}</span><span class="rf-pen">${T('Edit')}</span></button>
    <div class="rf-edit stack">${extra}<div class="hl" ${lang}><pre aria-hidden="true">${PT.hiText(raw)}\n</pre><textarea id="${id}" ${bind} aria-labelledby="${id}-l" rows="3" spellcheck="false">${esc(raw)}</textarea></div>
      <p class="hint">${T('Select some text, then choose colours and effects. You can combine them.')}</p>
      <div class="chips" role="group" aria-label="${esc(T('Colours'))}">${PICK.map(([c, n]) => `<button type="button" style="background:${PT.COL[c].slice(0, 7) === 'var(--e' || PT.COL[c].slice(0, 7) === 'var(--d' ? PT.COL[c] : PT.COL[c].slice(0, 7)}${/^(white|edition)$/.test(c) ? ';color:#374244;text-shadow:none' : ''}" data-act="fmt" data-arg="${id}|C|${c}">${T(n)}</button>`).join('')}<label class="anycol">${T('any colour')}<input type="color" data-fmtcolour="${id}" value="#ff66aa"></label></div>
      <div class="chips fx" role="group" aria-label="${esc(T('Effects'))}">${FX.map(([k, n, s, short]) => `<button type="button" aria-label="${esc(T(n))}" data-act="fmt" data-arg="${id}|${k}">${PT.render(s + T(short || n))}</button>`).join('')}<button type="button" data-act="fmt" data-arg="${id}|none|">${T('clear')}</button></div></div><div class="rf-warn" role="status">${warnText(id, raw)}</div></div>`;
  const warnText = (id, raw) => {
    const word = S.tab === 'words' && id.startsWith('w-') && texts()[id.slice(2)]; if (!word && (id !== 'd-text' || !S.dialog)) return '';
    const t = word ? PM.trTrouble(word, S.lang, raw) : PM.codeTrouble(S.dialog.type, S.dialog.key, raw);
    return (t.missing.length ? `<p class="warnbox">${N(t.missing.length, "You've left out {codes}, so players won't see that number.", "You've left out {codes}, so players won't see those numbers.", { codes: I18N.and(t.missing.map(n => `#${n}#`)) })}</p>` : '') + (t.unknown.length ? `<p class="warnbox">${T('This card has no {codes}. The game will show "ERROR" there.', { codes: I18N.or(t.unknown.map(n => `#${n}#`)) })}</p>` : '');
  };
  const codeHint = (type, key) => { const o = PM.original(type, key), n = o ? PT.codes(o.text) : []; return n.length ? `<p class="codes">${n.map(x => T('{code} is {value}', { code: `<b>#${x}#</b>`, value: esc(o.vars[x - 1]) })).join(I18N.comma)}${I18N.stop}${N(n.length, 'The game fills this in and keeps it up to date, so leave the code in your text.', 'The game fills these in and keeps them up to date, so leave the codes in your text.')}</p>` : ''; };

  // ---- Pictures --------------------------------------------------------
  // Blinds move at the game's 10 frames a second. Starting from one clock keeps them in step, also when the page is redrawn.
  const frames = n => `--n:${n};--t:${n / 10}s;--d:-${(performance.now() / 1000 % (n / 10)).toFixed(3)}s`;
  const imgTag = (img, cls = '') => !img ? '' : img.f > 1 ? `<span class="strip"><img src="${PF.src(img)}" alt="" style="${frames(img.f)}"></span>` : `<img class="${cls}" src="${PF.src(img)}" alt="" loading="lazy">`;
  const hover = (img, k = 'hov', move = '') => img ? imgTag(img, k + ' sh m-' + move) + imgTag(img, k + ' m-' + move) : '';
  const orig = (type, x, y, cls = '', hc = false) => {
    const t = PM.TYPE[type], s = PF.sheetOf(type, hc); if (!s || x === null) return '';
    return `<span class="o ${cls} ${type === 'Blind' ? 'ani' : ''}" style="background-image:url(${s.url});--sw:${s.img.naturalWidth};--sh:${s.img.naturalHeight};--sx:${x * t.w * 2};--sy:${y * t.h * 2}${type === 'Blind' ? `;--fw:${t.w * 2};${frames(t.cols)}` : ''}"></span>`;
  };
  // What the game lets you pick up: every kind of card, and the blind you're playing. Tags, stakes and the logo stay put.
  const FIXED = ['Tag', 'Stake', 'Logo'];
  const pic = (type, key, c, cls = '', hc = false) => {
    const t = PM.TYPE[type], has = PM.hasArt(type, c, key), i = PM.cardInfo(type, key), z = PM.SHOWN[key] || {}, own = !!PF.sheetOf(type, hc) && i.x !== null;
    cls += (z.size ? ' wee' : '') + (z.top ? ' cut' : '') + (FIXED.includes(type) || !has && !own ? '' : ' drag');
    if (i.hidden) return `<span class="pic ${cls} ${has || own ? '' : 'none'} ${has ? '' : 'old'}" style="--w:${t.w};--h:${t.h}">${has && c.art ? imgTag(c.art) : orig(type, i.x, i.y)}${has && c.soul ? hover(c.soul) : i.soul && !(has && c.nomark) ? orig('Enhanced', i.soul.x, i.soul.y, 'hov sh') + orig('Enhanced', i.soul.x, i.soul.y, 'hov') : ''}</span>`;
    // The game puts a card in front of the logo, 1.32 card sizes on a logo 14.3 units wide.
    if (type === 'Logo') return `<span class="pic logo ${cls} ${has || own ? '' : 'none'}" style="--w:${t.w};--h:${t.h}">${has ? imgTag(c.art) : orig(type, i.x, i.y)}<span class="ace drag">${orig('Enhanced', 1, 0)}${orig('Skin', 12, 3)}</span></span>`;
    const gem = key !== 'c_soul' ? '' : c && c.soul ? hover(c.soul, 'gem') : orig('Seal', 0, 1, 'gem sh') + orig('Seal', 0, 1, 'gem');
    return `<span class="pic ${cls} ${has || own ? '' : 'none'} ${has ? '' : 'old'}" style="--w:${t.w};--h:${t.h}${z.top ? `;--cut:${((1 - z.top / (z.of || 95)) * 100).toFixed(2)}%` : ''}">${type === 'Skin' ? orig('Enhanced', 1, 0) || '<span class="o face"></span>' : ''}${has ? imgTag(c.art) + (key === 'c_soul' ? '' : hover(c.soul, 'hov', c.move)) : orig(type, i.x, i.y, '', hc) + (i.soul ? orig(type, i.soul.x, i.soul.y, 'hov sh') + orig(type, i.soul.x, i.soul.y, 'hov') : '')}${gem}</span>`;
  };
  const iconPic = (s, cls = '') => {
    if (!s) return `<span class="pic none ${cls}" style="--w:71;--h:95"></span>`;
    if (PM.isSkin(s)) { const l = PM.artKeys(s), k = ['S_A', 'H_K', 'S_K', 'D_K', 'C_K', 'H_Q', 'S_Q'].find(x => l.includes(x)) || l[l.length - 1]; return pic('Skin', k, s.cards[k], cls); }
    const L = PM.layoutOf(s, true), keys = PM.artKeys(s), k = keys.includes(s.iconKey) ? s.iconKey : keys[0], c = s.cards[k], t = PM.TYPE[s.type];
    const hov = L.soulKeys && L.soulKeys.includes(L.keys[0]) ? s.cards[L.keys[0]] : null;
    return `<span class="pic drag ${cls} ${s.type === 'Logo' ? 'logoicon' : ''}" style="--w:${t.w};--h:${t.h}">${imgTag(s.iconArt || c.art)}${hov ? hover(hov.soul, 'hov', hov.move) : ''}</span>`;
  };
  const packPic = p => iconPic(PM.iconSetOf(p) || PM.filled(p)[0]);
  const iconButton = (s, cls, arg) => `<button type="button" class="iconbtn" data-act="icon" data-arg="${arg || s.id}">${iconPic(s, cls)}<span class="btn small blue">${T('Change icon')}</span></button>`;

  // Art is only shown at sizes where every art pixel covers a whole number of screen pixels.
  const fitPixels = () => {
    const d = window.devicePixelRatio || 1, r = document.documentElement.style;
    r.setProperty('--u', Math.max(1, Math.floor(d * 1.15)) / d + 'px'); r.setProperty('--ub', Math.max(1, Math.floor(d * 2 + .25)) / d + 'px');
    // The logo is as wide as nine cards, so small screens get it at the largest whole size that fits, or at 1x.
    const room = Math.min(1000, window.innerWidth - (window.innerWidth > 860 ? 272 : 72)); r.setProperty('--ul', Math.max(.5, Math.floor(d * Math.min(1.15, room / 666))) / d + 'px');
  };

  // Layout can leave a picture on a fraction of a pixel, which blurs it, so nudge each onto the screen's own pixels.
  // Game text never wraps, so anything too wide for the page is shown smaller instead.
  const shrink = () => {
    const all = [...document.querySelectorAll('.gt, .rf-show')]; all.forEach(e => { e.style.removeProperty('--U'); e.style.fontSize = ''; });
    all.map(e => { const t = e.matches('.gt'), box = t ? e.parentNode : e, st = getComputedStyle(box), room = box.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight), w = t ? e.offsetWidth : Math.max(0, ...[...e.querySelectorAll('.rl')].map(l => { const g = document.createRange(); g.selectNodeContents(l); return g.getBoundingClientRect().width; })); return [e, t, room > 40 && w > room ? room / w : 1]; })
      .forEach(([e, t, k]) => { if (k < 1) t ? e.style.setProperty('--U', 56.25 * k * .99 + 'px') : e.style.fontSize = 18 * k * .99 + 'px'; });
  };
  // A picture that wobbles under the pointer can't be measured, so it waits until the wobble is over.
  const wobbling = e => e.getAnimations && e.getAnimations().some(a => a.animationName === 'wob');
  const snap = () => {
    shrink();
    const d = window.devicePixelRatio || 1, sx = window.scrollX, sy = window.scrollY, all = [...document.querySelectorAll('.pic, #crop, .modicon')].filter(e => !e.matches('.ghost *') && !wobbling(e));
    all.forEach(e => { e.style.left = e.style.top = ''; });
    const at = all.map(e => { const r = e.getBoundingClientRect(), off = v => Math.round(v * d) / d - v, page = e.closest('dialog') ? [0, 0] : [sx, sy]; return [off(r.left + page[0]), off(r.top + page[1])]; });
    all.forEach((e, i) => { e.style.left = at[i][0] + 'px'; e.style.top = at[i][1] + 'px'; });
  };
  let snapping = 0; const snapSoon = () => { cancelAnimationFrame(snapping); snapping = requestAnimationFrame(snap); };
  document.addEventListener('animationend', e => { if (e.animationName === 'wob') snapSoon(); });

  // ---- Current set -----------------------------------------------------
  const byId = id => P.sets.find(s => s.id === id);
  const setsOf = type => P.sets.filter(s => s.type === type);
  const cur = () => { const l = setsOf(S.type); return l.find(s => s.id === S.set) || l[0]; };
  const ensure = type => { let s = setsOf(type).find(x => x.id === S.set) || setsOf(type)[0]; if (!s) { s = PM.newSet(type); P.sets.push(s); } if (type === S.type) S.set = s.id; return s; };
  const cardOf = (s, key) => s.cards[key] = s.cards[key] || {};
  const tidy = (s, key) => { const c = s.cards[key]; if (c && !c.art && !c.soul && !c.sticker && !PM.hasText(c)) delete s.cards[key]; };
  const put = (s, key, field, art, merge) => { if (field === 'soul' && !PM.canSoul(s.type, key)) return; const c = cardOf(s, key); c[field] = merge && c[field] ? { ...c[field], ...art } : art; };
  // Another colour version of a card skin.
  const version = s => { const first = s.of ? byId(s.of) : s, all = P.sets.filter(x => x === first || x.of === first.id), n = PM.newSet('Skin', first.name); n.of = first.id; n.hc = !all.some(x => x.hc); if (!n.hc) n.look = T('Colours {n}', { n: all.length + 1 }); P.sets.splice(P.sets.indexOf(all[all.length - 1]) + 1, 0, n); return n; };
  const variant = (s, copy) => {
    const n = PM.newSet(s.type, ''), base = PM.nameOf(s.type); let i = 2; while (P.sets.some(x => x.name === `${base} ${i}`)) i++;
    n.name = `${base} ${i}`; n.on = false; if (copy) { n.cards = clone(s.cards); n.iconKey = s.iconKey; }
    if (PM.isSkin(s)) { n.on = true; if (copy) Object.assign(n, { hc: s.hc, look: s.look, colours: clone(s.colours || {}) }); P.sets.push(n); return n; }
    s.group = s.type; n.group = s.type; P.sets.splice(P.sets.indexOf(s) + 1, 0, n); return n;
  };

  // ---- Tabs ------------------------------------------------------------
  const input = (path, label, ph = '', o = M, pre = 'mod:') => `<label class="f" for="f-${path}"><span>${label}</span><input type="text" id="f-${path}" data-bind="${pre}${path}" value="${esc(o[path])}" placeholder="${esc(ph)}" autocomplete="off"></label>`;
  const empty = (h, p) => `<div class="stack" style="justify-items:center;text-align:center;padding:60px 0"><h2>${h}</h2><p>${p}</p>${btn('tab', T('Go to Textures'), 'green', 'cards')}</div>`;

  const strip = () => `<div class="row between nowbar"><p>${T('Editing {pack}', { pack: `<b data-live="packname">${live.packname()}</b>` })}</p>${btn('library', T('My packs'), 'small blue')}</div>`;
  const sheetHelp = t => { const w = t.w * t.cols, h = t.h * t.rows, n = noun(t.id); return `${T('Whole sheet: {sizes}.', { sizes: sizes({ w, h }) })}<br>${t.id === 'Blind' ? T('One frame of a blind: {sizes}.', { sizes: sizes(t) }) + ' ' + T('For animation, put the frames side by side.') : T('One {noun}: {sizes}.', { noun: n, sizes: sizes(t) })}`; };

  const modNote = t => { const o = PM.MODS[t.mod].others; return `<p class="hint">${T('Players need {mod} to see these.', { mod: t.modName })} ${PF.sheetOf(t.id) ? '' : T('To see the original art, export the cards again and add them under "Other mods".') + ' '}${o.length ? T('Also in {mod}, but not editable here yet: {list}.', { mod: t.modName, list: o.map(x => `${x.n} ${x.label}`).join(', ') }) : ''}</p>`; };

  const suit = n => (gameWords && gameWords.suits || {})[n] || n;
  const skinHead = (s, l, mains, looks) => `<p class="hint">${T('Players choose skins in the game under Options, then Customize Deck. Change any number of cards. The rest keep their original art.')}</p>
    ${l.length > 1 ? `<div class="sets" role="group" aria-label="${esc(T('Skins'))}">${mains.map(x => btn('set', `<span data-setlabel="${x.id}">${esc(x.name)}</span>`, 'small', x.id, looks.includes(x) ? 'aria-current="true"' : '')).join('')}${btn('variant', '+ ' + T('Add skin'), 'small green', s.id)}</div>
    <div class="sets" role="group" aria-label="${esc(T('Colour versions of this skin'))}">${looks.map(x => btn('set', `${esc(PM.lookOf(x))} <small>${PM.artKeys(x).length}</small>`, 'small', x.id, x === s ? 'aria-current="true"' : '')).join('')}${btn('version', '+ ' + (looks.some(x => x.hc) ? T('Add colours') : T('Add high contrast')), 'small green', s.id)}</div>` : ''}
    ${s ? `<label class="f" for="skinname"><span>${T('Skin name')}</span><input type="text" id="skinname" data-setname="${s.of || s.id}" value="${esc(s.name)}" autocomplete="off"></label>
    ${more('skin', looks.length > 1 ? T('Settings for {name}', { name: esc(PM.lookOf(s)) }) : T('Colour settings'), `<label class="f" for="look"><span>${T('Name of these colours')}</span><input type="text" id="look" data-setlook="${s.id}" value="${esc(s.look)}" placeholder="${esc(s.hc ? T('High contrast') : T('Low contrast'))}" autocomplete="off"></label>
      ${toggle('hc', s.id, s.hc, T('Fill in missing cards with high contrast art'))}
      <div class="row">${PM.SUITS.map(([n, a, b]) => `<label class="row" for="sc-${n}">${suit(n)} <input type="color" id="sc-${n}" data-suit="${n}" value="#${PM.hex((s.colours || {})[n], s.hc ? b : a)}"></label>`).join('')}${Object.keys(s.colours || {}).length ? btn('suitx', T('Use original colours'), 'small grey', s.id) : ''}</div>
      <p class="hint">${T("Suit colours are used wherever the game writes the suit's name.")}</p>
      ${l.length > 1 ? `<div>${btn('delset', looks.length > 1 ? T('Delete these colours') : T('Delete this skin'), 'small', s.id)}</div>` : ''}`)}` : ''}`;

  const tabs = {
    cards: () => {
      const s = cur(), t = PM.TYPE[S.type], l = setsOf(S.type), count = type => setsOf(type).reduce((n, x) => n + PM.artKeys(x).length, 0);
      const skin = S.type === 'Skin', logo = S.type === 'Logo', mains = l.filter(x => !x.of), looks = s && skin ? l.filter(x => (x.of || x.id) === (s.of || s.id)) : [], filled = s && PM.artKeys(s).length;
      const some = s && Object.values(s.cards).some(c => c.art || c.soul || c.sticker);
      return `<div class="cards"><div class="types" role="group" aria-label="${esc(T('Card types'))}">${typeList().map((x, n, all) => (x.mod && x.mod !== all[n - 1].mod ? `<h3>${x.modName}</h3>` : '') + btn('type', `<span>${x.label}</span>${count(x.id) ? `<small>${count(x.id)}</small>` : ''}`, count(x.id) ? 'has' : '', x.id, x.id === S.type ? 'aria-current="true"' : '')).join('')}${btn('mods', PM.TYPES.some(x => x.mod) ? T('Other mods') : T('Add cards from a mod'), 'addmod blue')}</div>
      <div class="stack"><div class="row between"><h2>${PM.nameOf(t.id)}</h2>${s && l.length === 1 && filled ? skin ? `<div class="row">${btn('variant', T('Add skin'), 'small blue', s.id)}${btn('version', T('Add high contrast'), 'small blue', s.id)}</div>` : btn('variant', T('Add variant'), 'small blue', s.id) : ''}</div>
      ${t.mod ? modNote(t) : ''}
      ${skin ? skinHead(s, l, mains, looks) : ''}
      ${l.length > 1 && !skin ? `<div class="sets" role="group" aria-label="${esc(T('Variants'))}">${l.map(x => btn('set', `${esc(x.name)} <small>${PM.artKeys(x).length}</small>`, 'small', x.id, x === s ? 'aria-current="true"' : '')).join('')}${btn('variant', '+ ' + T('Add variant'), 'small green', s.id)}</div>` : ''}
      <div class="box well dropz" data-drop=""><div><h3>${T('Drop art here')}</h3>${logo ? `<p class="hint">${sizes(t)}${I18N.stop}</p><p class="hint">${T('This replaces the logo on the main menu while your pack is on. The game puts a card in front of the middle, as shown below.')}</p>` : `<p class="hint">${sheetHelp(t)}</p><p class="hint">${T('Your own sheet layout works too, even with a mix of things on it. You can also drop art onto any {noun} below.', { noun: noun(S.type) })}</p>`}</div>
        <div class="row">${btn('pick', T('Choose files'), 'green')}${PF.sheetOf(S.type) ? saver('template', logo ? T('Save original') : T('Save original sheet')) : ''}${s && PM.artKeys(s).length ? saver('ownsheet', logo ? T('Save yours') : T('Save your sheet')) : ''}</div></div>
      ${logo ? '' : S.pick ? `<div class="box midbox row between pickbar"><p>${S.pick.size ? N(S.pick.size, '{n} {noun} selected', '{n} {noun}s selected', { noun: noun(S.type) }) : T('Click the {noun}s you want to clear.', { noun: noun(S.type) })}</p><div class="row">${btn('pickall', T('Select all'), 'small blue')}${btn('pickclear', T('Remove art'), 'small', '', S.pick.size ? '' : 'disabled')}${btn('pickmode', T('Cancel'), 'small grey')}</div></div>`
        : `<div class="row between"><label class="sr" for="find">${T('Find a {noun}', { noun: noun(S.type) })}</label><input type="text" id="find" data-find placeholder="${esc(T('Find a {noun}', { noun: noun(S.type) }))}" value="${esc(S.find)}" style="width:min(260px,100%)">
        <div class="row">${[['all', T('All')], ['done', T('Changed')], ['todo', T('Unchanged')]].map(([k, x]) => btn('show', x, 'small ' + (S.show === k ? 'blue' : 'grey'), k, `aria-pressed="${S.show === k}"`)).join('')}${some ? btn('pickmode', T('Select several'), 'small grey') : ''}</div></div>`}
      <div class="grid ${logo ? 'one' : ''}" style="--w:${Math.max(48, t.w)}" data-live="grid">${live.grid()}</div></div></div>`;
    },

    variants: () => {
      const types = PM.TYPES.filter(t => t.id !== 'Skin' && setsOf(t.id).some(s => PM.artKeys(s).length)), icon = PM.iconSetOf(P), skins = PM.skinsOf(P);
      if (!types.length && !skins.length) return empty(T('Variants'), T('Add some art first. Then you can offer players more than one version of it.'));
      const row = (s, many) => { const has = PM.artKeys(s).length; return `<div class="box vrow">${!has ? '<span class="pic none" style="--w:71;--h:95"></span>' : PM.isIconVariant(P, s) ? iconButton(s) : iconPic(s)}<div class="stack">
          <label class="sr" for="n-${s.id}">${T('Name')}</label><input type="text" id="n-${s.id}" data-setname="${s.id}" value="${esc(s.name)}">
          <div>${s.group ? toggle('choose', s.id, PM.startsOn(P, s), T('On by default'), 'radio') : toggle('starton', s.id, s.on, T('On by default'))}${many ? toggle('mix', s.id, !s.group, T('Extra: can start on alongside the others')) : ''}</div>
          <div class="row"><span class="hint">${has ? N(has, '{n} {noun}', '{n} {noun}s', { noun: noun(s.type) }) : T('No art yet, so it will be left out')}</span>${btn('goset', T('Edit art'), 'small blue', s.id)}${btn('copy', T('Duplicate'), 'small grey', s.id)}${many ? btn('delset', T('Delete'), 'small', s.id) : ''}</div></div></div>`; };
      const dyn = P.dynamicIcon, choices = icon && icon.group ? PM.usable(P).filter(s => s.group === icon.group).length : 0;
      return `<div class="stack"><div><h2>${T('Variants')}</h2><p class="hint">${T("Offer more than one version of the same cards. Players switch them on and off in Malverk's settings, or in the mod's own Config tab if they don't have Malverk.")}</p></div>
        ${types.map(t => { const l = setsOf(t.id), many = l.length > 1; return `<div class="box choice"><div class="row between"><h3>${PM.nameOf(t.id)}</h3>${btn('variant', T('Add variant'), 'small blue', l[l.length - 1].id)}</div>${l.map(s => row(s, many)).join('')}</div>`; }).join('')}
        ${skins.length ? `<div class="box choice"><h3>${PM.nameOf('Skin')}</h3><p class="hint">${T("Every skin and colour version is always available under Customize Deck, so there's nothing to turn on.")}</p><div class="row">${skins.flat().map(s => btn('goset', `${esc(s.name)}: ${esc(PM.lookOf(s))}`, 'small blue', s.id)).join('')}</div></div>` : ''}
        ${choices > 1 ? `<div class="box well stack">${toggle('dynamic', '', dyn, T('Change the pack icon to match the variant the player picks'))}${dyn ? `<p class="hint">${T("If a player turns on two variants at once, Malverk shows the first one's icon but the last one's cards.")}</p>` : ''}</div>` : ''}</div>`;
    },

    info: () => `<div class="two"><div class="stack"><h2>${T('Pack info')}</h2>
      ${input('name', T('Pack name'), T('My Texture Pack'), P, '')}
      ${field('f-packText', 'data-bind="packText"', T('Description'), P.packText, P.packText ? PT.render(P.packText) : `<span class="ph">${T('Add a description for the Textures menu')}</span>`)}
      <div class="box midbox stack"><h3>${T('Translations')}</h3><p class="hint">${T("Write your pack's texts in more languages. Players see the one their game is set to.")}</p><div class="sets">${PM.packLangs(P).map(l => btn('lang', langName(l), 'small', l)).join('')}${btn('tab', PM.packLangs(P).length ? T('Open translations') : T('Translate this pack'), 'small blue', 'words')}</div></div>
      <div>${btn('tab', T('Next: make a mod'), 'green', 'mod')}</div></div>
      <div class="box well stack"><h3>${PM.usable(P).length || !PM.filled(P).length ? T('In the Textures menu') : T('Card skins only')}</h3><div data-live="stage">${live.stage()}</div></div></div>`,

    words: () => {
      const langs = PM.packLangs(P), l = S.lang = langs.includes(S.lang) ? S.lang : langs[0] || '', all = texts(), other = I18N.LANGS.filter(x => !langs.includes(x[0]));
      const top = `<div class="row between"><h2>${T('Translations')}</h2>${btn('tab', T('Back to pack info'), 'small grey', 'info')}</div><p class="hint">${T("Players see your pack in the language their game is set to. Where a translation is missing, they see your main text. Cards you haven't renamed are already translated by the game.")}</p>`;
      if (!all.length) return `<div class="stack">${top}<p>${T("There's nothing to translate yet. Give your pack a name first.")}</p></div>`;
      langs.forEach(I18N.fonts); const pick = `<select id="addlang" class="ln" aria-label="${esc(T('Add a language'))}"><option value="">${esc(T('Add a language'))}</option>${other.map(([c, n, t]) => `<option value="${c}" lang="${t}">${n}</option>`).join('')}</select>`;
      if (!l) return `<div class="stack">${top}<div class="row">${pick}</div></div>`;
      const tl = `lang="${I18N.LANGS.find(x => x[0] === l)[2]}" data-tl`, shown = all.map((x, i) => ({ ...x, i })).filter(x => !S.left || !PM.isDone(x, l));
      const LABEL = { name: T('Name'), packText: T('Description'), desc: T('Description'), text: T('Description'), badge: T('Badge'), look: T('Name of these colours') };
      const line = x => {
        const id = 'w-' + x.i, v = PM.inLang(x.of[0], l, x.k), o = x.c && PM.original(x.type, x.key) || {}, bind = `data-tr="${x.i}"`;
        if (!/text|desc/i.test(x.k)) return `<label class="f" for="${id}"><span>${LABEL[x.k]}: <span class="hl-b">${esc(x.main)}</span></span><input type="text" id="${id}" ${bind} ${tl} value="${esc(v)}" autocomplete="off"></label>`;
        return `<div class="pair ${x.k === 'desc' ? 'dark' : ''}"><div class="rf"><span class="lab">${T('Your main text')}</span><div class="rf-show still">${PT.render(x.main, o)}</div></div>${field(id, bind, LABEL[x.k], v || x.main, v ? PT.render(v, o) : `<span class="ph">${T('Add a translation')}</span>`, x.c ? codeHint(x.type, x.key) : '', tl)}</div>`;
      };
      const part = (h, list) => list.length ? `<div class="stack"><h3>${h}</h3>${list.join('')}</div>` : '', of = (p, f = () => true) => shown.filter(x => x.part === p && f(x)), box = (list, pic = '', cls = 'stack') => list.length ? [`<div class="box well ${pic ? 'vrow' : ''}">${pic}<div class="${cls}">${list.map(line).join('')}</div></div>`] : [];
      const cards = {}; for (const x of of('card')) (cards[x.type] = cards[x.type] || {})[x.key] = [...((cards[x.type] || {})[x.key] || []), x];
      return `<div class="stack">${top}
        <div class="sets" role="group" aria-label="${esc(T('Languages'))}" data-live="langs">${live.langs()}</div>
        <div class="row between"><div class="row">${pick}${btn('dellang', T('Remove {language}', { language: langName(l) }), 'small', l)}</div><div class="row">${[[false, T('All')], [true, T('Not translated')]].map(([k, x]) => btn('left', x, 'small ' + (S.left === k ? 'blue' : 'grey'), k ? '1' : '', `aria-pressed="${S.left === k}"`)).join('')}</div></div>
        ${shown.length ? '' : `<p>${T('Everything is translated.')}</p>`}
        ${part(T('Pack info'), box(of('pack')))}${part(T('In the Mods menu'), box(of('mod')))}
        ${part(T('Variants'), box(of('set'), '', 'names'))}${part(PM.nameOf('Skin'), box(of('skin'), '', 'names'))}
        ${typeList().filter(t => cards[t.id]).map(t => part(PM.nameOf(t.id), Object.entries(cards[t.id]).flatMap(([k, list]) => box(list, `<div class="stack who">${pic(t.id, k, list[0].c)}<span>${esc(PM.cardInfo(t.id, k).name)}</span></div>`)))).join('')}</div>`;
    },

    mod: () => {
      const b = bundle(), id = PM.idOf(b), stop = PM.check(b).some(x => x.level === 'stop'), text = PM.modText(b);
      return `<div class="two"><div class="stack"><div class="row between"><div><h2>${T('Make a mod')}</h2><p class="hint">${T('A mod is the folder players install. It can hold one pack or several.')}</p></div>${D.mods.length > 1 ? '' : btn('newmod', T('New mod'), 'small grey')}</div>
      ${D.mods.length > 1 ? `<div class="sets" role="group" aria-label="${esc(T('Your mods'))}">${D.mods.map(m => btn('mod', m === M ? `<span data-live="modname">${live.modname()}</span>` : esc(PM.modName(bundle(m))), 'small', m.id, m === M ? 'aria-current="true"' : '')).join('')}${btn('newmod', T('New mod'), 'small grey')}</div>` : ''}
      <div class="box midbox stack"><h3>${T('Packs in this mod')}</h3><div class="grid ${D.packs.length > 12 ? 'long' : ''}" style="--w:71">${D.packs.map(p => { const on = M.packs.some(x => x.id === p.id); return `<button type="button" class="slot ${on ? 'picked' : ''}" data-act="modpack" data-arg="${p.id}" aria-pressed="${on}">${packPic(p)}<span>${esc(p.name || T('Unnamed pack'))}</span><small>${on ? T('In this mod') : T('Not in this mod')}</small></button>`; }).join('')}</div><div>${btn('newpack', T('New pack'), 'small blue')}</div></div>
      ${input('name', T('Mod name'), b.items[0] && b.items[0].pack.name || T('My Texture Pack'))}
      ${input('author', `${T('Made by')} <span class="hint">${T('(separate several names with commas)')}</span>`, T('Your name'))}
      ${field('f-desc', 'data-bind="mod:desc"', T('Description in the Mods menu'), text, text ? PT.render(text) : `<span class="ph">${T('Add a description for the Mods menu')}</span>`)}
      ${more('adv', T('More settings'), `
        ${input('version', T('Version'), '1.0.0')}${input('badgeLabel', T('Mod badge'), PM.modName(b))}
        <div class="row"><label class="row" for="f-badgeColour">${T('Badge colour')} <input type="color" id="f-badgeColour" data-hex="badgeColour" value="#${PM.hex(M.badgeColour, '3FC7EB')}"></label><label class="row" for="f-badgeText">${T('Badge text')} <input type="color" id="f-badgeText" data-hex="badgeText" value="#${PM.hex(M.badgeText, 'FFFFFF')}"></label></div>
        ${input('prefix', T('Prefix'), PM.prefixOf({ ...b, mod: { ...M, prefix: '' } }))}${input('modId', T('Mod ID'), PM.prefixOf(b))}
        <p class="hint">${T('The prefix and ID come from the mod name. Once a mod is public, keep them the same or players will lose their settings for it.')}</p>`)}
      ${more('code', T('Look at the code'), `<div class="row">${[['main.lua', 'main.lua'], ['json', esc(id) + '.json'], ['loc', 'localization']].map(([k, l]) => btn('code', l, 'small ' + (S.code === k ? 'blue' : 'grey'), k)).join('')}${btn('copycode', T('Copy'), 'small grey')}</div><div class="box well"><pre tabindex="0" data-live="code">${live.code()}</pre></div>`)}
      ${D.mods.length > 1 ? `<div>${btn('delmod', T('Delete this mod'), 'small')}</div>` : ''}
      </div>
      <div class="stack"><div class="box well stack"><h3>${T('In the Mods menu')}</h3><div class="stage"><div class="iconbtn"><button type="button" class="iconbtn" data-act="modicon">${modIcon()}<span class="btn small blue">${T('Change icon')}</span></button>${M.modicon ? btn('modiconx', T('Use default'), 'small grey') : `<span class="hint">${T('Default icon')}</span>`}</div><div data-live="modtip">${modTip()}</div></div><p class="hint">${T('Icon size: {sizes}.', { sizes: sizes({ w: 34, h: 34 }) })}</p></div>
      <div data-live="checks">${live.checks()}</div>
      ${btn('download', T('Download mod'), 'big wide ' + (stop ? '' : 'green'), '', stop ? 'disabled' : '')}
      ${more('install', T('How to install it'), `<ol><li>${T('Install Lovely and Steamodded. Malverk is optional.')}</li><li>${T('Unzip the download.')}</li><li>${T('Move the {mod} folder into {path}.', { mod: `<b data-live="modid">${esc(id)}</b>`, path: '<span style="overflow-wrap:anywhere">%AppData%/Balatro/Mods</span>' })}</li><li>${T('Start Balatro.')}</li></ol>${b.items.some(x => PM.usable(x.pack).length) ? `<p><b class="hl-b">${T('With Malverk:')}</b> ${T('open Options, then Textures. Click a pack, then Apply. Players can also change which pack goes on top.')}</p><p><b class="hl-b">${T('Without Malverk:')}</b> ${T("the art shows right away. Variants are switched in the Mods menu, in this mod's Config tab.")}</p>` : ''}${b.items.some(x => PM.skinsOf(x.pack).length) ? `<p><b class="hl-b">${T('Card skins:')}</b> ${T('open Options, then Customize Deck.')}</p>` : ''}<p class="hint">${T('You can open the zip here later to keep working on it.')}</p>`)}</div></div>`;
    }
  };

  // The pack's texts, for the Translations page. Nothing on it changes the main texts, so their order holds while it's open.
  const texts = () => { const m = modOf(P); return PM.textsOf(P, m); }, langName = l => `<span class="ln">${I18N.LANGS.find(x => x[0] === l)[1]}</span>`;

  // Parts that refresh while typing, without rebuilding the inputs.
  const live = {
    langs: () => { const all = texts(); return PM.packLangs(P).map(l => btn('lang', `${langName(l)} <small>${all.filter(x => PM.isDone(x, l)).length}/${all.length}</small>`, 'small', l, l === S.lang ? 'aria-current="true"' : '')).join(''); },
    packname: () => esc(P.name || T('Unnamed pack')), modtip: () => modTip(), modname: () => esc(PM.modName(bundle())),
    stage: () => {
      if (!PM.usable(P).length && PM.filled(P).length) return `<div class="stage">${packPic(P)}</div><p class="hint">${T('This pack only has card skins, so players find it under Options, then Customize Deck. The description is used in the Mods menu.')}</p>`;
      const u = PM.orderedSets(P); if (!S.on) S.on = new Set(u.filter(s => PM.startsOn(P, s)).map(s => s.id));
      const dyn = P.dynamicIcon && u.filter(s => PM.isIconVariant(P, s)).length > 1, id = PM.malverkIcon(u.map(s => ({ id: s.id, display: PM.isIconVariant(P, s) })), S.on, dyn), s = byId(id);
      return `<div class="stage">${s ? iconButton(s, '', 'pack') : iconPic(null)}${packTip()}</div>${u.length > 1 ? `<div class="try"><p class="hint">${T('Try the settings players will see:')}</p>${u.map(x => toggle('try', x.id, S.on.has(x.id), esc(x.name))).join('')}</div>` : ''}`;
    },
    checks: () => { const c = PM.check(bundle()), word = { stop: T('Fix this'), warn: T('Check this'), tip: T('Tip') }; return c.length ? `<ul class="checks">${['stop', 'warn', 'tip'].flatMap(l => c.filter(x => x.level === l)).map(x => `<li class="${x.level}"><span>${word[x.level]}: ${esc(x.msg)}</span>${x.where === 'mod' ? '' : btn('goto', T('Go there'), 'small grey', x.where + '|' + (x.pack || ''))}</li>`).join('')}</ul>` : `<ul class="checks"><li class="good">${T('Everything looks good.')}</li></ul>`; },
    code: () => PT.hiCode(code()), modid: () => esc(PM.idOf(bundle())),
    grid: () => {
      const s = cur(), find = S.find.trim().toLowerCase(), pick = S.pick;
      const l = PM.TYPE[S.type].cards.filter(([k, n]) => { const c = s && s.cards[k]; if (S.type === 'Logo') return true; if (pick) return c && (c.art || c.soul || c.sticker); return (!find || n.toLowerCase().includes(find) || PM.englishName(S.type, k).toLowerCase().includes(find) || k.includes(find) || (c && (c.name || '').toLowerCase().includes(find))) && (S.show === 'all' || (S.show === 'done') === !!c); });
      return l.map(([k, n]) => { const c = s && s.cards[k]; return `<button type="button" class="slot ${pick && pick.has(k) ? 'picked' : ''}" data-act="${pick ? 'picktoggle' : 'edit'}" data-arg="${pick ? k : (s ? s.id : '') + '|' + k}" data-drop="${k}" ${pick ? `aria-pressed="${pick.has(k)}"` : ''}>${pic(S.type, k, c, '', s && s.hc)}<span>${esc(c && c.name || n)}</span>${c && !PM.hasArt(S.type, c, k) && PM.hasText(c) ? `<small>${T('Text only')}</small>` : ''}</button>`; }).join('') || `<div class="stack nothing"><p>${S.find.trim() || S.pick ? T('Nothing matches.') : S.show === 'done' ? T("You haven't changed any {noun}s here yet.", { noun: noun(S.type) }) : T("You've changed every {noun}.", { noun: noun(S.type) })}</p>${S.show !== 'all' && !S.pick ? `<div>${btn('show', T('Show all'), 'small blue', 'all')}</div>` : ''}</div>`;
    },
    card: () => { const d = S.dialog, c = dcard(); return `${pic(d.type, d.key, c, 'big', dset() && dset().hc)}${['Skin', 'Logo'].includes(d.type) || PM.cardInfo(d.type, d.key).hidden ? '' : cardTip(d.type, d.key, c)}`; }
  };

  // ---- Dialogs ---------------------------------------------------------
  const dset = () => byId(S.dialog.set), dcard = () => (dset() && dset().cards[S.dialog.key]) || {};
  const head = (t, done = T('Done')) => `<div class="row between"><h2 id="dlg-title">${t}</h2>${btn('close', done, 'orange')}</div>`;
  const dialogs = {
    card: () => {
      const d = S.dialog, c = dcard(), i = PM.cardInfo(d.type, d.key), t = PM.TYPE[d.type], ren = PM.CAN_RENAME.includes(d.type) && d.key !== 'c_base' && !i.hidden && !i.fixed, o = PM.original(d.type, d.key), bad = PM.CAN_BADGE.includes(d.type) && !i.hidden && !i.fixed;
      const hasOrig = f => PF.sheetOf(d.type) && i.x !== null && (f === 'art' || f === 'soul' && i.soul), layer = PM.canSoul(d.type, d.key) && (i.soul || c.soul || d.key === 'c_soul' || d.layer === d.key);
      const art = (f, label, hint) => `<div class="box well stack" data-drop="${d.key}" data-field="${f}"><div class="row between"><h3>${label}</h3><div class="row">${btn('art', c[f] ? T('Replace') : T('Choose image'), 'small green', f)}${c[f] ? btn('artx', T('Remove'), 'small', f) : ''}</div></div>
        ${c[f] ? `<div class="row"><span class="hint">${c[f].a && c[f].b ? T('Has its own 1x and 2x art.') : c[f].a ? T('Has 1x art. The 2x version is made from it.') : T('Has 2x art. The 1x version is made from it.')}${c[f].f > 1 ? ' ' + N(c[f].f, '{n} frame.', '{n} frames.') : ''}</span>${c[f].a && c[f].b ? '' : btn('size', T('Add your own {size}', { size: c[f].a ? '2x' : '1x' }), 'small grey', f)}</div>` : `<p class="hint">${hint}</p>`}${f === 'art' && c.soul && !c.art && PM.CAN_SOUL.includes(d.type) ? `<div class="row"><span class="hint">${T('No art, so only the hovering layer will show.')}</span>${hasOrig('art') ? btn('origart', T('Put the original art under it'), 'small grey') : ''}</div>` : ''}${c[f] || hasOrig(f) ? `<div class="row savers">${c[f] ? saver('saveart', T('Save yours'), f) : ''}${hasOrig(f) ? saver('saveorig', T('Save original'), f) : ''}</div>` : ''}${f === 'soul' && c.soul && d.key !== 'c_soul' && !i.hidden ? `<label class="row" for="d-move"><span>${T('Movement')}</span><select id="d-move" data-card="move" style="width:auto;flex:1">${PM.MOVES.map(([k, l]) => `<option value="${k}" ${k === (c.move || '') ? 'selected' : ''}>${T(l)}</option>`).join('')}</select></label>` : ''}</div>`;
      const n = t.cards.findIndex(x => x[0] === d.key), raw = (c.text || '').trim() ? c.text : o ? o.text : '';
      const words = ren ? field('d-text', 'data-card="text"', T('Description'), raw, PT.render(raw, o || {}), codeHint(d.type, d.key)) + ((c.text || '').trim() ? `<div>${btn('textx', T('Use the original description'), 'small grey')}</div>` : '') : '';
      const badges = bad ? `<div class="row top"><label class="f" for="d-badge" style="flex:1"><span>${T('Badge')}</span><input type="text" id="d-badge" data-card="badge" value="${esc(c.badge)}" placeholder="${esc(o.badge)}" autocomplete="off"></label><label class="f" for="d-badgec"><span>${T('Colour')}</span><input type="color" id="d-badgec" data-cardhex="badgeColour" value="#${PM.hex(c.badgeColour || o.badgeColour, '5f7377')}"></label></div>` : '';
      return `<div class="stack">${head(esc(i.name))}<div class="edit ${d.type === 'Logo' ? 'one' : ''}"><div class="show" data-live="card">${live.card()}</div><div class="stack">
        ${art('art', T('{Noun} art', { Noun: cap(noun(d.type)) }), `${sizes(t)}${I18N.stop}${d.type === 'Blind' ? ' ' + T('For animation, put the frames side by side.') : d.type === 'Logo' ? ' ' + T('The game puts a card in front of the middle.') : ''}${sizeNote(d.key)}`)}
        ${PM.canSoul(d.type, d.key) && !layer ? `<div>${btn('addlayer', T('Add hovering layer'), 'small blue')}</div>` : ''}${layer ? i.hidden ? art('soul', T('Question mark'), T('Floats above the card. Add your own, or leave it to keep the original.')) + (c.art && !c.soul ? toggle('nomark', '', c.nomark, T('Hide the question mark')) : '') : art('soul', T('Hovering layer'), T('Floats above the {noun}, like the Legendary Jokers. It works without any other art too.', { noun: noun(d.type) })) : ''}
        ${i.hidden ? `<p class="hint">${i.hidden === 'locked' ? T("Shown for every {noun} the player hasn't unlocked yet.", { noun: noun(d.type) }) : d.type === 'Joker' ? T("Shown in the collection for every Joker and edition the player hasn't found yet.") : T("Shown in the collection for every {noun} the player hasn't found yet.", { noun: ['Tarot', 'Planet', 'Spectral'].includes(d.type) ? d.type + ' card' : noun(d.type) })}</p>` : ''}
        ${d.type === 'Stake' ? art('sticker', T('Joker sticker'), T('Shown on Jokers that won at this stake.') + ` ${sizes({ w: 71, h: 95 })}${I18N.stop}`) : ''}
        ${d.type === 'Blind' && !i.hidden ? c.art ? `<div class="row"><label class="row" for="d-colour">${T('Blind colour')} <input type="color" id="d-colour" data-cardhex="colour" value="#${PM.hex(c.colour || o.colour, '374244')}"></label>${c.colour ? btn('colourx', T('Use original colour'), 'small grey') : ''}<span class="hint">${T("Colours the blind's box and the background while you play it.")}</span></div>` : `<p class="hint">${T('Add art to choose a blind colour too.')}</p>` : ''}
        ${ren ? `<label class="f" for="d-name"><span>${T('Name')}</span><input type="text" id="d-name" data-card="name" value="${esc(c.name)}" placeholder="${esc((o && o.name) || i.name)}" autocomplete="off"></label>` : ''}
        ${i.fixed ? `<p class="hint">${T('This card swaps its name and description while you play, so only its art can be changed here.')}</p>` : ''}
        ${words ? more('words', bad ? T('Change the description or badge') : T('Change the description'), words + badges, !!((c.text || '').trim() || (c.badge || '').trim() || c.badgeColour)) : ''}
        <p class="hint" data-live="textnote">${live.textnote()}</p>
        <div class="row between"><div class="row">${t.cards.length > 1 ? btn('step', T('Previous'), 'small blue', -1, n ? '' : 'disabled') + btn('step', T('Next'), 'small blue', 1, n < t.cards.length - 1 ? '' : 'disabled') : ''}</div><div class="row">${dset() && dset().cards[d.key] ? btn('clearcard', d.type === 'Logo' ? T('Reset logo') : T('Reset card'), 'small') : ''}</div></div>
      </div></div></div>`;
    },
    sheet: () => {
      const d = S.dialog;
      return `<div class="stack">${head(T('Add a sheet'), T('Cancel'))}<div class="two"><img class="sheetpic" src="${d.url}" alt="${esc(T('The sheet you added'))}"><div class="stack"><p>${T("This matches {game}'s own layout at {size}. What should it change?", { game: d.parts[0].type && PM.TYPE[d.parts[0].type].mod ? PM.TYPE[d.parts[0].type].modName : 'Balatro', size: d.imgs.length > 1 ? I18N.and(['1x', '2x']) : d.imgs[0].scale + 'x' })}</p>
        <div>${d.parts.map((x, i) => toggle('part', i, x.on, esc(x.label))).join('')}</div>
        ${d.parts.some(x => x.type && PF.sheetOf(x.type)) ? toggle('skip', '', d.skip, T('Skip cards that match the original')) : `<p class="hint">${T('Empty spaces are skipped.')}</p>`}
        ${d.parts.some(x => { const s = x.type && (setsOf(x.type).find(y => y.id === S.set) || setsOf(x.type)[0]); return s && PM.artKeys(s).length; }) ? `<h3>${T('You already have art for these')}</h3><div role="radiogroup">${[['replace', T('Replace it')], ['other', T('Keep it, and use this as the {n}x version', { n: d.imgs[0].scale })], ['new', d.file === '8BitDeck.png' ? T('Add this as a new skin') : T('Add this as a new variant')]].map(([k, l]) => toggle('mode', k, d.mode === k, l, 'radio')).join('')}</div>` : ''}
        ${btn('sheetgo', T('Add cards'), 'green', '', d.parts.some(x => x.on) ? '' : 'disabled')}<p class="hint">${T('Not laid out like the original?')}</p><div>${btn('ownlayout', T('Choose what each picture is'), 'small blue')}</div></div></div></div>`;
    },
    pieces: () => {
      const d = S.dialog, used = {}; d.cells.forEach(p => { if (PM.TYPE[p.type]) used[p.type + p.key] = (used[p.type + p.key] || 0) + 1; });
      const opt = (v, l, on) => `<option value="${esc(v)}" ${on ? 'selected' : ''}>${esc(l)}</option>`, n = d.cells.filter(p => p.type && p.key).length;
      const second = (p, i) => p.type === '+soul' ? hoverable(d, i).map(q => { const v = q.type + ':' + q.key; return opt(v, T('Over {card}', { card: PM.cardInfo(q.type, q.key).name }), v === p.key); }).join('') || opt('', T('Needs a card on this sheet'), true) : PM.TYPE[p.type === '+sticker' ? 'Stake' : p.type].cards.map(([k, l]) => opt(k, l, k === p.key)).join('');
      return `<div class="stack">${head(T('What is each picture?'), T('Cancel'))}<p>${T('Pick a type for each picture, then the exact one. The pictures after it follow on, until you change them. Click an empty spot on the sheet to add a picture that was missed, or drag a frame to move it.')}${d.cells.some(p => p.type === '+soul') ? ' ' + T('A hovering layer sits on its card exactly as it sits in its frame.') : ''}</p>
        <div class="cutter"><div class="stack sheetside"><canvas id="cut" tabindex="0" role="img" aria-label="${esc(T('Your sheet with a frame around each picture. Use the arrow keys to move the chosen frame.'))}"></canvas><div class="row">${btn('addpiece', T('Add a picture'), 'small blue')}${btn('flip', T('Read it as {n}x instead', { n: 3 - d.scale }), 'small grey')}</div></div>
        <div class="pieces">${d.cells.map((p, i) => `<div class="piece ${i === d.at ? 'at' : ''}" data-piece="${i}"><canvas data-cell="${i}"></canvas><div class="stack"><span>${T('Picture {n}', { n: i + 1 })}</span><label class="sr" for="pt-${i}">${T('Type of picture {n}', { n: i + 1 })}</label><select id="pt-${i}" data-ptype="${i}">${opt('', T('Skip'), !p.type)}${opt('+soul', T('Hovering layer'), p.type === '+soul')}${typeList().map(t => opt(t.id, PM.nameOf(t.id), t.id === p.type)).join('')}${opt('+sticker', T('Stake stickers for Jokers'), p.type === '+sticker')}</select>
          ${p.type ? `<label class="sr" for="pk-${i}">${T('Which one is picture {n}', { n: i + 1 })}</label><select id="pk-${i}" data-pkey="${i}">${second(p, i)}</select>` : ''}${used[p.type + p.key] > 1 ? `<small>${T('Chosen twice. The last one is used.')}</small>` : ''}</div></div>`).join('') || `<p>${T('No pictures found yet. Click the sheet to add one.')}</p>`}</div></div>
        ${btn('piecesgo', N(n, 'Add {n} picture', 'Add {n} pictures'), 'green', '', n ? '' : 'disabled')}</div>`;
    },
    packs: () => `<div class="stack">${head(T('My packs'))}<div class="row">${btn('newpack', T('New pack'), 'green')}${btn('open', T('Open a file'), 'grey')}${D.packs.length > 8 ? `<label class="sr" for="findpack">${T('Find a pack')}</label><input type="text" id="findpack" data-findpack placeholder="${esc(T('Find a pack'))}" autocomplete="off" style="width:min(260px,100%)">` : ''}</div>
      ${D.packs.map(p => { const n = PM.filled(p).reduce((a, s) => a + PM.artKeys(s).length, 0), m = D.mods.filter(x => x.packs.some(y => y.id === p.id)); return `<div class="box vrow" data-packrow="${esc((p.name + ' ' + (p.by || '')).toLowerCase())}">${packPic(p)}<div class="stack"><h3>${esc(p.name || T('Unnamed pack'))}</h3><p class="hint">${[p.by && T('By {author}', { author: esc(p.by) }), m.length ? T('{pictures}, in {mods}', { pictures: picturesN(n), mods: I18N.and(m.map(x => `"${esc(PM.modName(bundle(x)))}"`)) }) : picturesN(n), p === P && T("You're editing this one")].filter(Boolean).join(I18N.stop)}</p><div class="row">${btn('openpack', p === P ? T('Keep editing') : T('Edit'), 'small blue', p.id)}${btn('copypack', T('Duplicate'), 'small grey', p.id)}${btn('savepack', T('Save file'), 'small grey', p.id)}${btn('delpack', T('Delete'), 'small', p.id)}</div></div></div>`; }).join('')}
      <p class="hint">${T('Packs save by themselves, in this browser only. Clearing your browsing data deletes them, so use "Save file" to keep a backup or move to another computer.')}</p></div>`,
    crop: () => {
      const d = S.dialog, t = d.choose && PM.TYPE[d.choose];
      return `<div class="stack">${head(T('This image is the wrong size'), T('Cancel'))}<p>${T('{file} is {size}. {thing} needs {sizes}. Drag the image and change its size until it fits.', { file: esc(d.name), size: `${d.c.width} × ${d.c.height}`, thing: esc(d.what), sizes: sizes(d) })}</p>
        <div class="cropper ${d.w > 200 ? 'one' : ''}"><canvas id="crop" tabindex="0" role="img" aria-label="${esc(T('Image position. Drag it, or use the arrow keys to move it one pixel.'))}"></canvas>
        <div class="stack">${t ? `<label class="f" for="cropkey"><span>${T('Which {noun} is it?', { noun: noun(d.choose) })}</span><select id="cropkey" data-cropkey><option value="">${T('Choose a {noun}', { noun: noun(d.choose) })}</option>${t.cards.map(([k, n]) => `<option value="${k}" ${d.key === k ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>` : ''}
          <div class="row">${btn('cropset', T('Fit inside'), 'small blue', 'fit')}${btn('cropset', T('Fill'), 'small blue', 'fill')}${btn('cropset', T('Original size'), 'small blue', '1')}${btn('cropset', T('Double size'), 'small blue', '2')}${btn('cropset', T('Centre'), 'small grey', 'mid')}</div>
          <label class="f" for="zoom"><span>${T('Size')} <span id="zoomv"></span></span><input type="range" id="zoom" data-zoom min="-100" max="100" step="1"></label>
          ${toggle('cropsmooth', '', !d.smooth, T('Keep hard pixel edges'))}
          <p class="hint">${T('For the sharpest pixel art, use Original size or Double size.')}</p>
          ${btn('cropgo', T('Use this'), 'green', '', d.choose && !d.key ? 'disabled' : '')}${d.sheet ? `<p class="hint">${T('Does it hold more than one picture?')}</p><div>${btn('cropsheet', T('Cut it up instead'), 'small blue')}</div>` : ''}</div></div></div>`;
    },
    icon: () => {
      const d = S.dialog, s = dset(), types = [...new Set(PM.usable(P).map(x => x.type))], keys = PM.artKeys(s), key = keys.includes(s.iconKey) ? s.iconKey : keys[0];
      return `<div class="stack">${head(d.pack || !s.group ? T('Pack icon') : T('Icon for {name}', { name: esc(s.name) }))}<p class="hint">${P.dynamicIcon && s.group ? T('This picture stands for your pack in the Textures menu while this variant is on.') : T('This picture stands for your pack in the Textures menu.')}</p>
        ${d.pack && types.length > 1 ? `<div class="sets">${types.map(t => btn('icontype', PM.nameOf(t), 'small', t, t === s.type ? 'aria-current="true"' : '')).join('')}</div>` : ''}
        <div class="row">${btn('iconart', s.iconArt ? T('Replace custom picture') : T('Use a custom picture'), 'green')}${s.iconArt ? btn('iconartx', T('Remove custom picture'), '') : ''}<span class="hint">${sizes(PM.TYPE[s.type])}</span></div>
        ${s.iconArt ? iconPic(s) : `<h3>${T('Or pick from your art')}</h3><div class="grid ${s.type === 'Logo' ? 'one' : ''}" style="--w:${Math.max(48, PM.TYPE[s.type].w)}">${keys.map(k => `<button type="button" class="slot ${key === k ? 'picked' : ''}" data-act="iconkey" data-arg="${k}" aria-pressed="${key === k}">${pic(s.type, k, s.cards[k])}<span>${esc(PM.cardInfo(s.type, k).name)}</span></button>`).join('')}</div>`}</div>`;
    },
    mods: () => { const all = Object.values(PM.MODS); return `<div class="stack">${head(T('Cards from other mods'))}<p>${T('You can also change the textures of cards that other mods add to the game.')}</p>
      <ol class="steps"><li><span>${T('Download the Pack Factory Exporter, a small mod for your own game. Unzip it and move its folder into {path}.', { path: '<span class="path">%AppData%/Balatro/Mods</span>' })}</span>${btn('exporter', T('Download exporter'), 'small blue')}</li><li><span>${T('Start Balatro with the other mod turned on. Open Mods, then Pack Factory Exporter, then Config, and click the mod.')}</span></li><li><span>${T('A folder opens with a file in it. Drop that file anywhere on this page.')}</span>${btn('pickcards', T('Choose file'), 'small green')}</li></ol>
      ${all.length ? `<h3>${T('Your mods')}</h3>${all.map(o => `<div class="box midbox row between modrow"><div><h3>${o.mod.name}</h3><p class="hint">${[cardsN(o.types.reduce((n, t) => n + t.cards.length, 0)), o.mod.version && T('version {n}', { n: o.mod.version }), o.mod.author.length && T('by {author}', { author: o.mod.author.join(I18N.comma) })].filter(Boolean).join(', ')}</p></div>${btn('modx', T('Remove'), 'small', esc(o.mod.id))}</div>`).join('')}<p class="hint">${T('After a mod updates, export it again and add the new file. Your art stays.')}</p>` : ''}
      <p class="hint">${T("The original art stays in this browser. Your own mods don't include it unless you put it in. If you share one, credit the mod it's for.")}</p></div>`; },
    confirm: () => `<div class="stack"><h2 id="dlg-title">${esc(S.dialog.title)}</h2><p>${esc(S.dialog.text)}</p><div class="row">${btn('yes', esc(S.dialog.yes), '')}${btn('close', T('Cancel'), 'grey')}</div></div>`
  };
  // Where a text change ends up when the card has no new art.
  live.textnote = () => { const d = S.dialog, c = dcard(); if (PM.hasArt(d.type, c, d.key) || !PM.hasText(c)) return ''; return PM.TEXT_ONLY.includes(d.type) ? T('This card keeps its original art. Its new text shows whenever your pack is on, whichever variant is picked.') : T("Add art too, or this text won't show. Malverk can't change only the text of {type}.", { type: PM.lower(PM.TYPE[d.type].label) }); };
  const openDialog = d => { S.edit = ''; S.dialog = d; render(); $('#dlg').scrollTop = 0; };
  const closeDialog = () => {
    const d = S.dialog; if (d && d.url) URL.revokeObjectURL(d.url); S.edit = ''; S.dialog = d && d.back || null;
    if (S.dialog) return render(); const e = $('#dlg'); if (e.open) e.close(); $('#dlg-body').innerHTML = ''; render(); if (S.queue.length) S.queue.shift()();
  };
  const confirm = (title, text, yes, go) => openDialog({ kind: 'confirm', title, text, yes, go });

  // ---- Fitting a picture by hand ---------------------------------------
  // x, y and k place the picture on a 2x card: k = 1 means one picture pixel per 2x pixel.
  function openCrop(i, t, what, done, extra = {}) {
    const d = { kind: 'crop', c: i.c, name: i.name, w: t.w, h: t.h, what, done, back: S.dialog, smooth: i.c.width > t.w * 6, ...extra }; cropTo(d, 'fit'); openDialog(d);
  }
  const cropTo = (d, how) => {
    const W = d.w * 2, H = d.h * 2, a = W / d.c.width, b = H / d.c.height;
    if (how !== 'mid') d.k = how === 'fit' ? Math.min(a, b) : how === 'fill' ? Math.max(a, b) : +how;
    d.x = Math.round((W - d.c.width * d.k) / 2); d.y = Math.round((H - d.c.height * d.k) / 2); d.base = d.base || d.k;
  };
  const cropZoom = (d, k) => { k = Math.max(d.base / 16, Math.min(d.base * 16, k)); const cx = d.w, cy = d.h; d.x = cx - (cx - d.x) * k / d.k; d.y = cy - (cy - d.y) * k / d.k; d.k = k; drawCrop(); };
  function drawCrop() {
    const d = S.dialog, e = $('#crop'); if (!e || !d || d.kind !== 'crop') return;
    const m = d.w < 71 ? 16 : 26, W = d.w * 2, H = d.h * 2; e.width = W + m * 2; e.height = H + m * 2; e.style.width = `calc(${e.width * (d.w < 71 ? 2 : 1)} * var(${d.w > 200 ? '--ul' : '--ub'}))`;
    const g = e.getContext('2d'); for (let y = 0; y < e.height; y += 8) for (let x = 0; x < e.width; x += 8) { g.fillStyle = (x + y) / 8 % 2 ? '#2a383b' : '#223033'; g.fillRect(x, y, 8, 8); }
    g.imageSmoothingEnabled = d.smooth; g.imageSmoothingQuality = 'high'; g.drawImage(d.c, m + d.x, m + d.y, d.c.width * d.k, d.c.height * d.k);
    g.fillStyle = '#0b1416b0'; g.fillRect(0, 0, e.width, m); g.fillRect(0, m + H, e.width, m); g.fillRect(0, m, m, H); g.fillRect(m + W, m, m, H);
    g.strokeStyle = '#ffb03b'; g.strokeRect(m - .5, m - .5, W + 1, H + 1);
    const z = $('#zoom'); if (z && document.activeElement !== z) z.value = Math.log2(d.k / d.base) * 25; $('#zoomv').textContent = Math.round(d.k * 100) + '%';
  }

  // ---- Render ----------------------------------------------------------
  function render() {
    const f = document.activeElement, id = f && f.id, key = f && f.dataset && f.dataset.act ? [f.dataset.act, f.dataset.arg] : null, sel = f && f.selectionStart, end = f && f.selectionEnd, sc = $('#dlg').scrollTop;
    if (S.tab === 'mod' && !M) { const m = PM.newMod(); PM.addPack(m, P.id); if (P.by) m.author = P.by; D.mods.push(m); D.mod = m.id; bind(); save(); }
    $('#tools').innerHTML = btn('undo', T('Undo'), 'small grey', '', undo.length ? '' : 'disabled') + btn('redo', T('Redo'), 'small grey', '', redo.length ? '' : 'disabled');
    $('#tabs').innerHTML = TABS.map(([k, l]) => btn('tab', `${T(l)}<i></i>`, '', k, k === (S.tab === 'words' ? 'info' : S.tab) ? 'aria-current="step"' : '')).join('');
    $('#main').innerHTML = (S.tab === 'mod' ? '' : strip()) + tabs[S.tab]();
    const d = $('#dlg');
    if (S.dialog) {
      $('#dlg-body').innerHTML = dialogs[S.dialog.kind](); if (!d.open) d.showModal(); else d.scrollTop = sc;
      d.querySelectorAll('canvas[data-cell]').forEach(c => { drawPiece(c, S.dialog.cells[c.dataset.cell]); });
      drawCrop(); drawCut();
    }
    snapSoon();
    const back = id ? document.getElementById(id) : key && [...document.querySelectorAll(`[data-act="${key[0]}"]`)].find(x => x.dataset.arg === key[1]);
    if (back && back !== document.activeElement) { back.focus({ preventScroll: true }); if (sel != null && back.setSelectionRange && back.type === 'text' || back.tagName === 'TEXTAREA') try { back.setSelectionRange(sel, end); } catch { /* not a text field */ } }
  }
  const refresh = () => { document.querySelectorAll('[data-live]').forEach(e => { e.innerHTML = live[e.dataset.live](); }); snapSoon(); };
  new ResizeObserver(snapSoon).observe($('#main')); new ResizeObserver(snapSoon).observe($('#dlg'));
  const go = tab => { if (tab === 'mod') { const m = modOf(P); if (m) { D.mod = m.id; bind(); } } S.tab = tab; S.on = null; S.pick = null; S.edit = ''; if (S.dialog) { S.queue = []; S.dialog.back = null; closeDialog(); } else render(); window.scrollTo(0, 0); };
  // Leaving a description puts it back to how the game shows it.
  const closeEdit = () => { if (!S.edit) return; S.edit = ''; render(); };

  // Motion copied from Card:draw and Game:update. Letters use CSS; these need two sines at once.
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), hovs = document.getElementsByClassName('hov'), gems = document.getElementsByClassName('gem'); let lastTint = 0;
  // Size, tilt, shift, then how far down the shadow falls and its size, the same as in runtime.js. Shifts are in percent of the card.
  const MOVE = {
    still: () => [.07, 0, 0, 0, 3.63, .07],
    sway: t => [.07, .2 * Math.sin(2 * t), 0, 0, 3.63, .07],
    bounce: t => { const up = Math.abs(Math.sin(2.5 * t)); return [.07, 0, 0, -6.54 * up, 1.82, .07 - .07 * up]; },
    spin: t => [.07, 1.5 * t % (2 * Math.PI), 0, 0, 3.63, .07],
    pulse: t => { const size = .08 + .08 * Math.sin(3 * t); return [size, 0, 0, 0, .73 + 36.35 * size, size]; },
    circle: t => { const y = 3.27 * Math.sin(2 * t); return [.07, 0, 4.39 * Math.cos(2 * t), y, y + 3.63, .07]; },
    hologram: t => [.14 + .04 * Math.sin(1.8 * t), .1 * Math.sin(1.219 * t), 0, 0, 0, 0], // No shadow, as in the game.
  };
  const pose = (els, s, r, t) => { for (const e of els) e.style.transform = (() => {
      const sh = e.classList.contains('sh'), f = MOVE[(/ m-(\w+)/.exec(e.className) || [])[1]];
      const [size, tilt, x, y, shY, shSize] = f ? f(t) : [s, r, 0, 0, 3.63 + 1.09 * Math.sin(1.8 * t), s];
      return `translate(${x.toFixed(2)}%,${(sh ? shY : y).toFixed(2)}%) rotate(${tilt.toFixed(4)}rad) scale(${(1 + (sh ? shSize : size)).toFixed(4)})`;
    })(); };
  const tick = ms => {
    const t = calm.matches ? 0 : ms / 1000, f = t - Math.floor(t);
    pose(hovs, .07 + .02 * Math.sin(1.8 * t), .05 * Math.sin(1.219 * t), t);
    pose(gems, .05 + .05 * Math.sin(1.8 * t) + .07 * Math.sin(f * Math.PI * 14) * (1 - f) ** 3, .1 * Math.sin(1.219 * t) + .07 * Math.sin(t * Math.PI * 5) * (1 - f) ** 2, t);
    if (ms - lastTint > 90) {
      lastTint = ms; const r = document.documentElement.style, rgb = a => `rgb(${a.map(x => Math.round(Math.min(1, x) * 255)).join()})`, q = Math.sin(t * 1.3), a = .6 + .2 * q, b = .6 + .2 * (1 - q);
      if (document.querySelector('[style*="edition)"]')) { r.setProperty('--dark-edition', rgb([a, Math.min(a, b), b])); r.setProperty('--edition', rgb([0, 6, 3].map(o => .7 + .2 * (1 + Math.sin(t * 1.5 + o))))); }
    }
    requestAnimationFrame(tick);
  };

  // ---- Cutting up a sheet by hand --------------------------------------
  // A piece is {x, y, w, h, type, key, own}: x and y in sheet pixels, w and h in 1x pixels. "own" marks a choice made by hand.
  const pieceSize = type => PM.TYPE[type] || { w: 71, h: 95 };
  const drawPiece = (c, p) => { const d = S.dialog, w = p.w * d.scale, h = p.h * d.scale; c.width = w; c.height = h; c.getContext('2d').drawImage(d.c, p.x, p.y, w, h, 0, 0, w, h); };
  // Cards a hovering layer can go over: the ones on the sheet, and the card the image was added to.
  const hoverable = (d, i) => { const l = d.cells.filter((q, j) => j !== i && q.key && PM.canSoul(q.type, q.key)); return d.over && !l.some(q => q.type + ':' + q.key === d.over) ? [...l, { type: d.over.split(':')[0], key: d.over.split(':')[1] }] : l; };
  // Pictures nobody has set yet carry on from the one before.
  function reflow(d) {
    let type = d.first, last = {}; if (d.from) last[type] = d.from - 1;
    d.cells.forEach(p => {
      if (!p.own) p.type = type;
      const list = PM.TYPE[p.type === '+sticker' ? 'Stake' : p.type];
      if (list) {
        const l = list.cards, at = last[p.type] === undefined ? -1 : last[p.type];
        if (!p.own || !p.key) p.key = (l[at + 1] || [''])[0];
        if (!p.key) p.type = ''; else { last[p.type] = l.findIndex(x => x[0] === p.key); type = p.type; }
      } else if (!p.type) p.key = '';
    });
    d.cells.forEach((p, i) => { if (p.type !== '+soul') return; const h = hoverable(d, i), ok = h.some(q => q.type + ':' + q.key === p.key), near = h.filter(q => { const j = d.cells.indexOf(q); return j >= 0 && j < i; }).pop() || h[0]; if (!ok) p.key = near ? near.type + ':' + near.key : ''; });
  }
  // Finds separate pictures on a sheet that isn't an even grid.
  function islands(c, scale) {
    const W = Math.floor(c.width / scale), H = Math.floor(c.height / scale); if (W * H > 9e6) return { cells: [], full: 0 };
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Uint8Array(W * H), out = []; let full = 0;
    const solid = i => d[((Math.floor(i / W) * scale) * c.width + (i % W) * scale) * 4 + 3] > 20, small = PM.TYPE[S.type].w < 71 ? S.type : 'Tag';
    for (let s = 0; s < W * H; s++) {
      if (seen[s] || !solid(s)) continue; let x0 = W, x1 = 0, y0 = H, y1 = 0; const todo = [s]; seen[s] = 1;
      while (todo.length) {
        const i = todo.pop(), x = i % W, y = (i - x) / W; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [1, 1], [1, -1], [-1, 1]]) { const X = x + a, Y = y + b, j = Y * W + X; if (X >= 0 && Y >= 0 && X < W && Y < H && !seen[j] && solid(j)) { seen[j] = 1; todo.push(j); } }
      }
      const w = x1 - x0 + 1, h = y1 - y0 + 1, tiny = w <= 34 && h <= 34, t = tiny ? PM.TYPE[small] : { w: 71, h: 95 };
      if (w > t.w || h > t.h || Math.max(w / t.w, h / t.h) < (tiny ? .6 : .35)) continue;
      if (w > t.w * .9 && h > t.h * .9) full++;
      // Centre the frame on the picture's exact edges.
      let l = c.width, r = 0, u = c.height, b = 0; for (let y = Math.max(0, (y0 - 1) * scale); y < Math.min(c.height, (y1 + 2) * scale); y++) for (let x = Math.max(0, (x0 - 1) * scale); x < Math.min(c.width, (x1 + 2) * scale); x++) if (d[(y * c.width + x) * 4 + 3] > 20) { l = Math.min(l, x); r = Math.max(r, x + 1); u = Math.min(u, y); b = Math.max(b, y + 1); }
      const fit = (from, to, size, max) => Math.max(0, Math.min(max - size, Math.round((from + to - size) / 2)));
      out.push({ x: fit(l, r, t.w * scale, c.width), y: fit(u, b, t.h * scale, c.height), w: t.w, h: t.h, ...(tiny && { type: small, own: true, key: '' }) });
    }
    out.sort((a, b) => Math.abs(a.y - b.y) > 20 * scale ? a.y - b.y : a.x - b.x); return { cells: out, full };
  }
  const gridSize = (c, scale) => [PM.TYPE[S.type], PM.TYPE.Joker, PM.TYPE.Tag, PM.TYPE.Stake].find(t => c.width % (t.w * scale) === 0 && c.height % (t.h * scale) === 0);
  function openPieces(c, scale, from = '', to = '') {
    const t = gridSize(c, scale); let cells = [];
    if (t) for (let y = 0; y < c.height; y += t.h * scale) for (let x = 0; x < c.width; x += t.w * scale) { if (!PF.blank(PF.crop(c, x, y, t.w * scale, t.h * scale))) cells.push({ x, y, w: t.w, h: t.h }); }
    else cells = islands(c, scale).cells;
    const size = t || PM.TYPE.Joker, first = PM.TYPE[S.type].w === size.w && PM.TYPE[S.type].h === size.h ? S.type : PM.TYPES.find(x => x.w === size.w).id;
    const d = { kind: 'pieces', c, scale, cells, at: 0, first, from: from && first === S.type ? PM.TYPE[first].cards.findIndex(x => x[0] === from) : 0 };
    if (to) {
      const [type, key] = to.split(':'); if (PM.canSoul(type, key)) d.over = to;
      if (cells.length === 2 && d.over) { Object.assign(cells[0], { type, key, own: true }); Object.assign(cells[1], { type: '+soul', key: to, own: true }); }
    }
    // Card skin sheets often hold just the face cards, with or without the ace, one suit per row.
    const ranks = S.type === 'Skin' && t && t.w === 71 && { 3: 'JQK', 4: 'JQKA', 13: '23456789TJQKA' }[c.width / 71 / scale], rows = c.height / 95 / scale;
    if (ranks && (rows === 1 || rows === 4)) cells.forEach(p => Object.assign(p, { type: 'Skin', key: (rows === 4 ? 'HCDS'[p.y / 95 / scale] : (from || 'H')[0]) + '_' + ranks[p.x / 71 / scale], own: true }));
    // Coming from a card, go back to it afterwards.
    const o = S.dialog, back = o && (o.kind === 'card' ? o : o.back && o.back.kind === 'card' ? o.back : null); if (o && o.url) URL.revokeObjectURL(o.url); d.back = back; reflow(d); openDialog(d);
  }
  // Which scale a home-made sheet was drawn at, or 0 when it doesn't look like a sheet.
  function sheetScale(c) {
    const s = [2, 1].filter(x => gridSize(c, x)); if (s.length) return s.length === 2 ? (looksSmall(c, gridSize(c, 1)) && !(c.width === 142 && c.height === 190) ? 1 : 2) : s[0];
    const a = islands(c, 2), b = islands(c, 1); return Math.max(a.cells.length, b.cells.length) < 2 || !(a.full + b.full) ? 0 : b.full > a.full ? 1 : 2;
  }
  const cutView = () => { const d = S.dialog, e = $('#cut'); return e && d && d.kind === 'pieces' ? { d, e, g: e.getContext('2d') } : null; };
  function drawCut() {
    const v = cutView(); if (!v) return; const { d, e, g } = v, W = d.c.width, H = d.c.height; e.width = W; e.height = H; e.style.maxWidth = W * (d.scale === 1 ? 2 : 1) + 'px'; e.style.aspectRatio = W + '/' + H;
    const k = W / (e.getBoundingClientRect().width || W); g.fillStyle = '#223033'; g.fillRect(0, 0, W, H); g.drawImage(d.c, 0, 0); g.font = `${18 * k}px m6x11`; g.textBaseline = 'top';
    d.cells.forEach((p, i) => { const on = i === d.at; g.lineWidth = (on ? 4 : 2) * k; g.strokeStyle = on ? '#ffb03b' : p.type ? '#fff' : '#8fa3a8'; g.strokeRect(p.x + g.lineWidth / 2, p.y + g.lineWidth / 2, p.w * d.scale - g.lineWidth, p.h * d.scale - g.lineWidth); const n = String(i + 1), w = g.measureText(n).width + 8 * k; g.fillStyle = on ? '#8a5600' : '#1e2b2d'; g.fillRect(p.x, p.y, w, 20 * k); g.fillStyle = '#fff'; g.fillText(n, p.x + 4 * k, p.y + k); });
  }
  const showPiece = () => { const e = document.querySelector('.piece.at'); if (e) e.scrollIntoView({ block: 'nearest' }); };
  const addPiece = (x, y) => { const d = S.dialog, last = d.cells.filter(p => PM.TYPE[p.type]).pop(), t = pieceSize(last ? last.type : d.first), w = t.w * d.scale, h = t.h * d.scale; d.cells.push({ x: Math.round(Math.max(0, Math.min(d.c.width - w, x - w / 2))), y: Math.round(Math.max(0, Math.min(d.c.height - h, y - h / 2))), w: t.w, h: t.h }); d.at = d.cells.length - 1; reflow(d); render(); showPiece(); };

  // ---- Bringing art in -------------------------------------------------
  const STICKER_SPOT = { stake_white: [1, 0], stake_red: [2, 0], stake_green: [3, 0], stake_black: [0, 1], stake_blue: [4, 0], stake_purple: [1, 1], stake_orange: [2, 1], stake_gold: [3, 1] };
  // Is this a grid of 1x cards rather than 2x ones? Card corners are see-through, so look at
  // the corners of every 1x cell: on a 2x sheet, half of those land in the middle of a card.
  const looksSmall = (c, t) => {
    const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let clear = 0, n = 0;
    for (let y = 0; y < c.height; y += t.h) for (let x = 0; x < c.width; x += t.w) for (const [a, b] of [[0, 0], [t.w - 1, 0], [0, t.h - 1], [t.w - 1, t.h - 1]]) { n++; if (d[((y + b) * c.width + x + a) * 4 + 3] < 128) clear++; }
    return clear / n > .9;
  };
  const pick = (accept, multiple, f) => { const i = $('#picker'); i.value = ''; i.accept = accept; i.multiple = multiple; i.onchange = () => i.files.length && f([...i.files]); i.click(); };
  const size = field => field === 'sticker' ? { w: 71, h: 95 } : PM.TYPE[S.dialog && S.dialog.type || S.type];

  // Reads one picture meant for one card: plain, card + hovering layer, or animation strip.
  function single(c, t, type, field) {
    for (const s of [2, 1]) {
      const w = t.w * s, h = t.h * s;
      if (c.width === w && c.height === h) return { art: PF.art(c, s), scale: s };
      if (type === 'Blind' && field === 'art' && c.height === h && c.width % w === 0) return { art: PF.art(c, s, c.width / w), scale: s };
    }
    if (field === 'art' && PM.CAN_SOUL.includes(type)) for (const s of [2, 1]) {
      const w = t.w * s, h = t.h * s;
      if (c.width === w * 2 && c.height === h) return { art: PF.art(PF.crop(c, 0, 0, w, h), s), soul: PF.art(PF.crop(c, w, 0, w, h), s), scale: s };
      if (c.width === w && c.height === h * 2) return { art: PF.art(PF.crop(c, 0, 0, w, h), s), soul: PF.art(PF.crop(c, 0, h, w, h), s), scale: s };
    }
    return null;
  }
  // A 2x sticker sheet is the same size as a 1x tarot sheet, so the open tab breaks the tie.
  const findSheet = c => {
    const hits = []; for (const s of [1, 2]) for (const t of PM.TYPES) if (c.width === t.w * t.cols * s && c.height === t.h * t.rows * s) hits.push({ file: t.file, scale: s, type: t.id });
    const stick = S.type === 'Stake' && hits.find(h => h.type === 'Sticker');
    return hits.find(h => h.type === S.type) || stick || hits[0] || null;
  };

  function openSheet(imgs, file) {        // imgs: [{c, scale}]
    const parts = PM.TYPES.filter(t => t.file === file).map(t => ({ type: t.id, label: PM.nameOf(t.id), on: t.id === S.type }));
    if (file === 'Enhancers.png') parts.push({ gem: true, label: T("The Soul's hovering gem"), on: S.type === 'Spectral' });
    if (file === 'stickers.png') parts.push({ stakes: true, label: T('Stake stickers on Jokers'), on: S.type === 'Stake' });
    if (!parts.some(p => p.on)) parts.forEach(p => { p.on = !!p.type; });
    imgs[0].c.toBlob(b => openDialog({ kind: 'sheet', imgs, file, parts, skip: true, mode: 'replace', url: URL.createObjectURL(b) }));
  }
  function takeSheet(d) {
    let n = 0; const main = d.imgs[d.imgs.length - 1];
    const cell = (t, x, y, w = t.w, h = t.h) => {
      const m = PF.crop(main.c, x * w * main.scale, y * h * main.scale, w * main.scale, h * main.scale); if (PF.blank(m)) return null;
      const o = d.imgs.reduce((a, i) => ({ ...a, ...PF.art(i === main ? m : PF.crop(i.c, x * w * i.scale, y * h * i.scale, w * i.scale, h * i.scale), i.scale) }), {});
      return { o, m };
    };
    const isOriginal = (type, x, y, m) => { if (!d.skip || !PF.sheetOf(type) || x === null) return false; const o = PF.original(type, x, y, type === 'Skin' && d.mode !== 'new' && (setsOf('Skin').find(s => s.id === S.set) || setsOf('Skin')[0] || {}).hc); return PF.same(main.scale === 2 ? o : PF.crop(o, 0, 0, o.width, o.height, m.width, m.height), m); };
    commit(() => {
      for (const p of d.parts.filter(x => x.on)) {
        if (p.gem) { const g = cell(PM.TYPE.Seal, 0, 1); if (g && !isOriginal('Seal', 0, 1, g.m)) { const s = ensure('Spectral'), i = PM.cardInfo('Spectral', 'c_soul'); put(s, 'c_soul', 'soul', g.o); if (!s.cards.c_soul.art && PF.game) put(s, 'c_soul', 'art', PF.art(PF.original('Spectral', i.x, i.y), 2)); n++; } continue; }
        if (p.stakes) { const s = ensure('Stake'); for (const [k, [x, y]] of Object.entries(STICKER_SPOT)) { const g = cell(PM.TYPE.Sticker, x, y); if (g) { put(s, k, 'sticker', g.o, d.mode === 'other'); n++; } } continue; }
        const t = PM.TYPE[p.type], had = setsOf(p.type).some(s => PM.artKeys(s).length), got = {};
        for (const [k, , x, y, sx, sy] of t.cards) {
          if (x === null) continue; // Not on this mod's sheet any more.
          if (p.type === 'Blind') {
            const f = t.cols, row = PF.crop(main.c, 0, y * t.h * main.scale, f * t.w * main.scale, t.h * main.scale); if (PF.blank(row)) continue;
            const o0 = d.skip && PF.game && PF.crop(PF.game[t.file].img, 0, y * t.h * 2, f * t.w * 2, t.h * 2, row.width, row.height); if (o0 && PF.same(o0, row)) continue;
            got[k] = { art: d.imgs.reduce((a, i) => ({ ...a, ...PF.art(i === main ? row : PF.crop(i.c, 0, y * t.h * i.scale, f * t.w * i.scale, t.h * i.scale), i.scale, f) }), {}) }; continue;
          }
          const a = cell(t, x, y), so = sx === undefined || sx === null ? null : cell(t, sx, sy); if (!a && !(so && PM.CAN_SOUL.includes(p.type) && !isOriginal(p.type, sx, sy, so.m))) continue;
          if (a && isOriginal(p.type, x, y, a.m) && (!so || isOriginal(p.type, sx, sy, so.m))) continue;
          got[k] = { art: a && a.o, soul: so && so.o };
        }
        if (!Object.keys(got).length) continue;
        let s = ensure(p.type); if (d.mode === 'new' && had) { s = variant(s); if (p.type === S.type) S.set = s.id; }
        for (const [k, g] of Object.entries(got)) { if (g.art) put(s, k, 'art', g.art, d.mode === 'other'); if (g.soul) put(s, k, 'soul', g.soul, d.mode === 'other'); n++; }
      }
    });
    closeDialog(); toast(n ? N(n, 'Added {n} image.', 'Added {n} images.') : T('Nothing new was found on that sheet.'), !n);
  }

  // Everything dropped or chosen lands here. target is a card key, or '' for the whole tab.
  async function take(files, target, field = 'art', keep = false) {
    try {
      const cards = files.filter(f => /\.json$/i.test(f.name)); if (cards.length) return openCards(cards);
      const zip = files.find(f => /\.(zip|project)$/i.test(f.name)); if (zip) return openProject(zip);
      const type = S.dialog && S.dialog.type || S.type, t = field === 'art' || field === 'soul' ? PM.TYPE[type] : size(field);
      const imgs = []; for (const f of files) if (/^image\//.test(f.type) || /\.(png|webp|gif|jpe?g|bmp)$/i.test(f.name)) imgs.push({ name: f.name, c: await PF.fromFile(f) });
      if (!imgs.length) return toast(T("Those aren't images. PNG files work best."), true);
      if (type === 'Logo') target = target || PM.TYPE.Logo.cards[0][0];

      if (target) {
        const jobs = imgs.slice(0, 2).map(i => ({ ...i, r: single(i.c, t, type, field) }));
        if (jobs.length === 2 && !(jobs[0].r && jobs[1].r && jobs[0].r.scale !== jobs[1].r.scale)) jobs.pop();
        const j = jobs[0];
        const cut = (field === 'art' || field === 'soul') && PM.canSoul(type, target), to = type + ':' + target;
        // Card and hovering layer in one image: show both, so the artist can say which is which.
        if (jobs.length === 1 && j.r && j.r.soul) return openPieces(j.c, j.r.scale, target, to);
        if (!j.r && field === 'art' && !S.dialog) {
          const sh = findSheet(j.c); if (sh) return openSheet([{ c: j.c, scale: sh.scale }], sh.file);
          const s = type === 'Logo' ? 0 : sheetScale(j.c); if (s) return openPieces(j.c, s, target, to);
        }
        if (!j.r && cut && S.dialog) { const s = sheetScale(j.c); if (s) return openPieces(j.c, s, target, to); }
        const d = S.dialog, add = (r, more) => { const s = d && byId(d.set) || ensure(type); if (d) d.set = s.id; put(s, target, field, r.art, more); if (r.soul) put(s, target, 'soul', r.soul, more); };
        if (!j.r) return openCrop(j, t, { art: PM.cardInfo(type, target).name, soul: T('A hovering layer'), sticker: T('A sticker') }[field], c => commit(() => add({ art: PF.art(c, 2) }, keep)), { sheet: type !== 'Logo' && (field === 'art' && !S.dialog || cut), to });
        commit(() => jobs.forEach((x, n) => add(x.r, keep || n > 0)));
        if (j.r.soul && PM.canSoul(type, target)) toast(T('The second half was added as a hovering layer.'));
        return;
      }

      const sheets = imgs.map(i => ({ ...i, sh: findSheet(i.c) })).filter(i => i.sh);
      if (sheets.length) {
        const a = sheets[0], b = sheets.find(x => x !== a && x.sh.file === a.sh.file && x.sh.scale !== a.sh.scale);
        if (sheets.length > (b ? 2 : 1)) toast(T('Add one sheet at a time. Starting with the first.'));
        return openSheet([a, b].filter(Boolean).map(x => ({ c: x.c, scale: x.sh.scale })).sort((x, y) => x.scale - y.scale), a.sh.file);
      }
      // Files can be named after a card in English or in the site's language.
      const bare = s => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ''), whole = s => bare(s.replace(/\.[^.]+$/, '').replace(/[ _-]?(1x|2x)$/i, ''));
      const plain = s => PM.slug(s.replace(/\.[^.]+$/, '')).replace(/_?(1x|2x)$/, '').replace(/_original$/, ''), done = [], lost = [];
      for (const i of imgs) {
        const n = plain(i.name), full = whole(i.name); let ct; const card = [t, ...PM.TYPES].map(x => { const c = x.cards.find(([k, l]) => k.toLowerCase() === n || k.replace(/^[a-z]+_/, '').toLowerCase() === n || full && bare(l) === full || n && PM.slug(PM.englishName(x.id, k)).replace(/^the_/, '') === n.replace(/^the_/, '')); if (c) ct = ct || x.id; return c; }).find(Boolean);
        card ? done.push([card[0], i, ct]) : lost.push(i);
      }
      if (imgs.length === 1 && lost.length) {
        const s = sheetScale(imgs[0].c); if (s) return openPieces(imgs[0].c, s, (t.cards.find(([k]) => !(cur() && cur().cards[k])) || t.cards[0])[0]);
      }
      if (imgs.length === 1 && done.length) { const [k, i, y] = done[0], r = single(i.c, PM.TYPE[y], y, 'art'); if (r && r.soul) { S.type = y; return openPieces(i.c, r.scale, k, y + ':' + k); } }
      // Wrong sizes are fitted by hand, one after another.
      const good = [], odd = []; for (const [k, i, y] of done) { const r = single(i.c, PM.TYPE[y], y, 'art'); r ? good.push([k, r, y]) : odd.push([k, i, y]); }
      if (imgs.length === 1 && lost.length) odd.push(['', lost.pop(), type]);
      if (good.length) { commit(() => { const seen = {}; for (const [k, r, y] of good) { const s = ensure(y); put(s, k, 'art', r.art, seen[k]); if (r.soul) put(s, k, 'soul', r.soul, seen[k]); seen[k] = 1; } }); toast(N(good.length, 'Added {n} image.', 'Added {n} images.')); }
      if (lost.length) toast(N(lost.length, '"{file}" doesn\'t match any name in the game. Drop it where it belongs instead.', '{n} files don\'t match any names in the game. Drop each one where it belongs instead.', { file: lost[0].name }), !good.length);
      const place = odd.map(([k, i, y]) => () => openCrop(i, PM.TYPE[y], k ? PM.cardInfo(y, k).name : T('A {noun}', { noun: noun(y) }), (c, key) => commit(() => put(ensure(y), k || key, 'art', PF.art(c, 2))), k ? { sheet: imgs.length === 1 } : { choose: y, key: '', sheet: true }));
      if (place.length) { S.queue.push(...place.slice(1)); place[0](); }
    } catch (e) { console.error(e); toast(e.message || T('That file could not be read.'), true); }
  }

  const validProject = o => o && Array.isArray(o.sets) && o.sets.every(s => PM.TYPE[s.type] && s.cards && typeof s.cards === 'object');
  // Only data-URL pictures and known cards are kept from an opened file.
  const str = s => typeof s === 'string' ? s : '';
  const img = i => i && typeof i === 'object' && [i.a, i.b].some(Boolean) && [i.a, i.b].every(x => !x || /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(x)) ? { ...(i.a && { a: i.a }), ...(i.b && { b: i.b }), ...(i.f > 1 && { f: Math.min(200, i.f | 0) }) } : null;
  // Translations from a file: known languages and fields only.
  const words = (from, to, keys) => { for (const l of PM.LANGS) for (const k of keys) PM.translate(to, l, k, str(from.tr && from.tr[l] && from.tr[l][k])); return to; };
  function cleanPack(o) {
    const n = PM.newPack(), ids = {}; n.name = str(o.name); n.packText = str(o.packText); n.dynamicIcon = !!o.dynamicIcon; n.by = str(o.by); words(o, n, ['name', 'packText']); if (Array.isArray(o.langs) && PM.LANGS.some(l => o.langs.includes(l))) n.langs = PM.packLangs(o);
    n.sets = o.sets.map(s => { const x = PM.newSet(s.type, str(s.name)); ids[s.id] = x.id; Object.assign(x, { on: !!s.on, group: str(s.group), iconKey: str(s.iconKey), iconArt: img(s.iconArt) }); words(s, x, ['name', 'look']);
      if (s.type === 'Skin') Object.assign(x, { of: str(s.of), look: str(s.look), hc: !!s.hc, colours: Object.fromEntries(PM.SUITS.map(([k]) => [k, PM.hex((s.colours || {})[k], '')]).filter(e => e[1])) });
      for (const [k, c] of Object.entries(s.cards)) if (PM.cardInfo(s.type, k) && c) { const y = {}; for (const f of ['art', 'soul', 'sticker']) { const i = img(c[f]); if (i) y[f] = i; } for (const f of ['name', 'text', 'badge', 'badgeColour', 'colour', 'move']) if (str(c[f])) y[f] = c[f]; if (c.nomark) y.nomark = true; words(c, y, ['name', 'text', 'badge']); x.cards[k] = y; } return x; });
    for (const x of n.sets) if (x.of) x.of = ids[x.of] || '';
    n.iconSet = ids[o.iconSet] || ''; return PM.normalise(n);
  }
  function cleanMod(o, ids) {
    const n = PM.newMod(); for (const k of Object.keys(n)) if (typeof n[k] === 'string' && k !== 'id' && str(o[k])) n[k] = o[k];
    n.modicon = img(o.modicon); words(o, n, ['name', 'desc']); for (const x of Array.isArray(o.packs) ? o.packs : []) if (x && ids[x.id] && /^pack(_\d+)?$/.test(x.key) && !n.packs.some(y => y.key === x.key)) n.packs.push({ id: ids[x.id], key: x.key }); return n;
  }
  // Opened files are always added next to what's already here, never over it.
  async function openProject(file) {
    try {
      let txt; if (/\.zip$/i.test(file.name)) { const z = await PF.unzip(file), k = Object.keys(z).find(n => n.endsWith('pack-maker.project')); if (!k) throw new Error(T("That zip wasn't made here, so it can't be opened as a project. You can still add its sheets one by one.")); txt = PF.text(await z[k]()); } else txt = await file.text();
      let o = JSON.parse(txt); if (o && o.v === 1 && validProject(o)) o = PM.fromV1(o);
      if (!o || !Array.isArray(o.packs) || !o.packs.length || !o.packs.every(x => x && Array.isArray(x.sets))) throw 0;
      await adoptCards(o); if (!o.packs.every(validProject)) throw 0;
      const ids = {}, packs = o.packs.map(x => { const n = cleanPack(x); ids[x.id] = n.id; return n; }), mod = o.mod && typeof o.mod === 'object' ? cleanMod(o.mod, ids) : null;
      if (S.dialog) { S.queue = []; S.dialog.back = null; closeDialog(); }
      commit(() => { dropBlank(); D.packs.push(...packs); if (mod && mod.packs.length) D.mods.push(mod); D.pack = packs[0].id; D.mod = mod ? mod.id : ''; S.set = ''; }, true); S.type = P.sets[0] ? P.sets[0].type : S.type; go('cards'); toast(N(packs.length, 'Opened "{pack}".', 'Opened {n} packs.', { pack: P.name || T('Unnamed pack') }));
    } catch (e) { toast(e && e.message && !(e instanceof SyntaxError) ? e.message : T('That project file could not be opened.'), true); }
  }
  // Files from the Pack Factory Exporter: the cards of another mod.
  async function openCards(files) {
    const added = [], failed = [];
    for (const f of files) try {
      let o; try { o = JSON.parse(await f.text()); } catch { throw new Error(T('"{file}" could not be read.', { file: f.name })); }
      o = PM.readCards(o); const id = o.mod.id, old = PM.MODS[id]; if (!o.types.length) throw new Error(T("{mod} has no Jokers, consumables or vouchers, so there's nothing to edit here yet.", { mod: o.mod.name }));
      const types = PM.addCards(old ? PM.mergeCards(o, old, D.packs) : o); await PF.loadMod(id);
      try { await PF.saveAll([['cards:' + id, PM.MODS[id]]], []); } catch { toast(T("This browser won't save these cards, so you'll have to add the file again next time."), true); }
      added.push([o.mod.name, types]);
    } catch (e) { console.error(e); failed.push(e.message); }
    if (added.length) {
      S.queue = []; if (S.dialog) { S.dialog.back = null; closeDialog(); }
      S.type = added[0][1][0].id; S.set = ''; S.find = ''; S.show = 'all'; S.pick = null; save(); go('cards');
      const n = added.reduce((a, [, t]) => a + t.reduce((b, x) => b + x.cards.length, 0), 0); toast(N(n, 'Added {n} card from {mods}.', 'Added {n} cards from {mods}.', { mods: I18N.and(added.map(a => a[0])) }));
    }
    failed.forEach(x => toast(x, true));
  }
  // Opened packs bring the names of the cards they change, for mods that aren't here yet.
  async function adoptCards(o) {
    for (const x of Array.isArray(o.cards) ? o.cards : []) { const c = PM.readCards(x), id = c.mod.id, had = PM.MODS[id]; PM.addCards(had ? PM.mergeCards(had, c, o.packs) : c); await PF.loadMod(id); PF.saveAll([['cards:' + id, PM.MODS[id]]], []).catch(() => {}); }
  }
  const usesMod = (l, id) => l.some(p => p.sets.some(s => (PM.TYPE[s.type] || {}).mod === id && Object.keys(s.cards).length));

  const blankPack = p => !p.sets.length && !p.name && !p.packText;
  const dropBlank = () => { const gone = D.packs.filter(blankPack).map(p => p.id); D.packs = D.packs.filter(p => !gone.includes(p.id)); D.mods.forEach(m => { m.packs = m.packs.filter(x => !gone.includes(x.id)); }); D.mods = D.mods.filter(m => m.packs.length); };
  const editPack = id => { D.pack = id; D.mod = ''; bind(); S.set = ''; S.find = ''; if (P.sets[0]) S.type = P.sets[0].type; save(); };
  const saveCanvas = (c, name) => c.toBlob(b => PF.save(b, name));
  const code = () => (S.code === 'json' ? PM.buildJson : S.code === 'loc' ? PM.buildLoc : PM.buildLua)(bundle());

  // ---- Actions ---------------------------------------------------------
  const A = {
    tab: go, close: () => { tidyDialog(); closeDialog(); }, yes: () => { const f = S.dialog.go; closeDialog(); f(); },
    undo: () => step(undo, redo), redo: () => step(redo, undo), goto: arg => { const [to, id] = arg.split('|'), [tab, l] = to.split(':'); if (id) editPack(id); if (l) { S.lang = l; S.left = false; } go(tab); },
    lang: l => { S.lang = l; S.edit = ''; S.tab === 'words' ? render() : go('words'); }, left: k => { S.left = !!k; S.edit = ''; render(); },
    dellang: l => { const f = () => commit(() => { P.langs = P.langs.filter(x => x !== l); for (const x of PM.textsOf(P)) for (const o of x.of) PM.translate(o, l, x.k, ''); S.edit = ''; }), name = I18N.LANGS.find(x => x[0] === l)[1]; PM.textsOf(P).some(x => PM.isDone(x, l)) ? confirm(T('Remove {language}?', { language: name }), T('This removes its translations from this pack. You can undo it.'), T('Remove'), f) : f(); },
    mods: () => openDialog({ kind: 'mods' }), pickcards: () => pick('.json', true, f => openCards(f)),
    exporter: async () => { try { const dir = 'PackFactoryExporter/', files = await Promise.all(['PackFactoryExporter.json', 'main.lua'].map(async f => { const x = await fetch('exporter/' + dir + f); if (!x.ok) throw 0; return { name: dir + f, data: await x.text() }; })); PF.save(PF.zip(files), 'PackFactoryExporter.zip'); toast(T('The exporter is in your downloads.')); } catch { toast(T('The exporter could not be downloaded. Try again in a moment.'), true); } },
    modx: id => {
      const name = PM.MODS[id].mod.name; if (usesMod(D.packs, id)) return toast(T('Your packs have art for {mod}. Remove that art first.', { mod: name }), true);
      if ([...undo, ...redo].some(d => usesMod(d.packs, id))) { undo = []; redo = []; }
      for (const d of [D, ...undo, ...redo]) for (const p of d.packs) p.sets = p.sets.filter(s => PM.TYPE[s.type].mod !== id);
      if (PM.TYPE[S.type].mod === id) { S.type = 'Joker'; S.set = ''; } PM.removeCards(id); PF.loadMod(id); PF.saveAll([], ['cards:' + id]).catch(() => {}); save(true); render(); toast(T('Removed {mod}.', { mod: name }));
    },
    library: () => openDialog({ kind: 'packs' }), openpack: id => { if (id !== D.pack) editPack(id); go('cards'); },
    newpack: () => { const old = D.packs.find(blankPack); if (old) editPack(old.id); else commit(() => { const p = PM.newPack(); D.packs.push(p); D.pack = p.id; D.mod = ''; S.set = ''; }); go('cards'); },
    copypack: id => commit(() => { const p = D.packs.find(x => x.id === id), n = { ...clone(p), id: PM.newId(), name: T('{pack} copy', { pack: p.name || T('Unnamed pack') }) }; D.packs.splice(D.packs.indexOf(p) + 1, 0, n); }, true),
    savepack: id => { const p = D.packs.find(x => x.id === id); PF.save(new Blob([PF.project([p])], { type: 'application/json' }), (PM.slug(p.name) || 'pack') + '.project'); toast(T('Pack saved to your downloads.')); },
    delpack: id => { const p = D.packs.find(x => x.id === id), f = () => { commit(() => { D.packs = D.packs.filter(x => x.id !== id); D.mods.forEach(m => { m.packs = m.packs.filter(x => x.id !== id); }); D.mods = D.mods.filter(m => m.packs.length); S.set = ''; }, true); toast(T('Pack deleted. You can undo it until you close this page.')); }; blankPack(p) ? f() : confirm(T('Delete "{name}"?', { name: p.name || T('Unnamed pack') }), T('This removes the pack and all its art from this browser.'), T('Delete'), f); },
    mod: id => { D.mod = id; bind(); S.edit = ''; save(); render(); },
    newmod: () => commit(() => { const m = PM.newMod(), last = D.mods[D.mods.length - 1]; if (last) m.author = last.author; D.mods.push(m); D.mod = m.id; }),
    delmod: () => confirm(T('Delete the mod "{name}"?', { name: PM.modName(bundle()) }), T("Your packs stay. Only the mod's own details are removed. You can undo it."), T('Delete'), () => commit(() => { D.mods = D.mods.filter(m => m !== D.mods.find(x => x.id === D.mod)); D.mod = ''; })),
    modpack: id => commit(() => { M.packs.some(x => x.id === id) ? M.packs = M.packs.filter(x => x.id !== id) : PM.addPack(M, id); }),
    open: () => pick('.project,.zip', false, f => openProject(f[0])),
    rfedit: id => { S.edit = id; render(); const e = document.getElementById(id); e.focus(); e.setSelectionRange(e.value.length, e.value.length); },
    fmt: arg => {
      const [id, k, v] = arg.split('|'), e = document.getElementById(id), a = e.selectionStart, b = e.selectionEnd; if (a === b) { toast(T('Select the text you want to change first.')); return e.focus(); }
      const r = PT.apply(e.value, a, b, PT.EDIT[k](v)); if (!r) return; mark(); typing = e; e.value = r.text; e.dispatchEvent(new Event('input', { bubbles: true })); e.focus(); e.setSelectionRange(r.from, r.to);
    },
    textx: () => commit(() => { const c = dcard(); PM.LANGS.forEach(l => PM.translate(c, l, 'text', '')); delete c.text; tidy(dset(), S.dialog.key); S.edit = ''; }),
    modicon: () => pick('image/*', false, async f => { try { const c = await PF.fromFile(f[0]), s = [1, 2].find(s => c.width === 34 * s && c.height === 34 * s), use = art => commit(() => { M.modicon = art; }); s ? use(PF.art(c, s)) : openCrop({ name: f[0].name, c }, { w: 34, h: 34 }, T('The Mods menu icon'), o => use(PF.art(o, 2))); } catch (e) { toast(e.message, true); } }), modiconx: () => commit(() => { M.modicon = null; }),
    type: k => { S.type = k; S.set = ''; S.find = ''; S.pick = null; render(); }, set: k => { S.set = k; S.pick = null; render(); }, show: k => { S.show = k; render(); }, goset: k => { S.type = byId(k).type; S.set = k; go('cards'); },
    variant: id => { let n; commit(() => { n = variant(byId(id)); S.set = n.id; S.type = n.type; }); toast(PM.isSkin(n) ? T('Add art to "{name}". Players can switch between your skins.', { name: n.name }) : T('Add art to "{name}". Players can switch between your variants.', { name: n.name })); go('cards'); },
    version: id => { commit(() => { const n = version(byId(id)); S.set = n.id; S.type = 'Skin'; }); toast(T('Now add the cards for these colours.')); go('cards'); },
    hc: id => commit(() => { const s = byId(id); s.hc = !s.hc; }), suitx: id => commit(() => { byId(id).colours = {}; }),
    nomark: () => commit(() => { const c = dcard(); c.nomark = !c.nomark; }), colourx: () => commit(() => { delete dcard().colour; }), addlayer: () => { S.dialog.layer = S.dialog.key; render(); },
    delset: id => { const s = byId(id), n = Object.keys(s.cards).length, f = () => commit(() => { P.sets = P.sets.filter(x => x !== byId(id)); S.set = ''; }); n ? confirm(T('Delete "{name}"?', { name: s.name }), N(n, 'This removes {n} card. You can undo it.', 'This removes {n} cards. You can undo it.'), T('Delete'), f) : f(); },
    pickmode: () => { S.pick = S.pick ? null : new Set(); render(); }, picktoggle: k => { S.pick.has(k) ? S.pick.delete(k) : S.pick.add(k); render(); },
    pickall: () => { S.pick = new Set(Object.entries(cur().cards).filter(([, c]) => c.art || c.soul || c.sticker).map(([k]) => k)); render(); },
    pickclear: () => { const n = S.pick.size; commit(() => { const s = cur(); for (const k of S.pick) { const c = s.cards[k]; if (c) { delete c.art; delete c.soul; delete c.sticker; tidy(s, k); } } S.pick = null; }); toast(N(n, 'Removed art from {n} card. You can undo it.', 'Removed art from {n} cards. You can undo it.')); },
    pick: () => pick('image/*,.json', true, f => take(f, '')),
    edit: arg => { const [set, key] = arg.split('|'); openDialog({ kind: 'card', set, key, type: set ? byId(set).type : S.type }); },
    step: n => { const d = S.dialog, l = PM.TYPE[d.type].cards, k = l[l.findIndex(x => x[0] === d.key) + +n]; if (k) { tidyDialog(); d.key = k[0]; S.edit = ''; render(); } },
    art: f => pick('image/*', true, x => take(x, S.dialog.key, f)), artx: f => commit(() => { delete dcard()[f]; if (f === 'art') delete dcard().nomark; delete dcard()[f === 'soul' ? 'move' : f === 'art' ? 'colour' : '']; tidy(dset(), S.dialog.key); }),
    origart: () => commit(() => { const d = S.dialog, i = PM.cardInfo(d.type, d.key); put(dset(), d.key, 'art', PF.art(PF.original(d.type, i.x, i.y), 2)); }),
    size: f => { const want = dcard()[f].a ? 2 : 1; pick('image/*', false, async x => { try { const c = await PF.fromFile(x[0]), z = size(f), n = dcard()[f].f || 1; if (c.width !== z.w * want * n || c.height !== z.h * want) return toast(T('The {n}x image needs to be {size} pixels.', { n: want, size: `${z.w * want * n} × ${z.h * want}` }), true); commit(() => put(dset(), S.dialog.key, f, PF.art(c, want, n), true)); } catch (e) { toast(e.message, true); } }); },
    clearcard: () => commit(() => { delete dset().cards[S.dialog.key]; S.edit = ''; }),
    saveorig: arg => { const [n, f] = arg.split('|'), d = S.dialog, i = PM.cardInfo(d.type, d.key), t = PM.TYPE[d.type], at = f === 'soul' ? i.soul : i, w = d.type === 'Blind' ? t.w * t.cols : t.w; saveCanvas(PF.crop(PF.sheetOf(at.from || d.type, dset() && dset().hc).img, at.x * t.w * 2, at.y * t.h * 2, w * 2, t.h * 2, w * n, t.h * n), `${d.key}${f === 'soul' ? ' hovering' : ''} original ${n}x.png`); },
    saveart: async arg => { const [n, f] = arg.split('|'), z = size(f), key = S.dialog.key; saveCanvas(await PF.sized(dcard()[f], z.w, z.h, +n), `${key}${f === 'art' ? '' : f === 'soul' ? ' hovering' : ' sticker'} ${n}x.png`); },
    part: i => { const p = S.dialog.parts[i]; p.on = !p.on; render(); }, skip: () => { S.dialog.skip = !S.dialog.skip; render(); }, mode: k => { S.dialog.mode = k; render(); }, sheetgo: () => takeSheet(S.dialog),
    flip: () => { const d = S.dialog, b = d.back; openPieces(d.c, 3 - d.scale, '', d.over || ''); S.dialog.back = b; },
    ownlayout: () => { const i = S.dialog.imgs[S.dialog.imgs.length - 1]; openPieces(i.c, i.scale); }, cropsheet: () => { const { c, to } = S.dialog; openPieces(c, sheetScale(c) || (islands(c, 1).cells.length > islands(c, 2).cells.length ? 1 : 2), to ? to.split(':')[1] : '', to || ''); },
    addpiece: () => { const d = S.dialog; addPiece(d.c.width / 2, d.c.height / 2); },
    piecesgo: () => {
      const d = S.dialog, got = {}; let empty = 0;
      commit(() => {
        const use = d.cells.filter(p => p.type && p.key).map(p => ({ p, c: PF.crop(d.c, p.x, p.y, p.w * d.scale, p.h * d.scale) })).filter(x => !PF.blank(x.c) || void empty++);
        for (const { p, c } of use) {
          const a = PF.art(c, d.scale), soul = p.type === '+soul' && p.key.split(':'), type = soul ? soul[0] : p.type === '+sticker' ? 'Stake' : p.type;
          put(ensure(type), soul ? soul[1] : p.key, soul ? 'soul' : p.type === '+sticker' ? 'sticker' : 'art', a); got[type] = (got[type] || 0) + 1;
        }
      });
      const types = Object.keys(got); if (types.length && !got[S.type]) { S.type = types[0]; S.set = ''; }
      closeDialog(); const n = Object.values(got).reduce((a, b) => a + b, 0); toast((types.length > 1 ? N(n, 'Added {n} picture to {types}.', 'Added {n} pictures to {types}.', { types: types.map(PM.nameOf).join(I18N.comma) }) : N(n, 'Added {n} picture.', 'Added {n} pictures.')) + (empty ? ' ' + N(empty, '{n} empty frame skipped.', '{n} empty frames skipped.') : ''));
    },
    cropset: how => { cropTo(S.dialog, how); drawCrop(); }, cropsmooth: () => { S.dialog.smooth = !S.dialog.smooth; render(); },
    cropgo: () => { const d = S.dialog, c = PF.place(d.c, d.w, d.h, d); if (PF.blank(c)) return toast(T('The image is outside the frame. Drag it back in first.'), true); d.done(c, d.key); closeDialog(); },
    starton: id => commit(() => { const s = byId(id); s.on = !s.on; }), choose: id => commit(() => { const s = byId(id); P.sets.forEach(x => { if (x.group === s.group) x.on = x === s; }); }),
    mix: id => commit(() => { const s = byId(id); if (s.group) { s.group = ''; s.on = true; } else { const others = setsOf(s.type).filter(x => x !== s); s.group = s.type; s.on = false; if (!others.some(x => x.group)) others[0].group = s.type; } }),
    icon: id => { const s = id === 'pack' ? byId(PM.malverkIcon(PM.orderedSets(P).map(s => ({ id: s.id, display: PM.isIconVariant(P, s) })), S.on || new Set(PM.usable(P).filter(s => PM.startsOn(P, s)).map(s => s.id)), P.dynamicIcon)) : byId(id); openDialog({ kind: 'icon', set: s.id, pack: id === 'pack' }); },
    icontype: t => commit(() => { const s = PM.usable(P).find(x => x.type === t && PM.startsOn(P, x)) || PM.usable(P).find(x => x.type === t); P.iconSet = s.id; S.dialog.set = s.id; }),
    iconkey: k => commit(() => { dset().iconKey = k; }), iconartx: () => commit(() => { dset().iconArt = null; }),
    iconart: () => pick('image/*', false, async f => { try { const s = dset(), id = s.id, c = await PF.fromFile(f[0]), t = PM.TYPE[s.type], r = single(c, t, s.type, 'icon'), use = art => commit(() => { byId(id).iconArt = art; }); r ? use(r.art) : openCrop({ name: f[0].name, c }, t, T('The icon'), o => use(PF.art(o, 2))); } catch (e) { toast(e.message, true); } }),
    copy: id => commit(() => { variant(byId(id), true); }), dynamic: () => commit(() => { P.dynamicIcon = !P.dynamicIcon; }),
    try: id => { S.on.has(id) ? S.on.delete(id) : S.on.add(id); refresh(); },
    code: k => { S.code = k; render(); }, copycode: async () => { try { await navigator.clipboard.writeText(code()); toast(T('Copied.')); } catch { toast(T('Your browser blocked copying. Select the code and copy it by hand.'), true); } },
    download: async () => { const b = $('[data-act=download]'); b.disabled = true; b.textContent = T('Packing...'); try { PF.save(PF.zip(await PF.packFiles(bundle(), true)), PM.idOf(bundle()) + '.zip'); toast(T('Your mod is in your downloads.')); } catch (e) { console.error(e); toast(T('Something went wrong while packing: {error}', { error: e.message }), true); } render(); },
    template: arg => { const n = parseInt(arg), t = PM.TYPE[S.type], hc = t.file2 && cur() && cur().hc, g = PF.sheetOf(t.id, hc).img, w = g.naturalWidth, h = g.naturalHeight; saveCanvas(PF.crop(g, 0, 0, w, h, w / 2 * n, h / 2 * n), (hc ? t.file2 : t.file).replace('.png', ` ${n}x.png`)); },
    ownsheet: async arg => { const n = parseInt(arg), s = cur(); saveCanvas(await PF.fullSheet(s, n), `${PM.slug(s.name) || 'sheet'} ${n}x.png`); }
  };
  const dialogSet = () => { let s = dset(); if (!s) { s = ensure(S.dialog.type); S.dialog.set = s.id; } return s; };
  const tidyDialog = () => { const s = S.dialog && S.dialog.kind === 'card' && dset(); if (s) tidy(s, S.dialog.key); };

  // Variants that still have the name the site gave them start with the game's own word for it.
  const addLang = async l => {
    let game = null, ok = true; try { game = await I18N.game(l); } catch { ok = false; }
    commit(() => { P.langs = [...PM.packLangs(P), l]; if (ok) for (const s of P.sets) if (!((s.tr || {})[l] || {}).name) PM.translate(s, l, 'name', PM.ownName(s, game)); S.lang = l; S.edit = ''; S.left = false; });
  };

  // ---- Events ----------------------------------------------------------
  document.addEventListener('click', e => {
    const b = e.target.closest('[data-act]'), inside = e.target.closest('.rf'), was = S.edit; if (b && !b.disabled) A[b.dataset.act](b.dataset.arg);
    if (was && was === S.edit && !inside) closeEdit();
  });
  // Formatting buttons leave the selection alone.
  document.addEventListener('mousedown', e => { byKey = false; if (e.target.closest('[data-act=fmt]')) e.preventDefault(); });
  let byKey = false; document.addEventListener('keydown', () => { byKey = true; }, true);
  let typing = null;
  document.addEventListener('focusin', e => { typing = null; if (byKey && S.edit && !e.target.closest('.rf')) closeEdit(); });
  document.addEventListener('input', e => {
    const t = e.target, d = t.dataset;
    if ('find' in d) { S.find = t.value; return refresh(); }
    if ('findpack' in d) return document.querySelectorAll('[data-packrow]').forEach(e => { e.hidden = !e.dataset.packrow.includes(t.value.trim().toLowerCase()); });
    if ('zoom' in d) return cropZoom(S.dialog, S.dialog.base * 2 ** (t.value / 25));
    if (!(d.bind || d.hex || d.card || d.cardhex || d.setname || d.setlook || d.suit || d.tr)) return;
    if (typing !== t) { mark(); typing = t; }
    if (t.tagName === 'TEXTAREA') t.previousElementSibling.innerHTML = PT.hiText(t.value) + '\n';
    if (d.tr) {
      const x = texts()[d.tr], rich = t.tagName === 'TEXTAREA', v = rich && t.value.trim() === x.main.trim() ? '' : t.value;
      for (const o of x.of) PM.translate(o, S.lang, x.k, v);
      if (rich) t.closest('.rf').querySelector('.rf-warn').innerHTML = warnText(t.id, t.value);
    } else if (d.bind) {
      const [o, k] = d.bind.startsWith('mod:') ? [M, d.bind.slice(4)] : [P, d.bind]; o[k] = t.value;
      // The Mods menu description follows the pack's until it says something else.
      if (k === 'desc' && t.value.trim() === PM.modText({ ...bundle(), mod: { ...M, desc: '' } }).trim()) M.desc = '';
    } else if (d.hex) M[d.hex] = t.value.slice(1).toUpperCase();
    else if (d.setname) { P.sets.forEach(s => { if (s.id === d.setname || s.of === d.setname) s.name = t.value; }); document.querySelectorAll(`[data-setlabel="${d.setname}"]`).forEach(e => { e.textContent = t.value; }); }
    else if (d.setlook) byId(d.setlook).look = t.value;
    else if (d.suit) { const s = cur(); s.colours = { ...s.colours, [d.suit]: t.value.slice(1).toUpperCase() }; }
    else {
      // Going back to the original value counts as no change.
      const c = cardOf(dialogSet(), S.dialog.key), o = PM.original(S.dialog.type, S.dialog.key) || {}, k = d.card || d.cardhex, v = d.card ? t.value : t.value.slice(1).toUpperCase();
      if (!v.trim() || (k !== 'name' && v.trim() === String(o[k] || '').trim())) delete c[k]; else c[k] = v;
      if (k === 'text') t.closest('.rf').querySelector('.rf-warn').innerHTML = warnText('d-text', v);
    }
    save(); refresh();
  });
  document.addEventListener('change', e => {
    const t = e.target, d = t.dataset;
    if (t.id === 'addlang') return t.value && addLang(t.value);
    if (d.setlook || d.suit || d.cardhex === 'colour') return render();
    if ('ptype' in d) { const x = S.dialog, p = x.cells[d.ptype], z = pieceSize(t.value); p.type = t.value; p.own = true; p.key = ''; if (t.value && (z.w !== p.w || z.h !== p.h)) { p.w = z.w; p.h = z.h; } x.at = +d.ptype; reflow(x); render(); }
    else if ('pkey' in d) { const x = S.dialog, p = x.cells[d.pkey]; p.key = t.value; p.own = true; x.at = +d.pkey; reflow(x); render(); }
    else if ('cropkey' in d) { S.dialog.key = t.value; render(); }
    else if (d.fmtcolour) A.fmt(`${d.fmtcolour}|C|${t.value.slice(1).toUpperCase()}`);
    else if (d.bind || d.hex) { const b = $('[data-act=download]'); if (b) { const stop = PM.check(bundle()).some(x => x.level === 'stop'); b.disabled = stop; b.classList.toggle('green', !stop); } }
  });
  document.addEventListener('toggle', e => { if (e.target.dataset && e.target.dataset.open) S.open[e.target.dataset.open] = e.target.open; }, true);
  $('#dlg').addEventListener('cancel', e => { e.preventDefault(); tidyDialog(); closeDialog(); });
  $('#dlg').addEventListener('click', e => { if (e.target === e.currentTarget) { tidyDialog(); closeDialog(); } });
  // Moving and resizing the picture in the crop screen.
  // Moving frames on a home-made sheet.
  let held = null; const cutAt = e => { const c = $('#cut'), r = c.getBoundingClientRect(); return [(e.clientX - r.left) * c.width / r.width, (e.clientY - r.top) * c.height / r.height]; };
  document.addEventListener('pointerdown', e => {
    const piece = e.target.closest('[data-piece]'); if (piece && S.dialog && S.dialog.at !== +piece.dataset.piece) { document.querySelectorAll('.piece.at').forEach(x => x.classList.remove('at')); piece.classList.add('at'); S.dialog.at = +piece.dataset.piece; drawCut(); }
    if (e.target.id !== 'cut') return; const d = S.dialog, [x, y] = cutAt(e), hit = p => p && x >= p.x && y >= p.y && x < p.x + p.w * d.scale && y < p.y + p.h * d.scale;
    let i = hit(d.cells[d.at]) ? d.at : d.cells.findIndex(hit); if (i < 0) return addPiece(x, y);
    d.at = i; const p = d.cells[i]; e.target.setPointerCapture(e.pointerId); held = { p, i, dx: x - p.x, dy: y - p.y, moved: false }; drawCut(); document.querySelectorAll('.piece').forEach((q, n) => q.classList.toggle('at', n === i)); showPiece();
  });
  const movePiece = (p, x, y) => { const d = S.dialog; p.x = Math.round(Math.max(0, Math.min(d.c.width - p.w * d.scale, x))); p.y = Math.round(Math.max(0, Math.min(d.c.height - p.h * d.scale, y))); drawCut(); const c = document.querySelector(`canvas[data-cell="${d.cells.indexOf(p)}"]`); if (c) drawPiece(c, p); };
  document.addEventListener('pointermove', e => { if (!held || !S.dialog || !$('#cut')) return; const [x, y] = cutAt(e); if (!held.moved && Math.hypot(x - held.dx - held.p.x, y - held.dy - held.p.y) < 4) return; held.moved = true; movePiece(held.p, x - held.dx, y - held.dy); });
  for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { held = null; });
  let drag = null; const ratio = () => { const e = $('#crop'); return e.width / e.getBoundingClientRect().width; };
  document.addEventListener('pointerdown', e => { if (e.target.id !== 'crop') return; const d = S.dialog; e.target.setPointerCapture(e.pointerId); drag = { px: e.clientX, py: e.clientY, x: d.x, y: d.y }; });
  document.addEventListener('pointermove', e => { if (!drag || !S.dialog) return; S.dialog.x = Math.round(drag.x + (e.clientX - drag.px) * ratio()); S.dialog.y = Math.round(drag.y + (e.clientY - drag.py) * ratio()); drawCrop(); });
  for (const n of ['pointerup', 'pointercancel']) document.addEventListener(n, () => { drag = null; });
  document.addEventListener('wheel', e => { if (e.target.id !== 'crop') return; e.preventDefault(); cropZoom(S.dialog, S.dialog.k * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); }, { passive: false });
  document.addEventListener('keydown', e => {
    const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (m && e.target.id === 'crop') { e.preventDefault(); S.dialog.x = Math.round(S.dialog.x) + m[0]; S.dialog.y = Math.round(S.dialog.y) + m[1]; return drawCrop(); }
    if (m && e.target.id === 'cut') { e.preventDefault(); const p = S.dialog.cells[S.dialog.at]; if (p) movePiece(p, p.x + m[0], p.y + m[1]); return; }
    if (!(e.ctrlKey || e.metaKey) || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase(); if (k === 'z') { e.preventDefault(); e.shiftKey ? A.redo() : A.undo(); } else if (k === 'y') { e.preventDefault(); A.redo(); }
  });
  let hot; const cool = () => { if (hot) hot.classList.remove('drop'); hot = null; };
  document.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); const z = e.target.closest && e.target.closest('[data-drop]'); if (z !== hot) { cool(); hot = z; if (z) z.classList.add('drop'); } });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) cool(); });
  document.addEventListener('drop', e => {
    if (!e.dataTransfer.files.length) return; e.preventDefault(); const z = e.target.closest && e.target.closest('[data-drop]'); cool();
    const files = [...e.dataTransfer.files]; if (files.some(f => /\.json$/i.test(f.name))) return take(files, '');
    if (S.dialog && S.dialog.kind !== 'card') return;
    if (S.dialog && S.dialog.kind === 'card' && !z) return toast(T('Drop it on one of the art boxes.'));
    if (!z && S.tab !== 'cards' && !files.some(f => /\.(zip|project)$/i.test(f.name))) { S.tab = 'cards'; render(); }
    take(files, z ? z.dataset.drop : '', z && z.dataset.field || 'art');
  });

  // ---- Language ---------------------------------------------------------
  let gameWords = null;
  const picker = $('#lang'); picker.innerHTML = I18N.LANGS.map(([c, n, t]) => `<option value="${c}" lang="${t}">${n}</option>`).join('');
  const speak = async (c, keep) => { gameWords = await I18N.load(c, keep); PM.speak(gameWords); picker.value = I18N.lang; picker.setAttribute('aria-label', T('Language')); document.documentElement.classList.remove('wait'); };
  picker.addEventListener('change', async () => {
    try { await speak(picker.value, true); const u = new URL(location.href); if (u.searchParams.has('lang')) { u.searchParams.delete('lang'); history.replaceState(null, '', u); } }
    catch (e) { console.error(e); picker.value = I18N.lang; return toast(T('That language could not be loaded. Try again in a moment.'), true); }
    render(); document.fonts.ready.then(snapSoon);
  });

  window.PackMaker = { get project() { return P; }, get data() { return D; }, get bundle() { return bundle(); }, take, state: S };
  fitPixels(); window.addEventListener('resize', () => { fitPixels(); snapSoon(); }); document.fonts.ready.then(snapSoon);
  (async () => {
    try { await speak(I18N.first); } catch (e) { console.error(e); await speak('en'); }
    try {
      const o = await PF.get('state');
      for (const id of o && o.cards || []) try { PM.addCards(PM.readCards(await PF.get('cards:' + id))); await PF.loadMod(id); } catch { /* that mod has to be added again */ }
      if (o && o.v === 2) { const packs = (await Promise.all(o.ids.map(id => PF.get('pack:' + id)))).filter(validProject); stored = packs.map(p => p.id); if (packs.length) D = { packs: packs.map(PM.normalise), mods: o.mods, pack: o.pack, mod: o.mod }; }
      else { const old = await PF.get('project'); if (old && old.v === 1 && validProject(old)) { const x = PM.fromV1(old); D = { packs: x.packs, mods: [x.mod], pack: '', mod: '' }; } }
      bind(); PM.normalise(P); if (P.sets[0]) S.type = P.sets[0].type;
    } catch { /* private window: start fresh */ }
    render(); requestAnimationFrame(tick);
    try { await PF.loadGame(); render(); } catch { /* the game folder was left out: no original art */ }
  })();
})();
