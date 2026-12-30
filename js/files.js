// Zip reading/writing, image handling, sheet drawing, and saving in the browser.
(function () {
  const F = window.PF = {}, { T } = window.I18N;
  const enc = new TextEncoder(), dec = new TextDecoder();

  // ---- Zip -------------------------------------------------------------
  const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
  const crc = b => { let c = ~0; for (let i = 0; i < b.length; i++) c = crcT[(c ^ b[i]) & 255] ^ (c >>> 8); return ~c >>> 0; };

  // files: [{name, data: string | Uint8Array}] -> Blob. PNGs are already compressed, so entries are stored.
  F.zip = files => {
    const parts = [], dir = []; let off = 0;
    const d = new Date(), time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
    for (const f of files) {
      const name = enc.encode(f.name), data = typeof f.data === 'string' ? enc.encode(f.data) : f.data, sum = crc(data);
      const head = (sig, central) => {
        const v = new DataView(new ArrayBuffer(central ? 46 : 30)); let o = 0;
        const u2 = x => { v.setUint16(o, x, true); o += 2; }, u4 = x => { v.setUint32(o, x, true); o += 4; };
        u4(sig); if (central) u2(20); u2(20); u2(0x800); u2(0); u2(time); u2(date); u4(sum); u4(data.length); u4(data.length); u2(name.length); u2(0);
        if (central) { u2(0); u2(0); u2(0); u4(0); u4(off); }
        return new Uint8Array(v.buffer);
      };
      dir.push(head(0x02014b50, true), name);
      const h = head(0x04034b50, false);
      parts.push(h, name, data); off += h.length + name.length + data.length;
    }
    const size = dir.reduce((n, x) => n + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    return new Blob([...parts, ...dir, new Uint8Array(e.buffer)], { type: 'application/zip' });
  };

  F.unzip = async file => {
    const tail = Math.min(file.size, 70000), t = new DataView(await file.slice(file.size - tail).arrayBuffer());
    let e = t.byteLength - 22;
    while (e >= 0 && t.getUint32(e, true) !== 0x06054b50) e--;
    if (e < 0) throw new Error(T('That zip could not be read.'));
    const n = t.getUint16(e + 10, true), size = t.getUint32(e + 12, true), cd = t.getUint32(e + 16, true);
    const start = file.size - tail + e - size, base = start - cd;
    const buf = await file.slice(start, start + size).arrayBuffer(), v = new DataView(buf), out = {};
    for (let i = 0, o = 0; i < n && v.getUint32(o, true) === 0x02014b50; i++) {
      const m = v.getUint16(o + 10, true), cs = v.getUint32(o + 20, true), nl = v.getUint16(o + 28, true), xl = v.getUint16(o + 30, true), cl = v.getUint16(o + 32, true), at = v.getUint32(o + 42, true) + base;
      const name = dec.decode(new Uint8Array(buf, o + 46, nl));
      out[name] = async () => {
        const h = new DataView(await file.slice(at, at + 30).arrayBuffer()), s = at + 30 + h.getUint16(26, true) + h.getUint16(28, true), raw = file.slice(s, s + cs);
        if (m === 0) return new Uint8Array(await raw.arrayBuffer());
        return new Uint8Array(await new Response(raw.stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer());
      };
      o += 46 + nl + xl + cl;
    }
    return out;
  };
  F.text = b => dec.decode(b);
  F.save = (blob, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000); };

  // ---- Images ----------------------------------------------------------
  // Stored art: {a: 1x data URL, b: 2x data URL, f: frames}. Either size may be missing.
  const cache = new Map();
  F.load = src => {
    if (!cache.has(src)) cache.set(src, new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => { cache.delete(src); no(new Error(T('That image could not be read.'))); }; i.src = src; }));
    if (cache.size > 900) cache.delete(cache.keys().next().value);
    return cache.get(src);
  };
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingEnabled = false; return [c, g]; };
  F.canvas = canvas;
  F.fromFile = async file => { const u = URL.createObjectURL(file); try { const i = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(T('"{file}" could not be read as an image.', { file: file.name }))); i.src = u; }); const [c, g] = canvas(i.naturalWidth, i.naturalHeight); g.drawImage(i, 0, 0); return c; } finally { URL.revokeObjectURL(u); } };
  F.src = img => img ? (img.b || img.a) : '';

  F.crop = (src, x, y, w, h, tw = w, th = h) => { const [c, g] = canvas(tw, th); g.drawImage(src, x, y, w, h, 0, 0, tw, th); return c; };
  F.blank = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 3; i < d.length; i += 4) if (d[i] > 8) return false; return true; };
  F.same = (a, b) => {
    if (a.width !== b.width || a.height !== b.height) return false;
    const x = a.getContext('2d').getImageData(0, 0, a.width, a.height).data, y = b.getContext('2d').getImageData(0, 0, b.width, b.height).data;
    for (let i = 0; i < x.length; i += 4) { if (Math.abs(x[i + 3] - y[i + 3]) > 6) return false; if (x[i + 3] > 8 && (Math.abs(x[i] - y[i]) > 6 || Math.abs(x[i + 1] - y[i + 1]) > 6 || Math.abs(x[i + 2] - y[i + 2]) > 6)) return false; }
    return true;
  };
  // Turn one cropped cell into stored art. scale is 1 or 2.
  F.art = (c, scale, frames) => { const o = scale === 2 ? { b: c.toDataURL() } : { a: c.toDataURL() }; if (frames > 1) o.f = frames; return o; };

  // A picture placed by hand on a w x h card (in 1x pixels). x, y and k are in 2x pixels.
  F.place = (c, w, h, { x, y, k, smooth }) => { const [o, g] = canvas(w * 2, h * 2); g.imageSmoothingEnabled = !!smooth; g.imageSmoothingQuality = 'high'; g.drawImage(c, x, y, c.width * k, c.height * k); return o; };

  const png = c => new Promise(ok => c.toBlob(async b => ok(new Uint8Array(await b.arrayBuffer())), 'image/png'));
  // Draw layout cells to a sheet at one scale. A missing size is made from the other with hard pixels.
  F.sheet = async (cells, cols, rows, w, h, scale) => {
    const [c, g] = canvas(cols * w * scale, rows * h * scale);
    for (const cell of cells) {
      const own = scale === 2 ? cell.img.b : cell.img.a, i = await F.load(own || cell.img.a || cell.img.b), n = cell.img.f || 1, fw = i.naturalWidth / n;
      g.clearRect(cell.x * w * scale, cell.y * h * scale, w * scale, h * scale); // Joker and Wee Joker share a spot
      g.drawImage(i, fw * (cell.frame || 0), 0, fw, i.naturalHeight, cell.x * w * scale, cell.y * h * scale, w * scale, h * scale);
    }
    return c;
  };

  // One picture at the size asked for, made from the other size when it has to be.
  F.sized = async (img, w, h, scale) => { const i = await F.load((scale === 2 ? img.b : img.a) || img.a || img.b), W = w * (img.f || 1) * scale; return F.crop(i, 0, 0, i.naturalWidth, i.naturalHeight, W, h * scale); };
  // A set drawn in the game's own layout, with the original art wherever nothing was changed.
  F.fullSheet = async (set, scale) => {
    const t = PM.TYPE[set.type], o = F.sheetOf(set.type, set.hc), g = o && o.img, w = t.w * scale, h = t.h * scale, [c, x] = canvas(w * t.cols, h * t.rows), done = {};
    if (g) x.drawImage(g, 0, 0, g.naturalWidth, g.naturalHeight, 0, 0, c.width, c.height);
    for (const k of PM.artKeys(set)) {
      const i = PM.cardInfo(set.type, k), a = set.cards[k], at = i.x + ',' + i.y; if (done[at]) continue; done[at] = 1; // Wee Joker shares Joker's spot
      const put = async (img, px, py) => {
        const n = set.type === 'Blind' ? t.cols : 1; x.clearRect(px * w, py * h, w * n, h); if (!img) return;
        const p = await F.sized(img, t.w, t.h, scale), f = img.f || 1; for (let j = 0; j < n; j++) x.drawImage(p, j % f * w, 0, w, h, (px + j) * w, py * h, w, h);
      };
      await put(a.art, i.x, i.y); if (i.soul && !i.soul.from && k !== 'c_soul') await put(a.soul, i.soul.x, i.soul.y);
    }
    return c;
  };

  F.packFiles = async (b, project) => {
    const dir = PM.idOf(b) + '/', out = [
      { name: dir + PM.idOf(b) + '.json', data: PM.buildJson(b) }, { name: dir + 'main.lua', data: PM.buildLua(b) }];
    if (b.items.some(x => PM.usable(x.pack).length)) out.push({ name: dir + 'textures.lua', data: PM.RUNTIME });
    for (const [l, loc] of Object.entries(PM.buildLocs(b))) out.push({ name: `${dir}localization/${l}.lua`, data: loc });
    for (const scale of [1, 2]) {
      const put = async (name, cells, cols, rows, w, h) => out.push({ name: `${dir}assets/${scale}x/${name}.png`, data: await png(await F.sheet(cells, cols, rows, w, h, scale)) });
      for (const { pack: p, key } of b.items) {
        const names = PM.setKeys(p, key, PM.prefixOf(b));
        for (const s of PM.skinsOf(p).flat()) { const L = PM.layoutOf(s); await put(names[s.id], L.cells, L.cols, L.rows, L.w, L.h); }
        for (const s of PM.orderedSets(p)) {
          const L = PM.layoutOf(s, PM.isIconVariant(p, s)), k = names[s.id];
          await put(k, L.cells, L.cols, L.rows, L.w, L.h);
          if (L.stickers.length) await put(k + '_stickers', L.stickers, L.cols, L.rows, 71, 95);
          // The Soul's gem lives at column 0, row 1 of the sheet Malverk reads it from.
          if (L.soulFile) await put(k + '_soul', [{ x: 0, y: 1, img: L.soulFile }], 1, 2, 71, 95);
        }
      }
      if (b.mod.modicon) await put('modicon', [{ x: 0, y: 0, img: b.mod.modicon }], 1, 1, 34, 34);
    }
    if (project) out.push({ name: dir + 'pack-maker.project', data: F.project(b.items.map(x => x.pack), b.mod) });
    return out;
  };
  // Packs with cards from other mods also carry what those cards are called, but none of their original art.
  F.project = (packs, mod) => { const cards = PM.cardFiles(packs); return JSON.stringify({ v: 2, mod: mod || null, packs, ...(cards.length && { cards }) }); };

  // ---- Saved in this browser -------------------------------------------
  let dbp;
  const db = () => dbp = dbp || new Promise((ok, no) => { const r = indexedDB.open('malverk-pack-maker', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const tx = async (mode, f) => { const d = await db(); return new Promise((ok, no) => { const r = f(d.transaction('kv', mode).objectStore('kv')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
  F.saveAll = async (put, del) => { const d = await db(); return new Promise((ok, no) => { const t = d.transaction('kv', 'readwrite'), s = t.objectStore('kv'); for (const [k, v] of put) s.put(v, k); for (const k of del) s.delete(k); t.oncomplete = ok; t.onerror = t.onabort = () => no(t.error); }); };
  F.get = k => tx('readonly', s => s.get(k));

  // ---- Original art ----------------------------------------------------
  // Balatro's own 2x sheets, from the game folder. Without them the site still works, minus the originals.
  F.game = null;     // {file: {url, img}}
  F.loadGame = async () => {
    const got = {};
    await Promise.all([...new Set(PM.TYPES.filter(t => !t.mod).flatMap(t => t.file2 ? [t.file, t.file2] : [t.file]))].map(async f => { const url = 'game/' + f; got[f] = { url, img: await F.load(url) }; }));
    F.game = got;
  };
  // The sheets of other mods, which come from the artist's own game and stay in this browser.
  F.mods = {};
  F.loadMod = async id => {
    for (const k of Object.keys(F.mods)) if (F.mods[k].mod === id) { URL.revokeObjectURL(F.mods[k].url); delete F.mods[k]; }
    const o = PM.MODS[id]; if (!o) return;
    for (const [k, v] of Object.entries(o.colours)) if (!(k in PT.COL)) PT.COL[k] = '#' + v; // Text colours the mod added.
    const types = PM.TYPES.filter(t => t.mod === id);
    await Promise.all(o.types.map(async (t, i) => {
      if (!t.sheet) return; const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(t.sheet), c => c.charCodeAt(0))], { type: 'image/png' }));
      try { const img = await F.load(url); if (img.naturalWidth === types[i].cols * t.w * 2 && img.naturalHeight === types[i].rows * t.h * 2) F.mods[types[i].file] = { url, img, mod: id }; } catch { /* a broken picture: show the cards without it */ }
    }));
  };
  // The game's sheet for a type. Playing cards have a second one in high contrast colours.
  F.sheetOf = (type, hc) => { const t = PM.TYPE[type]; return t.mod ? F.mods[t.file] || null : F.game ? F.game[hc && t.file2 || t.file] : null; };
  F.original = (type, x, y, hc) => { const t = PM.TYPE[type], s = F.sheetOf(type, hc); return s && x !== null ? F.crop(s.img, x * t.w * 2, y * t.h * 2, t.w * 2, t.h * 2) : null; };
})();
