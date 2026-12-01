// Passionfruit landing page: the New York City waitlist form, and the button that keeps it in reach.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ───────── Waitlist ───────── */
const KEY = 'tempo.waitlist';
const read = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
const save = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* private window */ } };

// Two back ends with one shape. With a public Supabase key (static hosting) the form calls the
// database functions directly; without one it talks to the local server in serve.mjs.
// Both resolve to { ok, error?, message?, position, already, stats }. Someone who signed up when
// the form still asked for a ZIP code also has a borough and a place in it.
const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const hosted = Boolean(SUPABASE_KEY) && !local; // on your own machine serve.mjs answers instead
async function rpc(fn, args = {}) {
  const headers = { 'content-type': 'application/json', apikey: SUPABASE_KEY };
  if (!SUPABASE_KEY.startsWith('sb_')) headers.authorization = `Bearer ${SUPABASE_KEY}`; // older JWT-style keys
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, { method: 'POST', headers, body: JSON.stringify(args) });
  if (!res.ok) throw new Error(`waitlist ${res.status}`);
  return res.json();
}
// Where this visitor came from, kept with the sign-up so an ad's clicks can be told apart from
// word of mouth. A `from` or `utm_source` in the link wins; Facebook and Instagram add `fbclid`
// to every link they send here; otherwise the site that linked here, or "direct". Worked out
// once per visit and remembered, because the address can lose its extras while someone reads.
const SOURCE_KEY = 'tempo.source';
function visitSource() {
  try { const kept = sessionStorage.getItem(SOURCE_KEY); if (kept) return kept; } catch { /* private window */ }
  const q = new URLSearchParams(location.search);
  let from = q.get('from') || q.get('utm_source') || (q.has('fbclid') ? 'meta' : '');
  if (!from) {
    try { const host = document.referrer && new URL(document.referrer).hostname; if (host && host !== location.hostname) from = host; } catch { /* odd referrer */ }
  }
  from = (from || 'direct').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'direct';
  try { sessionStorage.setItem(SOURCE_KEY, from); } catch { /* private window */ }
  return from;
}
const source = visitSource();

const api = {
  ready: hosted || local,
  stats: () => (hosted ? rpc('waitlist_stats') : fetch('api/waitlist/stats').then((r) => (r.ok ? r.json() : null))),
  async join({ email, website }) {
    if (hosted) return rpc('waitlist_join_email', { p_email: email, p_website: website, p_source: source });
    const res = await fetch('api/waitlist', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, website }),
    });
    return { ...(await res.json()), ok: res.ok };
  },
};

let joined = false;

// How many are on the list already, under the form. Shown only once there is a real number
// worth showing: nothing is made up, and a short list is not an argument.
function renderCount(stats) {
  const out = $('[data-count]');
  const total = stats?.total ?? 0;
  if (!out || total < 100) return;
  out.innerHTML = `<b>${total.toLocaleString('en-US')}</b> New Yorkers are on the list.`;
  out.hidden = false;
}

// Puts text on the clipboard: the modern way, then the old way for browsers and embedded pages
// that refuse the first. True when one of them worked.
async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* try the old way */ }
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { ok = false; }
  area.remove();
  return ok;
}

