// Balatro's text codes: reading, drawing and editing them.
// Follows loc_parse_string and SMODS.localize_box, including the odd parts (boxes drop their spaces).
(function (root) {
  const COL = {
    attention: '#ff9a00', red: '#fe5f55', mult: '#fe5f55', blue: '#009dff', chips: '#009dff', green: '#4bc292', money: '#f3b958', gold: '#eac058', purple: '#8867a5', white: '#ffffff',
    inactive: '#88888899', spades: '#374649', hearts: '#fe5f55', clubs: '#424e54', diamonds: '#fe5f55', tarot: '#a782d1', planet: '#13afce', spectral: '#4584fa', legendary: '#b26cbb', enhanced: '#8389dd',
    common: '#009dff', uncommon: '#4bc292', rare: '#fe5f55', blind: '#374244', edition: 'var(--edition)', dark_edition: 'var(--dark-edition)'
  };
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // A colour is a name, a 6 or 8 digit hex code, or the number of one of the card's own colours.
  const colour = (c, cols) => !c ? '' : /^([0-9a-f]{6}|[0-9a-f]{8})$/i.test(c) ? '#' + c : cols && cols[c - 1] ? '#' + cols[c - 1] : COL[String(c).toLowerCase()] || '';
  const control = s => { const o = {}; for (const x of s.split(',')) { const i = x.indexOf(':'); if (i > 0) o[x.slice(0, i)] = x.slice(i + 1); } return o; };
  const tag = o => Object.entries(o).map(([k, v]) => k + ':' + v).join(',');
  const TAG = /\{([^{}]*)\}/g;

  function parse(line) {                 // -> [{control, text}]
    const out = []; let at = 0, c = {}, m; TAG.lastIndex = 0;
    while ((m = TAG.exec(line))) { if (m.index > at) out.push({ control: c, text: line.slice(at, m.index) }); c = control(m[1]); at = m.index + m[0].length; }
    if (at < line.length) out.push({ control: c, text: line.slice(at) });
    return out;
  }
  const fill = (s, vars) => s.replace(/#(\d+)#/g, (_, n) => vars && vars[n - 1] !== undefined ? vars[n - 1] : 'ERROR');

  // Letter motion from DynaText: a sine wave (float) or a short hop (bump), each letter a little behind the last.
  const W = 2.666, letters = (s, kind, scale) => Array.from(s).map((ch, i) => {
    const phase = (200 * (i + 1)) % (2 * Math.PI), amp = (kind === 'float' ? .025 : .035) / Math.sqrt(scale);
    return `<i class="${kind}" style="--a:${amp.toFixed(4)}em;animation-delay:${(-phase / W).toFixed(3)}s">${ch === ' ' ? '&nbsp;' : esc(ch)}</i>`;
  }).join('');
  const moving = (s, kind, scale) => `<span class="mv" aria-label="${esc(s)}" role="text">${letters(s, kind, scale)}</span>`;

  const outline = c => 'text-shadow:' + [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => x || y ? `${x * .11}em ${y * .11}em 0 ${c}` : '')).filter(Boolean).join();
  function line(src, o) {
    return parse(src).map(({ control: c, text }) => {
      const s = +c.s > 0 ? Math.min(4, +c.s) : 1, val = k => { const m = /^\[c=([^;\]]+)/.exec(c[k] || ''); return colour(m ? m[1] : c[k], o.cols); };
      const t = fill(c.X ? text.replace(/\s+/g, '') : text, o.vars), box = val('B') || val('X'), st = [];
      const fg = colour(c.V, o.cols) || colour(c.C, o.cols); if (fg) st.push('color:' + fg);
      if (s !== 1) st.push(`font-size:${s}em`); if (box) st.push('background:' + box);
      const deco = [['u', 'underline'], ['st', 'line-through'], ['ov', 'overline']].filter(([k]) => val(k));
      if (deco.length) st.push(`text-decoration:${deco.map(d => d[1]).join(' ')} ${val(deco[0][0])} .11em`);
      if (val('O')) st.push(outline(val('O')));
      const kind = c.E === '1' ? 'float' : c.E === '2' ? 'bump' : '';
      return `<span class="${box || c.E ? 'bx' : ''}" style="${st.join(';')}">${kind ? moving(t, kind, .32 * s) : esc(t)}</span>`;
    }).join('') || '&nbsp;';
  }
  const lines = s => String(s || '').replace(/\r/g, '').replace(/\s+$/, '').split('\n');
  const render = (text, o = {}) => lines(text).map(l => `<span class="rl">${line(l, o)}</span>`).join('');
  // Titles hop letter by letter and get smaller as they get longer.
  const title = (s, fixed) => { s = s || ' '; const n = new TextEncoder().encode(s).length, scale = fixed || .55 - .004 * n, gap = fixed ? 0 : 2.7 * Math.max(0, .32 * (17 - n)) / (200 * scale); return `<span class="ttl" style="font-size:calc(var(--U)*${scale.toFixed(3)});letter-spacing:${gap.toFixed(3)}em">${moving(s, 'bump', scale)}</span>`; };

  // ---- Editing: change the codes on part of the text ------------------
  function chars(text) {
    const out = []; let at = 0;
    text.split('\n').forEach((l, n, all) => {
      let c = {}, i = 0, m; TAG.lastIndex = 0;
      const plain = to => { for (; i < to; i++) out.push({ ch: l[i], c, at: at + i }); };
      while ((m = TAG.exec(l))) { plain(m.index); c = control(m[1]); i = m.index + m[0].length; }
      plain(l.length); at += l.length;
      if (n < all.length - 1) { out.push({ ch: '\n', at }); at++; }
    });
    return out;
  }
  function apply(text, from, to, change) {
    const all = chars(text), hit = all.filter(x => x.c && x.at >= from && x.at < to); if (!hit.length) return null;
    const next = change(hit.filter(x => x.ch.trim()).map(x => x.c)); for (const x of hit) x.c = next(x.c);
    let out = '', prev = '', a = -1, b = 0;
    for (const x of all) {
      if (x.ch === '\n') { out += '\n'; prev = ''; continue; }
      const t = tag(x.c); if (t !== prev) { out += `{${t}}`; prev = t; }
      if (hit.includes(x) && a < 0) a = out.length;
      out += x.ch; if (hit.includes(x)) b = out.length;
    }
    return { text: out, from: a, to: b };
  }
  const without = (o, ...k) => Object.fromEntries(Object.entries(o).filter(([x]) => !k.includes(x)));
  // Each edit replaces a code of the same kind and keeps the others. Choosing it again takes it off.
  const flip = (k, v, ...clash) => cs => cs.length && cs.every(c => c[k] === v) ? c => without(c, k) : c => ({ ...without(c, k, ...clash), [k]: v });
  const EDIT = {
    C: v => cs => cs.length && cs.every(c => c.X) ? c => ({ ...c, X: v }) : flip('C', v, 'V')(cs),
    E: v => flip('E', v), s: v => flip('s', v),
    u: () => cs => cs.every(c => c.u) ? c => without(c, 'u') : c => ({ ...without(c, 'st'), u: c.C || '4F6367' }),
    st: () => cs => cs.every(c => c.st) ? c => without(c, 'st') : c => ({ ...without(c, 'u'), st: c.C || '4F6367' }),
    O: () => cs => cs.every(c => c.O) ? c => without(c, 'O') : c => ({ ...c, O: '374244' }),
    X: () => cs => cs.every(c => c.X) ? c => ({ ...without(c, 'X', 'C'), C: c.X }) : c => ({ ...without(c, 'V'), X: c.C && c.C !== 'white' ? c.C : 'mult', C: 'white' }),
    none: () => () => () => ({})
  };
  const codes = s => [...new Set([...String(s || '').matchAll(/#(\d+)#/g)].map(m => +m[1]))].sort((a, b) => a - b);

  // ---- Colouring codes for reading ------------------------------------
  // Both of these only add colour: the characters stay exactly as they were, so they can sit behind a text box.
  const span = (c, s, st = '') => `<span class="${c}"${st ? ` style="${st}"` : ''}>${esc(s)}</span>`;
  const swatch = v => {                  // a colour name drawn in its own colour, on a light patch when it's too dark to read
    const c = colour(v); if (!c) return ''; if (c[0] !== '#') return 'color:' + c;
    const [r, g, b] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return `color:${c.slice(0, 7)}${r * .3 + g * .59 + b * .11 < 95 ? ';background:#dfe3ea' : ''}`;
  };
  const hiText = s => {
    let out = '', at = 0; const src = String(s || '');
    for (const m of src.matchAll(/\{([^{}\n]*)\}|#\d+#/g)) {
      out += esc(src.slice(at, m.index)); at = m.index + m[0].length;
      out += m[1] === undefined ? span('h-num', m[0]) : span('h-dim', '{') + m[1].split(',').map(x => { const i = x.indexOf(':'); return i < 0 ? span('h-dim', x) : span('h-key', x.slice(0, i)) + span('h-dim', ':') + span('h-val', x.slice(i + 1), /^[CVXBO]$|^(u|st|ov)$/.test(x.slice(0, i)) ? swatch(x.slice(i + 1)) : ''); }).join(span('h-dim', ',')) + span('h-dim', '}');
    }
    return out + esc(src.slice(at));
  };
  const LUA = /(--[^\n]*)|('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")(\s*:)?|\b(local|function|return|end|true|false|nil)\b|\b(\d+(?:\.\d+)?)\b|([A-Za-z_][\w.]*)(?=\()|([A-Za-z_]\w*)(?=\s*=)/g;
  const hiCode = src => {                // main.lua, the localization file and the JSON file
    let out = '', at = 0;
    for (const m of src.matchAll(LUA)) {
      out += esc(src.slice(at, m.index)); at = m.index + m[0].length;
      out += m[1] ? span('h-dim', m[1]) : m[2] ? (m[3] ? span('h-name', m[2]) + esc(m[3]) : `<span class="h-str">${hiText(m[2])}</span>`) : m[4] ? span('h-word', m[4]) : m[5] ? span('h-num', m[5]) : m[6] ? span('h-fn', m[6]) : span('h-name', m[7]);
    }
    return out + esc(src.slice(at));
  };

  const api = { hiText, hiCode, COL, parse, render, title, moving, esc, colour, apply, EDIT, codes, lines };
  root.PT = api; if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
