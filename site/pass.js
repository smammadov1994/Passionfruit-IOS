// The waitlist pass: sends the sign-up the same way the landing page does, then turns the form
// into the pass's owner. The name is only printed on the pass in this browser; the list keeps
// an email address and nothing else.
import { SUPABASE_URL, SUPABASE_KEY } from './config.js';

const $ = (sel, root = document) => root.querySelector(sel);
const KEY = 'tempo.waitlist';
const NAME_KEY = 'tempo.passName';
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* private window */ } };

const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const hosted = Boolean(SUPABASE_KEY) && !local; // on your own machine serve.mjs answers instead

// Where this visitor came from, kept with the sign-up (same rule as the landing page).
function visitSource() {
  try { const kept = sessionStorage.getItem('tempo.source'); if (kept) return kept; } catch { /* private window */ }
  const q = new URLSearchParams(location.search);
  let from = q.get('from') || q.get('utm_source') || (q.has('fbclid') ? 'meta' : '');
  if (!from) {
    try { const host = document.referrer && new URL(document.referrer).hostname; if (host && host !== location.hostname) from = host; } catch { /* odd referrer */ }
  }
  from = (from || 'direct').toLowerCase().replace(/[^a-z0-9._-]/g, '').slice(0, 40) || 'direct';
  try { sessionStorage.setItem('tempo.source', from); } catch { /* private window */ }
  return from;
}
const source = visitSource();

// Count the visit, once a day per browser: only the day and where the visitor came from are
// kept, nothing about the person. If it fails, nothing on the page depends on it.
(function countVisit() {
  if (!hosted) return;
  const today = new Date().toISOString().slice(0, 10);
  try { if (localStorage.getItem('tempo.visit') === today) return; localStorage.setItem('tempo.visit', today); } catch { /* private window: count it */ }
  const headers = { 'content-type': 'application/json', apikey: SUPABASE_KEY };
  if (!SUPABASE_KEY.startsWith('sb_')) headers.authorization = `Bearer ${SUPABASE_KEY}`;
  fetch(`${SUPABASE_URL}/rest/v1/rpc/site_visit`, { method: 'POST', headers, body: JSON.stringify({ p_source: source }), keepalive: true }).catch(() => {});
})();

