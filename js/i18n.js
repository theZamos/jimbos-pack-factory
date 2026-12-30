// The site's languages: the same ones as the game, in the same order as its menu, under the names it gives them.
// The English text in the code is also the key. lang/<code>.json holds the site's own words in another language, and
// lang/game/<code>.json the game's own card names and descriptions, made from the game's files.
(function (root) {
  const LANGS = [ // code, name, tag for the browser
    ['en', 'English', 'en'], ['de', 'Deutsch', 'de'], ['es_419', 'Español (México)', 'es-419'], ['es_ES', 'Español (España)', 'es-ES'], ['fr', 'Français', 'fr'], ['id', 'Bahasa Indonesia', 'id'], ['it', 'Italiano', 'it'],
    ['ja', '日本語', 'ja'], ['ko', '한국어', 'ko'], ['nl', 'Nederlands', 'nl'], ['pl', 'Polski', 'pl'], ['pt_BR', 'Português', 'pt-BR'], ['ru', 'Русский', 'ru'], ['zh_CN', '简体中文', 'zh-CN'], ['zh_TW', '繁體中文', 'zh-TW']
  ];
  let code = 'en', words = {}, plural = new Intl.PluralRules('en');
  const tag = () => LANGS.find(l => l[0] === code)[2];
  const fill = (s, o) => o ? s.replace(/\{(\w+)\}/g, (m, k) => o[k] === undefined ? m : o[k]) : s;
  // {name} in a text is filled in from o. Values go in as they are, so escape what people typed first.
  const T = (en, o) => fill(typeof words[en] === 'string' ? words[en] : en, o);
  // A text with a number in it. Other languages list their forms: one and more, or one, few and many.
  // A text for exactly 1, like one with a file's name in it, can be there on its own too.
  const N = (n, one, many, o) => {
    if (n === 1 && typeof words[one] === 'string') return T(one, { n, ...o });
    const l = words[many], f = plural.select(n), all = { n, ...o };
    return fill(Array.isArray(l) ? l[f === 'one' ? 0 : f === 'few' && l.length > 2 ? 1 : l.length - 1] : typeof l === 'string' ? l : n === 1 ? one : many, all);
  };
  const cjk = () => /^(ja|zh)/.test(code); // These write 。 and 、 between sentences and words.
  const K = s => s; // Marks a text that is translated later, where it's shown.
  const join = (type, word) => l => code === 'en' ? l.join(` ${word} `) : new Intl.ListFormat(tag(), { type }).format(l);
  const api = root.I18N = { LANGS, T, N, K, and: join('conjunction', 'and'), or: join('disjunction', 'or'), get stop() { return cjk() ? '。' : '. '; }, get comma() { return cjk() ? '、' : ', '; }, get lang() { return code; }, get tag() { return tag(); } };
  api.use = (c, w) => { code = c; words = w || {}; plural = new Intl.PluralRules(tag()); };
  if (typeof module !== 'undefined') { module.exports = api; return; }

  // ---- In the browser: which language, and getting its files ------------
  const known = c => LANGS.some(l => l[0] === c) && c;
  const match = t => {
    t = String(t || '').toLowerCase(); const [a, ...rest] = t.split(/[-_]/);
    if (a === 'zh') return rest.some(x => ['tw', 'hk', 'mo', 'hant'].includes(x)) ? 'zh_TW' : 'zh_CN';
    if (a === 'es') return !rest.length || rest.includes('es') ? 'es_ES' : 'es_419';
    return a === 'pt' ? 'pt_BR' : a === 'in' ? 'id' : known(a);
  };
  const NAME = 'jpf-lang', saved = () => { try { return known(localStorage.getItem(NAME)); } catch { return ''; } };
  // An address with ?lang=fr wins, then the one picked here before, then the browser's.
  const asked = match(new URLSearchParams(location.search).get('lang'));
  api.first = asked || saved() || (navigator.languages || [navigator.language]).map(match).find(Boolean) || 'en';
  const json = async f => { const r = await fetch(f, { cache: 'no-cache' }); if (!r.ok) throw new Error(f); return r.json(); };
  // Russian, Chinese, Japanese and Korean use the game's Noto fonts. Their list is only fetched when it's needed.
  const fonts = c => {
    if (!['ru', 'ja', 'ko', 'zh_CN', 'zh_TW'].includes(c) || document.getElementById('font-' + c)) return;
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.id = 'font-' + c; l.href = `fonts/noto-${c}.css`; document.head.append(l);
  };
  api.fonts = fonts;
  api.game = async c => c === 'en' ? null : json(`lang/game/${c}.json`);
  // -> the game's words for the language, or null for English.
  api.load = async (c, keep) => {
    const [w, game] = c === 'en' ? [{}, null] : await Promise.all([json(`lang/${c}.json`), api.game(c)]);
    fonts(c); api.use(c, w); if (keep) try { localStorage.setItem(NAME, c); } catch { /* it lasts until the page is closed */ }
    document.documentElement.lang = tag();
    document.querySelectorAll('[data-t]').forEach(e => { e.dataset.t = e.dataset.t || e.textContent; e.textContent = T(e.dataset.t); });
    document.title = T("Jimbo's Pack Factory: Make Balatro texture packs without code");
    return game;
  };
  // Until its words are here, the page's fixed text stays hidden, so it doesn't flash by in English.
  if (api.first !== 'en') { document.documentElement.classList.add('wait'); fonts(api.first); document.documentElement.lang = LANGS.find(l => l[0] === api.first)[2]; }
})(typeof window !== 'undefined' ? window : globalThis);