function showJoined(result, focusIn) {
  const { borough, already } = result;
  joined = true;
  for (const form of $$('[data-join]')) form.hidden = true;
  for (const link of $$('[data-to-join]')) link.hidden = true;
  const dock = $('#dock');
  if (dock) dock.hidden = true;
  for (const box of $$('[data-joined]')) {
    box.hidden = false;
    // No place in the queue is shown: being in is the news. One plain button passes it on.
    box.innerHTML = `
      <h3>${already ? 'You’re already in' : 'You’re in'}${borough ? `, <em>${borough}.</em>` : '.'}</h3>
      <p>You are on the launch party list. We’ll email you once, when Passionfruit opens in New York.</p>
      <button class="share" type="button" data-share><span data-share-words>Copy the link for a friend</span></button>
      <p class="share-said" data-share-said role="status" aria-live="polite">Dates need people. Bring someone along.</p>`;
    const say = $('[data-share-said]', box);
    $('[data-share]', box).addEventListener('click', async (e) => {
      const btn = e.currentTarget, words = $('[data-share-words]', btn);
      const url = location.origin + location.pathname;
      const invite = { title: 'Passionfruit', text: 'Come to the Passionfruit launch party with me.', url };
      // On a phone the system's own share sheet opens, so it can go straight into a message.
      if (navigator.share && matchMedia('(pointer:coarse)').matches) {
        try { await navigator.share(invite); } catch { /* closed without sending */ }
        return;
      }
      if (await copyText(url)) {
        btn.classList.add('done');
        words.textContent = 'Link copied';
        say.textContent = 'Paste it into a message to a friend.';
        clearTimeout(btn.back);
        btn.back = setTimeout(() => { btn.classList.remove('done'); words.textContent = 'Copy the link for a friend'; }, 2600);
      } else {
        // Copying is blocked here: show the link, already selected, to copy by hand.
        say.innerHTML = '<input class="share-link" readonly>';
        const field = $('input', say);
        field.value = url;
        field.focus(); field.select();
      }
    });
  }
  for (const li of $$('[data-boro]')) li.classList.toggle('mine', li.dataset.boro === borough);
  if (focusIn) $('[data-joined]', focusIn)?.focus({ preventScroll: true });
}

// A burst of paper confetti in the page's own colours, from the top of the screen, for about
// three seconds. Drawn on one canvas that removes itself; skipped for anyone who asks for less motion.
function confetti() {
  if (reduce) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'confetti';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const ctx = canvas.getContext('2d');
  const ratio = Math.min(devicePixelRatio || 1, 2);
  const w = innerWidth, h = innerHeight;
  canvas.width = w * ratio; canvas.height = h * ratio;
  ctx.scale(ratio, ratio);
  const colours = ['#F4A7B9', '#C9B6E8', '#A9C8F2', '#F8D98B', '#F6B89A', '#B7DDB0', '#E3B45A'];
  const pieces = Array.from({ length: Math.min(220, Math.round(w / 5)) }, () => ({
    x: Math.random() * w, y: -20 - Math.random() * h * 0.5,
    vx: (Math.random() - 0.5) * 2.2, vy: 2.2 + Math.random() * 3.2,
    size: 6 + Math.random() * 7, turn: Math.random() * 6.28, spin: (Math.random() - 0.5) * 0.3,
    sway: Math.random() * 6.28, colour: colours[Math.floor(Math.random() * colours.length)], round: Math.random() < 0.3,
  }));
  const began = performance.now();
  const LASTS = 3400;
  const frame = (now) => {
    const t = now - began;
    ctx.clearRect(0, 0, w, h);
    ctx.globalAlpha = t > LASTS - 700 ? Math.max(0, (LASTS - t) / 700) : 1;
    for (const p of pieces) {
      p.sway += 0.05; p.turn += p.spin;
      p.x += p.vx + Math.sin(p.sway) * 0.9; p.y += p.vy;
      ctx.save();
      ctx.translate(p.x, p.y); ctx.rotate(p.turn);
      ctx.fillStyle = p.colour;
      // A piece of paper turning in the air shows its edge as it spins.
      const flat = Math.abs(Math.cos(p.sway * 1.7));
      if (p.round) { ctx.beginPath(); ctx.ellipse(0, 0, p.size / 2, (p.size / 2) * flat + 0.6, 0, 0, 6.28); ctx.fill(); }
      else ctx.fillRect(-p.size / 2, (-p.size * 0.3) * flat, p.size, p.size * 0.6 * flat + 1);
      ctx.restore();
    }
    if (t < LASTS) requestAnimationFrame(frame); else canvas.remove();
  };
  requestAnimationFrame(frame);
}

