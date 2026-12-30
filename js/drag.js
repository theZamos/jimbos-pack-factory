// Picking things up. Anything with the class "drag" can be dragged, tilts as it moves and springs back when let go.
// The motion is the game's own (Moveable:move_xy, move_r and move_scale), in its units: a card is 2.05 wide.
(function () {
  const STEP = 1 / 60, CARD = 2.4 * 35 / 41, ACE = 1.32 * CARD, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const KEEP = { xy: Math.exp(-50 * STEP), scale: Math.exp(-60 * STEP), r: Math.exp(-190 * STEP) }, FASTEST = 70 * STEP, LIFT = .35;
  const flying = [], aces = document.getElementsByClassName('ace');
  let grab = null, last = 0, spare = 0;

  // The card on the title screen sways in place (CardArea:align_cards, type "title").
  const sway = t => calm.matches ? { r: 0, y: 0 } : { r: .02 * Math.sin(2 * t), y: .03 * Math.sin(.666 * t) };
  const middle = e => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };
  const unitsWide = e => e.matches('.ace') ? ACE : e.matches('.wee') ? CARD * .7 : +e.style.getPropertyValue('--w') === 34 ? 1.5 : CARD;

  // What's under the pointer: something still on its way back, or something at rest.
  const inside = (x, y, r) => x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  function find(e) {
    const f = [...flying].reverse().find(f => inside(e.clientX, e.clientY, f.card.getBoundingClientRect())); if (f) return { f };
    // Some browsers report the button instead of the picture in it.
    const at = e.target.closest && (e.target.closest('.drag') || e.target.closest('.slot, .iconbtn, .show')); if (!at) return null;
    const src = [at, ...at.querySelectorAll('.drag')].filter(x => x.matches('.drag') && inside(e.clientX, e.clientY, x.getBoundingClientRect())).pop(); return src ? { src } : null;
  }

  // A copy does the moving, on top of everything, so the page never scrolls, clips it or shifts around it.
  function lift(src) {
    const slot = src.closest('.slot'); if (slot) { slot.classList.add('moved'); slot.addEventListener('pointerleave', () => slot.classList.remove('moved'), { once: true }); }
    const st = getComputedStyle(src), w = parseFloat(st.width), h = parseFloat(st.height), [x, y] = middle(src), box = document.createElement('div'), card = document.createElement('div'), copy = src.cloneNode(true);
    box.className = 'ghost' + (src.matches('.grid .old') ? ' dim' : ''); box.setAttribute('aria-hidden', 'true'); card.className = src.matches('.ace') ? 'pic' : ''; copy.classList.remove('drag'); copy.classList.add('lifted');
    card.style.cssText = `position:absolute;display:block;width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h / 2}px`; card.append(copy); box.append(card);
    if (box.showPopover) { box.popover = 'manual'; document.body.append(box); box.showPopover(); } else (src.closest('dialog') || document.body).append(box);
    const now = src.getAnimations ? src.getAnimations({ subtree: true }) : [], then = now.length ? copy.getAnimations({ subtree: true }) : []; if (now.length === then.length) then.forEach((a, i) => { a.currentTime = now[i].currentTime; });
    src.classList.add('away');
    const f = { src, box, card, u: w / unitsWide(src), x, y, r: 0, s: 1, vx: 0, vy: 0, vr: 0, vs: 0, lift: 0, to: null, faded: src.matches('.grid .old') }; f.was = { ...f }; flying.push(f); return f;
  }
  const land = f => { flying.splice(flying.indexOf(f), 1); f.src.classList.remove('away'); f.box.remove(); };

  function step(f, t) {
    f.was = { x: f.x, y: f.y, r: f.r, s: f.s, lift: f.lift };
    const [hx, hy] = f.to || middle(f.src), rest = !f.to && f.src.matches('.ace') ? sway(t).r : 0, k = 35 * STEP, u = f.u;
    f.vx = KEEP.xy * f.vx + (1 - KEEP.xy) * (hx - f.x) / u * k; f.vy = KEEP.xy * f.vy + (1 - KEEP.xy) * (hy - f.y) / u * k;
    const v = Math.hypot(f.vx, f.vy); if (v > FASTEST) { f.vx *= FASTEST / v; f.vy *= FASTEST / v; }
    f.x += f.vx * u; f.y += f.vy * u;
    f.vr = KEEP.r * f.vr + (1 - KEEP.r) * (rest + .015 * f.vx / STEP - f.r); f.r += f.vr;
    // The game makes a card 5% bigger under the pointer and another 10% while it's held.
    f.vs = KEEP.scale * f.vs + (1 - KEEP.scale) * ((f.to ? 1.15 : 1) - f.s); f.s += f.vs;
    f.lift += ((f.to ? LIFT : 0) - f.lift) * .3;
    return !f.to && Math.hypot(hx - f.x, hy - f.y) < .4 && Math.hypot(f.vx, f.vy) * u < .2 && Math.abs(f.r - rest) < .003 && Math.abs(f.s - 1) < .003;
  }
  function draw(f, a) {
    const m = k => f.was[k] + (f[k] - f.was[k]) * a, x = m('x'), y = m('y'), l = m('lift'), side = (x / innerWidth * 2 - 1) * 1.5;
    f.box.style.transform = `translate(${x}px,${y}px)`; f.card.style.transform = `rotate(${m('r')}rad) scale(${m('s')})`;
    if (f.faded) f.box.classList.toggle('dim', !f.to);
    f.box.style.filter = l > .01 ? `drop-shadow(${(-side * l * f.u).toFixed(1)}px ${(1.5 * l * f.u).toFixed(1)}px 0 rgba(0,0,0,.3))` : '';
  }
  function frame(ms) {
    const t = ms / 1000, s = sway(t); for (const e of aces) if (!e.matches('.lifted')) { e.style.transform = `translateY(${(s.y / 2.8622 * 100).toFixed(3)}%) rotate(${s.r.toFixed(5)}rad)`; }
    spare = Math.min(.1, spare + t - last); last = t;
    if (!flying.length) spare = 0;
    else {
      const done = new Set(); while (spare >= STEP) { spare -= STEP; for (const f of flying) if (step(f, t)) done.add(f); }
      for (const f of [...flying]) !f.src.isConnected || done.has(f) && !f.to ? land(f) : draw(f, spare / STEP);
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);

  // ---- The pointer -----------------------------------------------------
  function start() {
    const g = grab; g.f = g.f || lift(g.src); g.on = true; clearTimeout(g.wait);
    const [x, y] = [g.f.x, g.f.y]; g.dx = x - g.x0; g.dy = y - g.y0; g.f.to = [g.x + g.dx, g.y + g.dy];
    document.documentElement.classList.add('dragging'); try { g.el.setPointerCapture(g.id); } catch { /* the finger has already gone */ }
  }
  function end(e) {
    const g = grab; if (!g || e.pointerId !== g.id) return; grab = null; clearTimeout(g.wait); if (!g.on) return;
    g.f.to = null; document.documentElement.classList.remove('dragging');
    // Letting go after a real move isn't a click.
    if (g.far || g.again) { const stop = ev => { ev.stopPropagation(); ev.preventDefault(); }; addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => removeEventListener('click', stop, true), 0); }
  }
  document.addEventListener('pointerdown', e => {
    if (grab || e.button || !e.isPrimary) return; const hit = find(e); if (!hit) return;
    const touch = e.pointerType !== 'mouse'; grab = { ...hit, again: !!hit.f, el: e.target, id: e.pointerId, touch, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY };
    // On a touch screen a swipe scrolls the page, and holding still for a moment picks the card up.
    if (touch) grab.wait = setTimeout(() => { if (grab && !grab.on) start(); }, 200); else if (hit.f) start();
  });
  document.addEventListener('pointermove', e => {
    const g = grab; if (!g || e.pointerId !== g.id) return; g.x = e.clientX; g.y = e.clientY; const d = Math.hypot(g.x - g.x0, g.y - g.y0);
    if (d > (g.touch ? 10 : 4)) { if (!g.on && g.touch) { clearTimeout(g.wait); grab = null; return; } g.far = true; if (!g.on) start(); }
    if (g.on) g.f.to = [g.x + g.dx, g.y + g.dy];
  });
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) document.addEventListener(n, end);
  addEventListener('blur', () => { if (grab) end({ pointerId: grab.id }); });
  document.addEventListener('touchmove', e => { if (grab && grab.on && e.cancelable) e.preventDefault(); }, { passive: false });
  document.addEventListener('contextmenu', e => { if (grab && grab.touch) e.preventDefault(); });
  document.addEventListener('dragstart', e => { if (grab) e.preventDefault(); });
  document.addEventListener('selectstart', e => { if (grab) e.preventDefault(); });
})();