async function join({ email, website }) {
  if (hosted) {
    const headers = { 'content-type': 'application/json', apikey: SUPABASE_KEY };
    if (!SUPABASE_KEY.startsWith('sb_')) headers.authorization = `Bearer ${SUPABASE_KEY}`;
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/waitlist_join_email`, {
      method: 'POST', headers, body: JSON.stringify({ p_email: email, p_website: website, p_source: source }),
    });
    if (!res.ok) throw new Error(`waitlist ${res.status}`);
    return res.json();
  }
  const res = await fetch('api/waitlist', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, website }),
  });
  return { ...(await res.json()), ok: res.ok };
}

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

const form = $('[data-form]');
const note = $('[data-note]');
const joined = $('[data-joined]');
const title = $('[data-title]');
const noteWords = note.innerHTML;

function showJoined(name, already, focus) {
  form.hidden = true;
  joined.hidden = false;
  title.textContent = name ? `You’re in, ${name}.` : 'You’re in.';
  $('[data-lede]').textContent = already ? 'Your name was already on the guest list.' : 'You’re on the guest list for the launch party.';
  $('[data-owner-line]').textContent = 'Guest';
  $('[data-owner-name]').textContent = name || 'You';
  if (focus) title.focus({ preventScroll: true });
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = $('button[type=submit]', form);
  const email = form.email.value.trim().toLowerCase();
  const name = ''; // the form asks for an email address only
  note.classList.remove('bad');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 254) {
    note.classList.add('bad');
    note.textContent = 'Enter an email address we can reach you at.';
    form.email.focus();
    return;
  }
  button.disabled = true;
  try {
    const result = await join({ email, website: form.website.value });
    if (!result?.ok) {
      note.classList.add('bad');
      note.textContent = result?.message || 'That did not go through. Try again.';
      return;
    }
    save(KEY, { borough: result.borough ?? null });
    save(NAME_KEY, name);
    showJoined(name, Boolean(result.already), true);
  } catch {
    note.classList.add('bad');
    note.textContent = 'That did not go through. Check your connection and try again.';
  } finally {
    button.disabled = false;
  }
});
form.addEventListener('input', () => {
  if (note.classList.contains('bad')) { note.classList.remove('bad'); note.innerHTML = noteWords; }
});

$('[data-share]').addEventListener('click', async (event) => {
  const button = event.currentTarget, words = $('[data-share-words]', button), said = $('[data-share-said]');
  const url = location.origin + location.pathname.replace(/waitlist(\.html)?$/, '');
  if (navigator.share && matchMedia('(pointer:coarse)').matches) {
    try { await navigator.share({ title: 'Passionfruit', text: 'Come to the Passionfruit launch party with me.', url }); } catch { /* closed without sending */ }
    return;
  }
  if (await copyText(url)) {
    words.textContent = 'Link copied';
    said.textContent = 'Paste it into a message to a friend.';
    clearTimeout(button.back);
    button.back = setTimeout(() => { words.textContent = 'Bring a friend'; }, 2600);
  } else {
    said.innerHTML = '<input class="share-link" readonly>';
    const field = $('input', said);
    field.value = url;
    field.focus(); field.select();
  }
});

/* WASH-START */
// The pass's ground: the app's slide control in the browser. At rest it is one colour, the pale
// blue of the card's glass. A mouse moving over the pass brings the paint in: lilac and pink come
// swirling into the blue and wind round the pointer for as long as the mouse keeps moving. When it
// stops or leaves, the paint settles and then drains back to the plain blue. Drawn small with WebGL and stretched. Nothing is
// drawn while it is still, and it never moves for a finger or for anyone who asks for less motion.
function startWash(canvas) {
  if (!canvas) return;
  const gl = canvas.getContext('webgl', { antialias: false, alpha: false, premultipliedAlpha: false });
  if (!gl) return;
  const vertex = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const fragment = `precision mediump float;
uniform vec2 res;uniform float t;uniform float mixin;uniform vec2 mouse;uniform float stir;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),u.x),u.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*noise(p);p=p*2.07+vec2(17.3,9.1);a*=.5;}return s;}
// One whirlpool: everything near its centre is turned about it, most at the middle.
vec2 whirl(vec2 p,vec2 c,float s){vec2 d=p-c;float a=s*exp(-dot(d,d)*1.5);float co=cos(a),si=sin(a);return c+vec2(d.x*co-d.y*si,d.x*si+d.y*co);}
void main(){
  vec2 uv=gl_FragCoord.xy/res.y;
  float wide=res.x/res.y;
  vec2 q=uv;
  // Fluid: four whirlpools wander over the card, two turning each way, and wind the paint
  // round themselves. They start slack and tighten as the lilac comes in.
  float pull=.7+1.5*mixin;
  q=whirl(q,vec2(wide*(.30+.22*sin(t*.31)),.72+.18*cos(t*.27)), pull*(1.2+.4*sin(t*.5)));
  q=whirl(q,vec2(wide*(.72+.20*cos(t*.23)),.34+.20*sin(t*.36)),-pull*(1.1+.4*cos(t*.43)));
  q=whirl(q,vec2(wide*(.55+.30*sin(t*.19+2.)),.55+.30*cos(t*.22+1.)), pull*.9);
  q=whirl(q,vec2(wide*(.20+.15*cos(t*.29+4.)),.22+.14*sin(t*.33+3.)),-pull*.8);
  // The pointer is a fifth, tighter whirlpool: it winds the paint up while it moves and lets go after.
  {vec2 d=q-mouse;float g=stir*2.6*exp(-dot(d,d)*9.);float co=cos(g),si=sin(g);q=mouse+vec2(d.x*co-d.y*si,d.x*si+d.y*co);}
  q*=1.3;
  // And the paint itself keeps flowing: carried by a turning field that is carried by another.
  vec2 a=vec2(fbm(q*1.0+vec2(t*.16,3.)),fbm(q*1.0+vec2(7.,-t*.16)))-.5;
  vec2 b=vec2(fbm(q*1.7+a*2.4+vec2(-t*.12,11.)),fbm(q*1.7+a*2.4+vec2(5.,t*.12)))-.5;
  q+=a*(.7+1.2*mixin)+b*(1.1*mixin);
  vec3 paper=vec3(.985,.985,1.);
  // The ground is a bluish white: the card's own white glass with a little sky in it.
  vec3 glass=vec3(.82,.90,1.),peri=vec3(.66,.70,.97),lilac=vec3(.74,.58,.95),pink=vec3(.96,.66,.82);
  float n=fbm(q*1.1+vec2(t*.08,0.));
  // A breath of periwinkle comes with the lilac, in a few places only.
  vec3 tint=mix(glass,peri,smoothstep(.52,.70,n)*.45*mixin);
  // Lilac: nowhere at first, then let in wherever a second field runs high. The whirlpools
  // draw it out into ribbons all over the card.
  float m=fbm(q*1.05+vec2(31.,t*.07));
  tint=mix(tint,lilac,smoothstep(.455,.53,m+(mixin-1.)*.55)*(.25+.75*mixin));
  tint=mix(tint,pink,smoothstep(.62,.80,fbm(q*2.0+vec2(20.,t*.06)))*.32*mixin);
  float pool=fbm(q*1.7+vec2(t*.09,0.));
  float bloom=fbm(q*4.3+vec2(-t*.06+30.,11.));
  // With no paint let in, the pigment lies even: one flat colour, no pools.
  float pigment=mix(.72,.46+.42*smoothstep(.25,.75,pool)+.12*(bloom-.5),mixin);
  gl_FragColor=vec4(mix(paper,tint,clamp(pigment,0.,1.)),1.);
}`;
  const compile = (type, source) => { const s = gl.createShader(type); gl.shaderSource(s, source); gl.compileShader(s); return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null; };
  const vs = compile(gl.VERTEX_SHADER, vertex), fs = compile(gl.FRAGMENT_SHADER, fragment);
  if (!vs || !fs) return;
  const program = gl.createProgram();
  gl.attachShader(program, vs); gl.attachShader(program, fs); gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
  gl.useProgram(program);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  const at = gl.getAttribLocation(program, 'p');
  gl.enableVertexAttribArray(at);
  gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
  const uRes = gl.getUniformLocation(program, 'res'), uT = gl.getUniformLocation(program, 't'), uMix = gl.getUniformLocation(program, 'mixin');
  const uMouse = gl.getUniformLocation(program, 'mouse'), uStir = gl.getUniformLocation(program, 'stir');
  // A third of the card's size in pixels: soft, and cheap enough for any phone.
  const size = () => {
    const w = Math.max(64, Math.round(canvas.clientWidth / 3)), h = Math.max(96, Math.round(canvas.clientHeight / 3));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; gl.viewport(0, 0, w, h); }
  };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // The paint's own clock, which only runs while the paint is being stirred, and how much of the
  // lilac has been let in: none at rest, more the longer the mouse keeps moving.
  let clock = 40, stir = 0, blend = 0, running = false, prev = 0, lastMove = -1e9;
  const at2 = { x: 0.5, y: 0.5 }, to = { x: 0.5, y: 0.5 }; // the pointer, in the shader's units, eased
  const draw = () => {
    size();
    gl.uniform2f(uRes, canvas.width, canvas.height);
    gl.uniform1f(uT, clock * 0.8);
    gl.uniform1f(uMix, blend * blend * (3 - 2 * blend));
    gl.uniform2f(uMouse, at2.x, at2.y);
    gl.uniform1f(uStir, stir);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    canvas.dataset.live = '';
  };
  const frame = (now) => {
    const real = Math.min(1, (now - prev) / 1000), dt = Math.min(0.05, real);
    prev = now;
    const moving = now - lastMove < 140;
    // Quick to wake, slow to settle: the paint glides to rest instead of freezing. Eased by the
    // time that really passed, so a slow machine settles in the same two seconds as a fast one.
    stir += ((moving ? 1 : 0) - stir) * (1 - Math.exp(-real * (moving ? 5 : 2.4)));
    const ease = 1 - Math.exp(-real * 7);
    at2.x += (to.x - at2.x) * ease; at2.y += (to.y - at2.y) * ease;
    clock += dt * Math.max(stir, blend * 0.35) * 1.5;
    // About two seconds of movement brings the paint fully in; left alone it drains out in about five.
    blend = Math.max(0, Math.min(1, blend + real * (moving ? 0.5 : -0.2)));
    if (!moving && stir < 0.004 && blend === 0) { stir = 0; running = false; draw(); return; }
    draw();
    requestAnimationFrame(frame);
  };
  draw();
  // The pass changes height when someone joins, and the canvas with it: paint the new size once.
  if ('ResizeObserver' in window) new ResizeObserver(() => { if (!running) draw(); }).observe(canvas);
  if (still) return;
  const pass = canvas.parentElement;
  pass.addEventListener('pointermove', (event) => {
    if (event.pointerType === 'touch') return; // a mouse or a pen stirs it; a finger scrolls the page
    const r = canvas.getBoundingClientRect();
    if (!r.height) return;
    to.x = (event.clientX - r.left) / r.height;
    to.y = 1 - (event.clientY - r.top) / r.height;
    lastMove = performance.now();
    if (!running) { running = true; prev = lastMove; at2.x = to.x; at2.y = to.y; requestAnimationFrame(frame); }
  });
}
startWash(document.querySelector('[data-wash]'));
/* WASH-END */

// The day room is this page's own look; `#dark` at the end of the address shows the night one.
const setRoom = () => document.body.classList.toggle('light', location.hash !== '#dark');
setRoom();
addEventListener('hashchange', setRoom);

// Someone who has signed up in this browser sees their pass, not the form again.
if (read(KEY)) showJoined(read(NAME_KEY) || '', false, false);