function initWaitlist() {
  const saved = read();
  if (api.ready) api.stats().then(renderCount).catch(() => {});
  if (saved) showJoined({ ...saved, already: true });

  for (const form of $$('[data-join]')) {
    const email = form.elements.email;
    const hint = $('[data-hint]', form), btn = $('button[type=submit]', form);
    const idle = hint.textContent;
    const say = (text, kind = '') => { hint.textContent = text; hint.className = `hint ${kind}`; };
    email.addEventListener('input', () => { email.removeAttribute('aria-invalid'); say(idle); });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.value.trim())) {
        email.setAttribute('aria-invalid', 'true'); email.focus();
        return say('Enter an email address we can reach you at.', 'err');
      }
      btn.disabled = true; say('Adding you to the list…');
      try {
        if (!api.ready) return say('The list is not open yet. Check back soon.', 'err');
        const data = await api.join({ email: email.value.trim(), website: form.elements.website.value });
        if (!data.ok) {
          if (data.error === 'email') { email.setAttribute('aria-invalid', 'true'); email.focus(); }
          return say(data.message ?? 'That did not go through. Try again.', 'err');
        }
        const mine = { borough: data.borough, position: data.position, boroughPosition: data.boroughPosition };
        save(mine);
        showJoined({ ...data, ...mine }, form.parentElement);
        if (!data.already) confetti();
        renderCount(data.stats);
      } catch {
        say('We could not reach the list. Check your connection and try again.', 'err');
      } finally {
        btn.disabled = false;
      }
    });
  }
}

/* ───────── Always in reach ───────── */
// Every "Join the waitlist" button goes to the first form and puts the cursor in the email box.
function initJoinLinks() {
  const first = $('#h-email') ?? $('[data-join] input[type=email]');
  if (!first) return;
  for (const link of $$('[data-to-join]')) {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      (first.closest('.join-card, .close-card, .sheet') ?? first).scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
      // After the scroll has started, so the keyboard does not fight it on a phone.
      setTimeout(() => first.focus({ preventScroll: true }), reduce ? 0 : 450);
    });
  }
}

// On a phone, the button docks to the bottom whenever no form is on screen.
function initDock() {
  const dock = $('#dock');
  if (!dock) return;
  const seen = new Set();
  // Shown and put away with a class, so it can glide up and down instead of appearing at once.
  if (!joined) dock.hidden = false;
  const update = () => { dock.classList.toggle('show', !joined && seen.size === 0); };
  const watch = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) seen.add(entry.target); else seen.delete(entry.target);
    }
    update();
  }, { threshold: 0.35 });
  for (const form of $$('[data-join]')) watch.observe(form);
}

/* ───────── Motion ───────── */
// Sections rise into place the first time they are seen, and the skyline's lights come up.
// Nothing here is tied to the scroll position except the small drift in the hero on wide screens.
function initMotion() {
  document.documentElement.classList.add('js');
  const seen = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      entry.target.classList.add('in');
      seen.unobserve(entry.target);
    }
  }, { threshold: 0.18, rootMargin: '0px 0px -6% 0px' });
  for (const group of $$('.steps, .boros')) [...group.children].forEach((el, i) => el.style.setProperty('--i', i));
  for (const el of $$('.rise, [data-skyline]')) seen.observe(el);
  initClock();
}

// The date clock in step two counts a real 90 seconds while it is on screen, then starts over.
function initClock() {
  const clock = $('[data-clock]');
  if (!clock || reduce) return;
  let left = 90, timer = 0;
  const show = () => { clock.textContent = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`; };
  const tick = () => { left = left > 0 ? left - 1 : 90; show(); };
  new IntersectionObserver(([entry]) => {
    clearInterval(timer);
    if (entry.isIntersecting) timer = setInterval(tick, 1000);
  }, { threshold: 0.5 }).observe(clock);
}

const nav = $('#nav');
const art = $('.hero-art');
const wide = matchMedia('(min-width: 861px)');
let ticking = false;
const onScroll = () => {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const y = scrollY;
    nav.classList.toggle('stuck', y > 8);
    // The park painting and the phone drift apart a little as the hero leaves: wide screens only.
    if (art && !reduce && wide.matches && y < innerHeight * 1.2) art.style.setProperty('--drift', (y * 0.07).toFixed(1));
  });
};
addEventListener('scroll', onScroll, { passive: true });
onScroll();
initMotion();

initWaitlist();
initJoinLinks();
initDock();
