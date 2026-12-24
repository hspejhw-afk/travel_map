'use strict';
{
const $ = id => document.getElementById(id);
const server = window.mapServer, host = server || window.claude;   // 깃허브 주소에서는 server.js가 저장소 역할을 한다
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const wait = ms => new Promise(r => setTimeout(r, ms));
const SIDO = ['서울', '부산', '대구', '인천', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남광주', '경북', '경남', '제주'];

// ---------- toast ----------
let toastT;
function toast(msg) { const t = $('toast'); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => t.hidden = true, 5000); }
let baseMsg = '';
function banner(msg) { const m = msg || baseMsg; $('banner').textContent = m; $('banner').hidden = !m; }

// ---------- regions ----------
// 좌표 단위: 경도 0.0005도(메르카토르). regions.json의 고리는 첫 점 + 차분값.
const K = 2000, merc = la => Math.log(Math.tan(Math.PI / 4 + la * Math.PI / 360)) * 180 / Math.PI;
const toMap = (lat, lon) => [(lon - 124) * K, (merc(39) - merc(lat)) * K];
let R = [];
const byCode = new Map();
const box = b => ({ x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] });
function grow(b, x, y) { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; }
function decode(r) {
  const path = new Path2D(), all = [1e9, 1e9, -1e9, -1e9]; let best = -1, main;
  const rings = r.p.map(d => {
    const pts = []; let x = 0, y = 0, area = 0; const b = [1e9, 1e9, -1e9, -1e9];
    for (let i = 0; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; pts.push([x, y]); grow(b, x, y); i ? path.lineTo(x, y) : path.moveTo(x, y); }
    path.closePath();
    pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
    if (Math.abs(area) > best) { best = Math.abs(area); main = b; }
    grow(all, b[0], b[1]); grow(all, b[2], b[3]);
    return pts;
  });
  return { c: r.c, n: r.n, s: r.s, g: r.g, path, rings, bb: box(all), mb: box(main) };
}
const inBox = (b, x, y, m = 0) => x >= b.x - m && y >= b.y - m && x <= b.x + b.w + m && y <= b.y + b.h + m;
function inside(r, x, y) {
  let hit = false;
  for (const p of r.rings) for (let i = 0, j = p.length - 1; i < p.length; j = i++)
    if ((p[i][1] > y) !== (p[j][1] > y) && x < (p[j][0] - p[i][0]) * (y - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit;
  return hit;
}
function dist(r, x, y) {
  let m = Infinity;
  for (const p of r.rings) for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const dx = p[i][0] - p[j][0], dy = p[i][1] - p[j][1], L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, ((x - p[j][0]) * dx + (y - p[j][1]) * dy) / L)) : 0;
    m = Math.min(m, Math.hypot(x - p[j][0] - t * dx, y - p[j][1] - t * dy));
  }
  return m;
}
// 점이 든 지역, 없으면 max 안에서 가장 가까운 지역
function locate(x, y, max) {
  const near = R.filter(r => inBox(r.bb, x, y, max));
  const hit = near.find(r => inside(r, x, y));
  if (hit) return hit;
  let best = null, d = max;
  for (const r of near) { const e = dist(r, x, y); if (e <= d) { d = e; best = r; } }
  return best;
}
// 울릉도·독도는 지도에서 옮겨 그렸으므로 실제 좌표로 따로 판정한다
function regionAt(lat, lon) {
  if (lat > 36.9 && lat < 37.8 && lon > 130.5 && lon < 132.1) return byCode.get('47940');
  if (lon > 129.75 || lat > 38.7) return null;
  const [x, y] = toMap(lat, lon);
  return locate(x, y, 400);
}

// ---------- region search ----------
// 시로 합친 일반구 이름(분당구 등)과 시도의 정식 이름으로도 찾는다
const GU = {"41110": "장안구 권선구 팔달구 영통구", "41130": "수정구 중원구 분당구", "41170": "만안구 동안구", "41190": "원미구 소사구 오정구", "41270": "상록구 단원구", "41280": "덕양구 일산동구 일산서구", "41460": "처인구 기흥구 수지구", "41590": "만세구 효행구 병점구 동탄구", "43110": "상당구 서원구 흥덕구 청원구", "44130": "동남구 서북구", "47110": "남구 북구", "48120": "의창구 성산구 마산합포구 마산회원구 진해구", "52110": "완산구 덕진구"};
const FULL = { 서울: '서울특별시', 부산: '부산광역시', 대구: '대구광역시', 인천: '인천광역시', 대전: '대전광역시', 울산: '울산광역시', 세종: '세종특별자치시', 경기: '경기도', 강원: '강원특별자치도 강원도', 충북: '충청북도', 충남: '충청남도', 전북: '전북특별자치도 전라북도', 전남광주: '전남광주통합특별시 전라남도 광주광역시', 경북: '경상북도', 경남: '경상남도', 제주: '제주특별자치도 제주도' };
const CHO = 'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ';
const initials = t => [...t].map(c => { const i = c.charCodeAt(0) - 0xac00; return i >= 0 && i < 11172 ? CHO[Math.floor(i / 588)] : c; }).join('');
const words = q => q.normalize('NFC').trim().split(/[\s,()]+/).filter(Boolean);
// 0 = 안 맞음, 클수록 이름이 정확히 맞음
function rank(r, ws) {
  const names = r.n + ' ' + (r.g || GU[r.c] || ''), sido = r.s + ' ' + FULL[r.s]; let score = 1;
  for (const w of ws) {
    const cho = /^[ㄱ-ㅎ]+$/.test(w), n = cho ? initials(r.n) : r.n;
    if (n === w || n.slice(0, r.g ? -3 : -1) === w) score += 8; else if (n.startsWith(w)) score += 4; else if (n.includes(w)) score += 2;
    else if (cho || !(names.includes(w) || sido.includes(w))) return 0;
  }
  return score;
}
function search(q) { const ws = words(q); return ws.length ? R.map(r => [rank(r, ws), r]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).map(x => x[1]) : []; }
const label = r => r.g ? r.n : `${r.n} (${r.s})`;   // g: 하나로 합친 광역시의 구·군 이름
// 이름을 입력해 지역 하나를 고르는 칸
function picker(id, start, changed) {
  let val = start, hits = [], at = 0;
  const inp = el('input', { id, type: 'text', autocomplete: 'off', placeholder: '지역 검색 (예: 강릉, 서울 중구)', value: start ? label(start) : '' });
  const box = el('ul', { id: id + 'l', hidden: true }), node = el('div', { className: 'pick' }, inp, box);
  for (const [k, v] of Object.entries({ role: 'combobox', 'aria-label': '사진을 넣을 지역 검색', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': id + 'l' })) inp.setAttribute(k, v);
  box.setAttribute('role', 'listbox');
  const shut = () => { box.hidden = true; inp.setAttribute('aria-expanded', 'false'); inp.removeAttribute('aria-activedescendant'); };
  const mark = () => { [...box.children].forEach((li, i) => li.setAttribute('aria-selected', i === at)); const li = box.children[at]; if (hits.length) { inp.setAttribute('aria-activedescendant', li.id); li.scrollIntoView({ block: 'nearest' }); } };
  const choose = r => { val = r; inp.value = label(r); shut(); changed(); };
  const show = () => {
    hits = search(inp.value).slice(0, 30); at = 0; const none = !hits.length;
    box.replaceChildren(...(none ? [el('li', { className: 'none', textContent: '맞는 지역이 없습니다.' })] : hits.map((r, i) => {
      const li = el('li', { id: `${id}o${i}`, textContent: label(r) + (cells.has(r.c) ? ' · 사진 있음' : '') }); li.setAttribute('role', 'option');
      li.onpointerdown = e => e.preventDefault(); li.onclick = () => choose(r); return li;
    })));
    const opening = box.hidden; box.hidden = !inp.value.trim(); inp.setAttribute('aria-expanded', !box.hidden);
    if (!box.hidden) { mark(); if (opening) inp.scrollIntoView({ block: 'start' }); }   // 결과가 아래 버튼에 가리지 않게
  };
  inp.oninput = () => { if (val) { val = null; changed(); } show(); };
  inp.onfocus = () => inp.select();
  inp.onkeydown = e => {
    if (e.isComposing || box.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (hits.length) { at = (at + (e.key === 'ArrowDown' ? 1 : -1) + hits.length) % hits.length; mark(); } }
    else if (e.key === 'Enter') { e.preventDefault(); if (hits[at]) choose(hits[at]); }
    else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); shut(); }
  };
  inp.onblur = () => shut();
  return { node, get value() { return val?.c || ''; }, get typed() { return !!inp.value.trim(); } };
}

// ---------- state ----------
let db = null, assets = null, user = null, uid = null, live = false, ready = false;
let cur = 'me', shared = [], cells = new Map(), scope = '', stopCells = null, names = {};
const trial = { me: new Map() };      // 저장소가 없을 때 쓰는 임시 지도
const canEdit = () => ready && (!live || !!assets);
const colOf = m => m === 'me' ? db.collection('data/users/' + uid) : db.collection('maps/' + m + '/cells');
const mapName = () => cur === 'me' ? '내 지도' : (shared.find(m => m.id === cur)?.name || '공동 지도');

async function putCell(m, code, data) {
  if (live) await colOf(m).doc('r' + code).set(data);
  else { trial[m].set(code, data); showTrial(); }
}
async function dropCell(m, code) {
  if (live) await colOf(m).doc('r' + code).delete();
  else { trial[m].delete(code); showTrial(); }
}
function showTrial() { cells = trial[cur] || (trial[cur] = new Map()); refresh(); }
async function upload(blob, map) {
  if (!live) { const id = 'local-' + Math.random().toString(36).slice(2); locals.set(id, blob); return id; }
  try { return (await assets.upload(blob, { type: 'image/jpeg' }, map)).id; }
  catch (e) { if (e?.code !== 'store_unavailable') throw e; await wait(800); return (await assets.upload(blob, { type: 'image/jpeg' }, map)).id; }
}
async function forget(cell) {
  if (cell?.keep) return;      // 다른 지도에 복사해 함께 쓰는 사진 파일은 남겨 둔다
  for (const id of [cell?.photo, cell?.thumb]) if (id) {
    if (live) await assets?.delete(id).catch(() => {});   // 다른 사람이 올린 파일은 지울 수 없을 수 있다
    locals.delete(id); pics.delete(id);
  }
}
function why(e) {
  const c = e?.code;
  if (c === 'quota_or_state' || c === 'quota_exceeded') return '저장 공간이 가득 찼습니다. 사진을 지운 뒤 다시 해 주세요.';
  if (c === 'rate_limited' || c === 'resource_exhausted') return '요청이 많아 잠시 막혔습니다. 잠시 뒤 다시 해 주세요.';
  if (c === 'invalid_argument' || c === 'not_granted') return server ? '이 지도를 고칠 권한이 없습니다. 초대 링크로 다시 들어와 주세요.' : '이 지도를 고칠 권한이 없습니다. 편집자로 초대받았는지 확인해 주세요.';
  return '저장하지 못했습니다. 연결을 확인하고 다시 해 주세요.';
}

function openMap(id) {
  stopCells?.(); stopCells = null; cur = id; cells = new Map();
  if (!live) return showTrial();
  refresh();
  const slow = setTimeout(() => banner('지도를 아직 불러오지 못했습니다. 연결되면 자동으로 나타납니다.'), 10000);
  stopCells = colOf(id).onSnapshot(s => {
    if (!s.metadata.fromCache) { clearTimeout(slow); banner(''); }
    cells = new Map();
    for (const d of s.docs) { const c = d.id.slice(1), v = d.data(); if (byCode.has(c) && typeof v.photo === 'string') cells.set(c, v); }
    refresh(); who();
  }, () => { clearTimeout(slow); banner('지도와 연결이 끊겼습니다. 페이지를 새로 열어 주세요.'); });
  const stop = stopCells; stopCells = () => { clearTimeout(slow); stop(); };
}
async function who() {
  if (!user) return;
  const ids = [...new Set([...cells.values()].flatMap(c => [c.by, ...(Array.isArray(c.more) ? c.more : []).map(t => t?.by)]).concat(shared.map(m => m.by)).filter(Boolean))];
  if (ids.length) names = await user.profiles(ids);
  info();
}

// ---------- pictures ----------
const pics = new Map(), locals = new Map(); let loading = 0; const queue = [];
function pic(id) {
  let p = pics.get(id);
  if (!p) { p = { bmp: null, bad: false, used: 0 }; p.done = new Promise(r => p.ok = r); pics.set(id, p); queue.push([id, p]); pump(); }
  p.used = performance.now();
  return p;
}
function pump() {
  while (loading < 6 && queue.length) {
    const [id, p] = queue.shift(); loading++;
    (async () => {
      const blob = locals.get(id) || await (server ? server.blob(id) : fetch('/_blob/' + encodeURIComponent(id)).then(r => { if (!r.ok) throw 0; return r.blob(); }));
      p.bmp = await createImageBitmap(blob);
    })().catch(() => p.bad = true).finally(() => { loading--; p.ok(); redraw(); pump(); });
  }
}
const fulls = new Set();
function fullPic(id) {     // 큰 원본은 최근 6장만 메모리에 둔다
  const p = pic(id); fulls.add(id);
  if (fulls.size > 6) { const old = [...fulls].filter(i => i !== id && pics.get(i)?.bmp).sort((a, b) => pics.get(a).used - pics.get(b).used)[0]; if (old) { pics.get(old).bmp.close(); pics.delete(old); fulls.delete(old); } }
  return p.bmp;
}

// ---------- drawing ----------
const probe = el('i', { hidden: true }); document.body.append(probe);
let C = {};
function colors() { for (const n of ['sea', 'land', 'line', 'acc', 'name']) { probe.style.color = `var(--${n})`; C[n] = getComputedStyle(probe).color; } }
// 크기 기준은 회전하지 않은 사진이 가장 큰 땅덩이를 덮는 배율이라, 돌려도 사진 크기는 그대로다.
// v가 없는 예전 기록은 회전할 때 함께 커지던 방식이므로 저장 당시 모습대로 계산한다.
// f는 사진이 들어갈 네모 칸(사진이 한 장이면 가장 큰 땅덩이)
const spin = (f, rot) => { const a = (rot || 0) * Math.PI / 180, co = Math.abs(Math.cos(a)), si = Math.abs(Math.sin(a)); return { a, co, si, W: f.w * co + f.h * si, H: f.w * si + f.h * co }; };
const base = (f, w, h) => Math.max(f.w / w, f.h / h);
function place(f, t, w, h) {
  const { a, W, H } = spin(f, t.rot), lim = (v, m) => Math.min(1 - m, Math.max(m, v ?? .5));
  if (t.v === 2) return { a, s: base(f, w, h) * (t.zoom || 1), cx: lim(t.cx, 0), cy: lim(t.cy, 0) };
  const s = Math.max(W / w, H / h) * Math.max(1, t.zoom || 1);
  return { a, s, cx: lim(t.cx, Math.min(.5, W / 2 / (w * s))), cy: lim(t.cy, Math.min(.5, H / 2 / (h * s))) };
}
function modern(f, t) { if (t.v === 2) return { ...t }; const p = place(f, t, t.w, t.h); return { ...t, v: 2, zoom: p.s / base(f, t.w, t.h), cx: p.cx, cy: p.cy }; }
// 지금 회전 각도에서 칸을 빈틈없이 덮는 배율, 사진 전체가 칸 안에 들어오는 배율
const fillZoom = (f, t) => { const { W, H } = spin(f, t.rot); return Math.max(W / t.w, H / t.h) / base(f, t.w, t.h); };
const wholeZoom = (f, t) => { const { co, si } = spin(f, t.rot); return Math.min(f.w / (t.w * co + t.h * si), f.h / (t.w * si + t.h * co)) / base(f, t.w, t.h); };

// 한 지역의 사진 목록. 첫 사진은 기록의 바깥 필드에, 나머지는 more에 있다.
const MAX = 9;
const items = (r, c) => { const { more, memo, ...one } = c; return [modern(r.mb, one), ...(Array.isArray(more) ? more : []).filter(t => typeof t?.photo === 'string').slice(0, MAX - 1).map(t => ({ ...t }))]; };
const pack = (list, memo) => ({ ...list[0], memo: memo || '', ...(list.length > 1 ? { more: list.slice(1) } : {}) });
const total = c => 1 + (Array.isArray(c.more) ? Math.min(c.more.length, MAX - 1) : 0);

// 지역을 사진 수만큼 넓이가 비슷한 칸으로 나눈다. q는 자르는 네모, f는 그 안에서 땅이 있는 범위.
const slotCache = new Map();
function slots(r, n) {
  if (n < 2) return [{ q: r.bb, f: r.mb }];
  const key = r.c + ':' + n; if (slotCache.has(key)) return slotCache.get(key);
  const N = 48, m = r.mb, sx = m.w / N, sy = m.h / N, pts = [];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const p = [m.x + (i + .5) * sx, m.y + (j + .5) * sy]; if (inside(r, ...p)) pts.push(p); }
  const out = [], P = 1e5;
  (function cut(ps, k, x0, y0, x1, y1) {
    const b = [1e9, 1e9, -1e9, -1e9]; ps.forEach(p => grow(b, p[0], p[1]));
    if (k === 1 || ps.length < 2) { const f = { x: Math.max(x0, b[0] - sx * 1.5), y: Math.max(y0, b[1] - sy * 1.5) }; f.w = Math.min(x1 + sx / 2, b[2] + sx * 1.5) - f.x; f.h = Math.min(y1 + sy / 2, b[3] + sy * 1.5) - f.y; for (let i = 0; i < k; i++) out.push({ q: { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }, f }); return; }
    const ax = b[2] - b[0] >= b[3] - b[1] ? 0 : 1, a = Math.floor(k / 2), so = [...ps].sort((p, q) => p[ax] - q[ax]), at = Math.min(so.length - 1, Math.max(1, Math.round(so.length * a / k)));
    const c = (so[at - 1][ax] + so[at][ax]) / 2, L = so.filter(p => p[ax] <= c), H = so.filter(p => p[ax] > c);
    if (ax) { cut(L, a, x0, y0, x1, c); cut(H, k - a, x0, c, x1, y1); } else { cut(L, a, x0, y0, c, y1); cut(H, k - a, c, y0, x1, y1); }
  })(pts, n, r.bb.x - P, r.bb.y - P, r.bb.x + r.bb.w + P, r.bb.y + r.bb.h + P);
  slotCache.set(key, out); return out;
}
function drawPhoto(g, f, t, bmp) {
  const w = t.w || 4, h = t.h || 3, p = place(f, t, w, h);
  g.translate(f.x + f.w / 2, f.y + f.h / 2); g.rotate(p.a); g.scale(p.s, p.s);
  g.drawImage(bmp, -p.cx * w, -p.cy * h, w, h);
}
// get(t, i, f): 그릴 그림, lap: 칸 사이에 틈이 비치지 않도록 다음 칸 쪽으로 겹치는 폭
function drawCell(g, r, list, get, lap) {
  const S = slots(r, list.length); g.save(); g.clip(r.path, 'evenodd');
  list.forEach((t, i) => {
    const { q, f } = S[i], bmp = get(t, i, f);
    g.save(); if (list.length > 1) { g.beginPath(); g.rect(q.x, q.y, q.w + lap, q.h + lap); g.clip(); }
    g.fillStyle = /^#[0-9a-f]{6}$/i.test(t.avg) ? t.avg : '#8899a0'; g.fillRect(r.bb.x, r.bb.y, r.bb.w, r.bb.h);
    if (bmp) drawPhoto(g, f, t, bmp);
    g.restore();
  });
  g.restore();
}
const cv = $('map'), cx2 = cv.getContext('2d'); let V = { x: 0, y: 0, k: .05 }, fitted = true, sel = null, frame = 0, fresh = null, freshT;
const boundsOf = rs => { const b = [1e9, 1e9, -1e9, -1e9]; rs.forEach(r => { grow(b, r.bb.x, r.bb.y); grow(b, r.bb.x + r.bb.w, r.bb.y + r.bb.h); }); return box(b); };
const inScope = () => scope ? R.filter(r => r.s === scope) : R;
function viewFor(b, w, h, pad) { const k = Math.min((w - 2 * pad) / b.w, (h - 2 * pad) / b.h); return { k, x: b.x + b.w / 2 - w / 2 / k, y: b.y + b.h / 2 - h / 2 / k }; }
function fit() { if (!R.length || !cv.clientWidth) return; V = viewFor(boundsOf(inScope()), cv.clientWidth, cv.clientHeight, 16); fitted = true; redraw(); }
function redraw() { if (!frame) frame = requestAnimationFrame(() => { frame = 0; paint(cx2, V, cv.clientWidth, cv.clientHeight, devicePixelRatio || 1, true); }); }
function paint(g, v, w, h, d, screen) {
  if (!R.length || !w) return;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = C.sea; g.fillRect(0, 0, w * d, h * d);
  g.setTransform(d * v.k, 0, 0, d * v.k, -v.x * v.k * d, -v.y * v.k * d); g.imageSmoothingQuality = 'high';
  const see = R.filter(r => r.bb.x < v.x + w / v.k && r.bb.x + r.bb.w > v.x && r.bb.y < v.y + h / v.k && r.bb.y + r.bb.h > v.y);
  for (const r of see) {
    const t = cells.get(r.c);
    if (!t) { g.fillStyle = C.land; g.fill(r.path, 'evenodd'); continue; }
    drawCell(g, r, items(r, t), (p, i, f) => (screen && Math.max(f.w, f.h) * v.k * d > 700 && fullPic(p.photo)) || pic(p.thumb).bmp, 1.5 / v.k);
  }
  g.lineJoin = 'round'; g.strokeStyle = C.line; g.lineWidth = Math.min(1.4, .5 + v.k * 4) / v.k;
  for (const r of see) g.stroke(r.path);
  const u = byCode.get('47940');
  if (u && see.includes(u)) { const m = 60; g.setLineDash([5 / v.k, 4 / v.k]); g.strokeStyle = '#ffffffaa'; g.lineWidth = 1 / v.k; g.strokeRect(u.bb.x - m, u.bb.y - m, u.bb.w + 2 * m, u.bb.h + 2 * m); g.setLineDash([]); }
  const mark = screen && (byCode.get(fresh) || sel);
  if (mark) { g.strokeStyle = C.acc; g.lineWidth = 3 / v.k; g.stroke(mark.path); }
  // 이름: 칸이 충분히 클 때만
  g.setTransform(d, 0, 0, d, 0, 0); g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '500 12px "Noto Sans KR",sans-serif'; g.fillStyle = C.name;
  if (screen) for (const r of see) if (!cells.has(r.c) && r.mb.w * v.k > r.n.length * 12 + 28 && r.mb.h * v.k > 38)
    g.fillText(r.n, (r.mb.x + r.mb.w / 2 - v.x) * v.k, (r.mb.y + r.mb.h / 2 - v.y) * v.k);
}
function size() { const d = devicePixelRatio || 1; cv.width = cv.clientWidth * d; cv.height = cv.clientHeight * d; fitted ? fit() : redraw(); }
function zoomAt(px, py, f) { const k = Math.min(3, Math.max(.015, V.k * f)); V = { k, x: V.x + px / V.k - px / k, y: V.y + py / V.k - py / k }; fitted = false; redraw(); }

// 끌기·두 손가락·휠·누르기를 한 곳에서 처리
function gestures(c, { move, scale, tap }) {
  const P = new Map(); let far = 0;
  c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.offsetX, e.offsetY]); if (P.size === 1) far = 0; else far = 99; });
  c.addEventListener('pointermove', e => {
    const o = P.get(e.pointerId); if (!o) return; const n = [e.offsetX, e.offsetY];
    if (P.size === 2) {
      const q = [...P].find(([i]) => i !== e.pointerId)[1], a = Math.hypot(o[0] - q[0], o[1] - q[1]), b = Math.hypot(n[0] - q[0], n[1] - q[1]);
      move((n[0] - o[0]) / 2, (n[1] - o[1]) / 2); if (a > 5) scale((n[0] + q[0]) / 2, (n[1] + q[1]) / 2, b / a);
    } else { far += Math.hypot(n[0] - o[0], n[1] - o[1]); if (far > 6) move(n[0] - o[0], n[1] - o[1]); }
    P.set(e.pointerId, n);
  });
  const up = e => { if (P.delete(e.pointerId) && e.type === 'pointerup' && far <= 6 && !P.size) tap?.(e.offsetX, e.offsetY); };
  c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
  c.addEventListener('wheel', e => { e.preventDefault(); scale(e.offsetX, e.offsetY, Math.exp(-Math.max(-100, Math.min(100, e.deltaY)) * .003)); }, { passive: false });
}
gestures(cv, {
  move(dx, dy) { V.x -= dx / V.k; V.y -= dy / V.k; fitted = false; redraw(); },
  scale: zoomAt,
  tap(px, py) { const r = locate(V.x + px / V.k, V.y + py / V.k, 14 / V.k); if (r) openRegion(r); }
});

// ---------- panel ----------
function maps() {
  const nav = $('maps'); nav.replaceChildren();
  const add = (id, name) => { const b = el('button', { textContent: name, onclick: () => openMap(id) }); b.setAttribute('aria-pressed', id === cur); nav.append(b); };
  if (!live || uid) add('me', '내 지도');
  shared.forEach(m => add(m.id, m.name || '공동 지도'));
  if (canEdit()) nav.append(el('button', { textContent: '+ 공동 지도', onclick: () => { $('nmin').value = ''; $('nm').showModal(); } }));
}
function info() {
  const d = $('mapinfo'), m = shared.find(x => x.id === cur); d.hidden = !m; d.replaceChildren(); if (!m) return;
  const per = {}; for (const c of cells.values()) per[c.by] = (per[c.by] || 0) + 1;
  const line = Object.entries(per).sort((a, b) => b[1] - a[1]).map(([id, n]) => `${names[id]?.name || '이름 없음'} ${n}곳`).join(', ');
  d.append(el('p', { textContent: line ? '채운 사람: ' + line : '아직 채운 곳이 없습니다.' }),
    server ? server.panel(m, { el, sure, toast, leave: () => openMap('me') }) : el('p', { textContent: '함께 채우려면 화면 위 공유 버튼에서 이메일로 초대하고, 권한을 편집자(Editor)로 정하세요. 초대받은 사람은 Claude 계정으로 로그인합니다.' }));
  if (canEdit() && (!live || m.by === uid || m.mine)) d.append(sure('이 공동 지도 지우기', '사진까지 모두 지우기', async () => {
    const list = [...cells]; stopCells?.(); stopCells = null;
    try {
      for (const [c, v] of list) { await dropCell(m.id, c); for (const t of items(byCode.get(c), v)) await forget(t); }
      if (live) await db.doc('maps/' + m.id).delete(); else shared = shared.filter(x => x !== m);
      toast('공동 지도를 지웠습니다.'); openMap(firstMap());
    } catch (e) { toast(why(e)); openMap(m.id); }
  }));
}
function sure(label, again, run) {      // 두 번 눌러야 실행
  const b = el('button', { className: 'bad', textContent: label }); let t;
  b.onclick = async () => { if (b.textContent !== again) { b.textContent = again; t = setTimeout(() => b.textContent = label, 4000); return; } clearTimeout(t); b.disabled = true; await run(); b.disabled = false; b.textContent = label; };
  return b;
}
const firstMap = () => !live || uid ? 'me' : shared[0]?.id || 'none';
function list() {
  const q = words($('q').value), box = $('list'); box.replaceChildren();
  for (const s of SIDO) {
    const all = R.filter(r => r.s === s), rs = q.length ? all.filter(r => rank(r, q)) : all; if (!rs.length) continue;
    const wrap = el('div'); rs.forEach(r => { const on = cells.has(r.c), b = el('button', { textContent: r.n, className: on ? 'on' : '', onclick: () => openRegion(r) }); b.setAttribute('aria-label', r.n + (on ? ', 채움' : ', 비어 있음')); wrap.append(b); });
    box.append(el('section', {}, el('h3', {}, el('button', { textContent: s, title: s + ' 확대', onclick: () => { scope = s; fit(); } }), el('span', { textContent: `${all.filter(r => cells.has(r.c)).length} / ${all.length}` })), wrap));
  }
  if (!box.children.length) box.append(el('p', { className: 'hint', textContent: '그런 이름의 지역이 없습니다.' }));
}
function refresh() {
  $('cnt').textContent = cells.size; const n = [...cells.values()].reduce((a, c) => a + total(c), 0); $('pcnt').textContent = n ? `사진 ${n}장` : ''; $('bar').style.width = (R.length ? cells.size / R.length * 100 : 0) + '%';
  $('add').hidden = $('addhint').hidden = !canEdit(); $('save').disabled = !cells.size;
  maps(); info(); list(); redraw();
}

// ---------- reading a photo ----------
async function openImage(file) {
  try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch { const u = URL.createObjectURL(file); try { const i = new Image(); i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 5000); } }
}
const jpeg = (c, q) => new Promise((ok, no) => c.toBlob(b => b ? ok(b) : no(new Error('encode')), 'image/jpeg', q));
function shrink(img, w, h, max) {
  const f = Math.min(1, max / Math.max(w, h)), c = el('canvas', { width: Math.max(1, Math.round(w * f)), height: Math.max(1, Math.round(h * f)) }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, c.width, c.height); return c;
}
const pad = n => String(n).padStart(2, '0'), ymd = d => d instanceof Date && !isNaN(d) ? `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` : '';
// 다시 인코딩하므로 저장되는 사진에는 촬영 위치가 남지 않는다
async function read(file) {
  const [gps, tags] = await Promise.all([exifr.gps(file).catch(() => null), exifr.parse(file, { ifd0: true, exif: true, gps: false }).catch(() => null)]);
  const img = await openImage(file), w = img.naturalWidth || img.width, h = img.naturalHeight || img.height;
  const big = shrink(img, w, h, 1600), small = shrink(big, big.width, big.height, 480), dot = shrink(small, 1, 1, 1);
  img.close?.();
  const px = dot.getContext('2d').getImageData(0, 0, 1, 1).data;
  const has = gps && isFinite(gps.latitude) && isFinite(gps.longitude) && (gps.latitude || gps.longitude);
  return { full: await jpeg(big, .85), small: await jpeg(small, .8), w: big.width, h: big.height,
    avg: '#' + [...px].slice(0, 3).map(v => v.toString(16).padStart(2, '0')).join(''), date: ymd(tags?.DateTimeOriginal), gps: !!has, region: has ? regionAt(gps.latitude, gps.longitude) : null };
}
const fresh1 = p => ({ w: p.w, h: p.h, avg: p.avg, v: 2, cx: .5, cy: .5, zoom: 1, rot: 0, date: p.date, by: uid || '', at: Date.now() });
async function send(p, map) {
  const photo = await upload(p.full, map);
  try { return { photo, thumb: await upload(p.small, map) }; } catch (e) { await forget({ photo }); throw e; }
}
// 이미 있는 사진은 두고 뒤에 더한다
async function append(map, code, ps) {
  const up = [];
  try {
    for (const p of ps) up.push({ ...fresh1(p), ...await send(p, map) });
    const c = cells.get(code), list = (c ? items(byCode.get(code), c) : []).concat(up);
    await putCell(map, code, pack(list.slice(0, MAX), c?.memo));
    for (const t of list.slice(MAX)) await forget(t);
  } catch (e) { for (const t of up) await forget(t); throw e; }
}
const isPic = f => f.type.startsWith('image/') || /\.(jpe?g|png|webp|hei[cf]|gif)$/i.test(f.name);
const cannot = f => /hei[cf]/i.test(f.type + f.name) ? '이 브라우저는 HEIC 사진을 열지 못합니다. JPG로 바꿔 넣어 주세요.' : '열 수 없는 사진입니다.';

// ---------- many photos ----------
let batch = [], turn = 0;
async function many(files) {
  const fs = [...files].filter(isPic); if (!fs.length) return toast('사진 파일이 없습니다.');
  if (fs.length > 40) toast('한 번에 40장까지 넣을 수 있어 앞의 40장만 읽습니다.');
  const use = fs.slice(0, 40), mine = ++turn; closeBatch(); $('rows').replaceChildren(); $('apply').disabled = true;
  if (!$('tray').open) $('tray').showModal();
  for (const [i, f] of use.entries()) {
    $('traymsg').textContent = `사진에서 촬영 위치를 읽는 중 (${i + 1} / ${use.length})`;
    let p = null; try { p = await read(f); } catch { }
    if (mine !== turn) return;
    p ? row(p) : $('rows').append(el('div', {}, el('span'), el('span'), el('div', { textContent: f.name + ': ' + cannot(f) })));
  }
  count();
}
function row(p) {
  const b = { p, url: URL.createObjectURL(p.small) }, id = 'pr' + batch.length;
  b.on = el('input', { type: 'checkbox', id: id + 'c', onchange: count }); b.on.setAttribute('aria-label', '이 사진 넣기');
  b.pick = picker(id + 's', p.region, () => { b.on.checked = !!b.pick.value; count(); });
  b.note = el('small');
  b.on.checked = !!p.region;
  batch.push(b); $('rows').append(el('div', {}, b.on, el('img', { src: b.url, alt: '' }), el('div', {}, b.pick.node, b.note)));
}
function count() {
  const load = new Map(); let n = 0, over = false;
  for (const b of batch) {
    const c = b.pick.value, old = c && cells.has(c) ? total(cells.get(c)) : 0;
    if (!c) b.on.checked = false;
    let full = false, k = 0;
    if (b.on.checked) { k = (load.get(c) ?? old) + 1; load.set(c, k); n++; full = k > MAX; over ||= full; }
    b.note.textContent = full ? `한 지역에는 ${MAX}장까지 넣을 수 있습니다. 이 사진은 빼 주세요.` : !c && b.pick.typed ? '검색 결과에서 지역을 눌러 고르세요.' : !c ? (b.p.gps ? '한국 밖에서 찍은 사진입니다. 지역 이름을 검색하세요.' : '촬영 위치가 없는 사진입니다. 지역 이름을 검색하세요.')
      : (c === b.p.region?.c ? '촬영 위치로 찾은 지역' : '직접 고른 지역') + (b.p.date ? ', ' + b.p.date : '') + (k > 1 ? `. 이 지역의 ${k}번째 사진으로 함께 넣습니다.` : '');
  }
  const found = batch.filter(b => b.p.region).length;
  $('traymsg').textContent = `${batch.length}장 중 ${found}장의 지역을 찾았습니다.`;
  $('apply').textContent = n ? `${load.size}곳에 ${n}장 넣기` : '지도에 넣기'; $('apply').disabled = !n || over;
}
function closeBatch() { batch.forEach(b => URL.revokeObjectURL(b.url)); batch = []; }
$('apply').onclick = async () => {
  const todo = batch.filter(b => b.on.checked), map = cur, by = new Map(); let done = 0; $('apply').disabled = true; $('rows').inert = true;
  for (const b of todo) by.set(b.pick.value, [...(by.get(b.pick.value) || []), b]);
  try {
    for (const [code, bs] of by) {
      $('traymsg').textContent = `저장하는 중 (${done + bs.length} / ${todo.length})`;
      await append(map, code, bs.map(b => b.p)); done += bs.length; bs.forEach(b => b.on.checked = false);
    }
    closeBatch(); $('tray').close(); toast(`${by.size}곳에 사진 ${done}장을 넣었습니다.`);
  } catch (e) { count(); $('traymsg').textContent = (done ? `${done}장은 저장했습니다. ` : '') + why(e); $('apply').disabled = false; }
  $('rows').inert = false;
};

// ---------- one region ----------
let E = null; const ec = $('ec'), eg = ec.getContext('2d');
const now = () => E?.items[E.i], T = () => now()?.t, frames = () => slots(E.r, E.items.length), F = () => frames()[E.i].f;
function openRegion(r) {
  sel = r; redraw(); const c = cells.get(r.c), list = c ? items(r, c) : [];
  E = { r, map: cur, i: 0, items: list.map(t => ({ t, bmp: null })), orig: list, memo: c?.memo || '' };
  $('edname').textContent = label(r); $('ememo').value = E.memo; $('ed').open || $('ed').showModal(); form();
  const me = E;
  for (const it of E.items) { const th = pic(it.t.thumb); th.done.then(() => { if (E === me) { it.bmp ||= th.bmp; it.bad = th.bad; it.bmp ? edraw() : form(); } }); }
}
function sharp() {      // 고른 사진만 큰 파일로 바꿔 보여 준다
  const it = now(), me = E; if (!it || it.p || it.big) return; it.big = true;
  const f = pic(it.t.photo); fulls.add(it.t.photo); f.done.then(async () => { if (E === me && f.bmp) { it.bmp = await createImageBitmap(f.bmp).catch(() => it.bmp); edraw(); } });
}
function form(note = '') {
  const t = T(), w = canEdit(), n = E.items.length; $('edempty').hidden = !!t || !w; $('edform').hidden = !t;
  const by = t?.by && E.map !== 'me' ? (names[t.by]?.name || '이름 없음') + '님이 넣은 사진' : '';
  const say = note || (t ? by : w ? '아직 비어 있습니다.' : '아직 비어 있습니다. 채우려면 편집자 권한이 필요합니다.');
  $('edby').textContent = say; $('edby').hidden = !say;
  if (t) { $('ez').value = Math.log2(t.zoom); $('er').value = t.rot || 0; $('edate').value = t.date || ''; sharp(); }
  $('efit').hidden = $('eone').hidden = !w;
  for (const i of ['ez', 'er', 'edate', 'ememo']) $(i).disabled = !w;
  $('esave').hidden = !w; del.hidden = !w || !cells.has(E.r.c); $('emore').hidden = !w; $('emore').disabled = n >= MAX; $('eout').disabled = n < 2; $('efirst').disabled = !E.i;
  $('edtip').textContent = it_bad() ? '사진을 불러오지 못했습니다.' : (n > 1 ? `사진 ${n}장 중 ${E.i + 1}번째입니다. 다른 사진을 누르면 바뀝니다.` : '') + (w && n ? ' 사진을 끌어서 위치를 맞추세요.' : '');
  strip(); edraw();
}
const it_bad = () => { const i = now(); return i && i.bad && !i.bmp; };
function strip() {
  const s = $('strip'); s.hidden = E.items.length < 2;
  s.replaceChildren(...E.items.map((it, i) => {
    const b = el('button', { onclick: () => { E.i = i; form(); } }), c = el('canvas', { width: 112, height: 112 }); b.setAttribute('aria-pressed', i === E.i); b.setAttribute('aria-label', `${i + 1}번째 사진`);
    if (it.bmp) { const g = c.getContext('2d'), k = Math.max(112 / it.bmp.width, 112 / it.bmp.height); g.drawImage(it.bmp, 56 - it.bmp.width * k / 2, 56 - it.bmp.height * k / 2, it.bmp.width * k, it.bmp.height * k); }
    b.append(c); return b;
  }));
}
let EV = null;
function edraw() {
  if (!E || !ec.clientWidth) return; const d = devicePixelRatio || 1, w = ec.clientWidth, h = ec.clientHeight, r = E.r, it = now();
  if (ec.width !== w * d || ec.height !== h * d) { ec.width = w * d; ec.height = h * d; }
  EV = viewFor(r.mb, w, h, 24); eg.setTransform(1, 0, 0, 1, 0, 0); eg.fillStyle = C.sea; eg.fillRect(0, 0, ec.width, ec.height);
  eg.setTransform(d * EV.k, 0, 0, d * EV.k, -EV.x * EV.k * d, -EV.y * EV.k * d); eg.imageSmoothingQuality = 'high';
  if (it) {
    if (it.bmp) { eg.save(); eg.globalAlpha = .28; drawPhoto(eg, F(), it.t, it.bmp); eg.restore(); }
    drawCell(eg, r, E.items.map(x => x.t), (t, i) => E.items[i].bmp, 2 / EV.k);
  } else { eg.fillStyle = C.land; eg.fill(r.path, 'evenodd'); }
  eg.lineJoin = 'round'; eg.strokeStyle = '#fff'; eg.lineWidth = 2 / EV.k; eg.stroke(r.path);
}
const mine = () => T() && canEdit();
function setZoom(z) { const t = T(); t.zoom = Math.min(8, Math.max(.125, z)); $('ez').value = Math.log2(t.zoom); edraw(); }
function setRot(d) { T().rot = d > 180 ? d - 360 : d; $('er').value = T().rot; edraw(); }
gestures(ec, {
  move(dx, dy) {
    if (!mine()) return; const t = T(), f = F(), p = place(f, t, t.w, t.h), x = dx / EV.k / p.s, y = dy / EV.k / p.s, c = Math.cos(p.a), s = Math.sin(p.a);
    t.cx = p.cx - (x * c + y * s) / t.w; t.cy = p.cy - (-x * s + y * c) / t.h; const q = place(f, t, t.w, t.h); t.cx = q.cx; t.cy = q.cy; edraw();
  },
  scale(x, y, f) { if (mine()) setZoom(T().zoom * f); },
  tap(px, py) { if (!E || E.items.length < 2) return; const x = EV.x + px / EV.k, y = EV.y + py / EV.k, i = frames().findIndex(s => inBox(s.q, x, y)); if (i >= 0 && i !== E.i) { E.i = i; form(); } }
});
$('ez').oninput = e => { T().zoom = 2 ** e.target.value; edraw(); };
$('er').oninput = e => { T().rot = +e.target.value; edraw(); };
$('edate').onchange = e => { T().date = e.target.value; };
const fitTo = fn => () => { const t = T(); t.cx = t.cy = .5; setZoom(fn(F(), t)); };
$('efill').onclick = fitTo(fillZoom); $('ewhole').onclick = fitTo(wholeZoom); $('eturn').onclick = () => setRot(+T().rot + 90);
$('eout').onclick = () => { E.items.splice(E.i, 1); E.i = Math.min(E.i, E.items.length - 1); form('저장을 누르면 이 사진이 빠집니다.'); };
$('efirst').onclick = () => { const [x] = E.items.splice(E.i, 1); E.items.splice(--E.i, 0, x); form(); };
$('edpick').onclick = $('emore').onclick = () => $('fone').click(); $('eswap').onclick = () => $('fswap').click();
async function take(files, swap) {
  const me = E, fs = [...files].filter(isPic), room = swap ? 1 : MAX - me.items.length, bad = [], far = []; let got = 0;
  if (!fs.length) return toast('사진 파일이 없습니다.');
  $('esave').disabled = true;
  for (const f of fs.slice(0, room)) {
    $('edby').hidden = false; $('edby').textContent = '사진을 읽는 중';
    try {
      const p = await read(f), bmp = await createImageBitmap(p.full); if (E !== me) break;
      const it = { t: fresh1(p), p, bmp }; got++;
      if (swap) me.items[me.i] = it; else me.i = me.items.push(it) - 1;
      if (p.region && p.region !== me.r) far.push(label(p.region));
    } catch { bad.push(cannot(f)); }
  }
  $('esave').disabled = false; if (E !== me) return;
  const notes = [];
  if (far.length) notes.push(`촬영 위치가 ${[...new Set(far)].join(', ')}인 사진이 있습니다. ${me.r.n}에 넣는 것이 맞는지 확인하세요.`);
  if (fs.length > room) notes.push(`한 지역에는 ${MAX}장까지 넣을 수 있어 ${got}장만 넣었습니다.`);
  form(notes.concat(bad.slice(0, 1)).join(' '));
}
$('fone').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length && E) take(f, false); };
$('fswap').onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length && E && now()) take(f, true); };
$('esave').onclick = async () => {
  const me = E, b = $('esave'), memo = $('ememo').value.trim(), up = []; b.disabled = true; b.textContent = '저장하는 중'; $('edform').inert = true;
  try {
    const list = [];
    for (const it of me.items) { if (it.p) { const ids = await send(it.p, me.map); up.push(ids); list.push({ ...it.t, ...ids }); } else list.push({ ...it.t }); }
    // 편집하는 동안 다른 사람이 더하거나 뺀 사진을 덮어쓰지 않는다
    const live1 = me.map === cur && cells.has(me.r.c) ? items(me.r, cells.get(me.r.c)) : [], had = new Set(me.orig.map(t => t.photo)), has = new Set(live1.map(t => t.photo));
    const final = list.filter(t => !had.has(t.photo) || has.has(t.photo)).concat(live1.filter(t => !had.has(t.photo))).slice(0, MAX);
    if (!final.length) throw { gone: true };
    await putCell(me.map, me.r.c, pack(final, memo));
    const used = new Set(final.map(t => t.photo));
    for (const t of [...me.orig, ...list]) if (!used.has(t.photo)) await forget(t);
    flash(me.r.c); if (E === me) $('ed').close(); toast(`${me.r.n}에 사진 ${final.length}장을 저장했습니다.`);
  } catch (e) { for (const t of up) await forget(t); toast(e?.gone ? '다른 사람이 이 지역의 사진을 지웠습니다. 다시 열어 확인해 주세요.' : why(e)); }
  b.disabled = false; b.textContent = '저장'; $('edform').inert = false;
};
const del = sure('모두 지우기', '정말 모두 지우기', async () => {
  const me = E, c = cells.get(me.r.c); if (!c) return;
  try { await dropCell(me.map, me.r.c); $('ed').close(); for (const t of items(me.r, c)) await forget(t); toast(`${me.r.n}의 사진을 지웠습니다.`); } catch (e) { toast(why(e)); }
});
del.id = 'edel'; $('edel').replaceWith(del);
$('ed').addEventListener('close', () => { E = null; sel = null; redraw(); });
function flash(c) { fresh = c; clearTimeout(freshT); freshT = setTimeout(() => { fresh = null; redraw(); }, 1800); }

// ---------- shared maps ----------
$('nmform').onsubmit = async e => {
  e.preventDefault(); const name = $('nmin').value.trim(); if (!name) return; $('nmok').disabled = true;
  try {
    let id;
    if (live) { id = (await db.collection('maps').add({ name, by: uid || '', at: Date.now() })).id; if (!shared.some(m => m.id === id)) shared = [...shared, { id, name, by: uid || '' }]; }
    else { id = 't' + Date.now(); shared = [...shared, { id, name, by: '' }]; }
    $('nm').close(); openMap(id);
  } catch (err) { toast(why(err)); }
  $('nmok').disabled = false;
};

// ---------- save as image ----------
$('save').onclick = async () => {
  const b = $('save'); b.disabled = true; b.textContent = '이미지 만드는 중';
  try {
    const rs = inScope(), bb = boundsOf(rs), W = 2000, top = 190, H = Math.round(Math.min(3000, W * bb.h / bb.w)) + top;
    await Promise.all(rs.filter(r => cells.has(r.c)).flatMap(r => items(r, cells.get(r.c)).map(t => pic(t.thumb).done)));
    await document.fonts.load('400 96px "Black Han Sans"', mapName()).catch(() => {});
    const c = el('canvas', { width: W, height: H }), g = c.getContext('2d'), v = viewFor(bb, W, H - top, 60); v.y -= top / v.k;
    paint(g, v, W, H, 1, false);
    g.fillStyle = '#fff'; g.textAlign = 'left'; g.textBaseline = 'alphabetic'; g.font = '400 96px "Black Han Sans","Noto Sans KR",sans-serif'; g.fillText(mapName() + (scope ? ' ' + scope : ''), 60, 135, 1300);
    g.textAlign = 'right'; g.font = '700 56px "Noto Sans KR",sans-serif'; g.fillText(`${rs.filter(r => cells.has(r.c)).length} / ${rs.length}곳`, W - 60, 130);
    g.font = '400 22px "Noto Sans KR",sans-serif'; g.fillText('경계: 통계청 SGIS, vuski/admdongkor (CC BY 4.0)', W - 60, H - 24);
    const blob = await jpeg(c, .92), dl = await host?.use('downloads');
    if (dl) { await dl.save({ filename: '여행 사진 지도.jpg', data: blob }); toast('이미지를 저장했습니다.'); } else if (!window.claude) { const u = URL.createObjectURL(blob); el('a', { href: u, download: '여행 사진 지도.jpg' }).click(); setTimeout(() => URL.revokeObjectURL(u), 9000); } else toast('이 화면에서는 이미지를 저장할 수 없습니다.');
  } catch (e) { if (e?.code !== 'declined') toast('이미지를 저장하지 못했습니다. 다시 해 주세요.'); }
  b.textContent = '이미지로 저장'; b.disabled = !cells.size;
};

// ---------- wiring ----------
$('add').onclick = () => $('fmany').click(); $('addraw').onclick = () => $('fraw').click();
for (const i of ['fmany', 'fraw']) $(i).onchange = e => { const f = [...e.target.files]; e.target.value = ''; if (f.length) many(f); };
addEventListener('dragover', e => e.preventDefault());
addEventListener('drop', e => { e.preventDefault(); if (canEdit() && e.dataTransfer.files.length && !$('ed').open) many(e.dataTransfer.files); });
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('tray').addEventListener('close', () => { turn++; closeBatch(); });
$('tray').addEventListener('cancel', e => { if ($('rows').inert) e.preventDefault(); });
$('q').oninput = list;
$('zin').onclick = () => zoomAt(cv.clientWidth / 2, cv.clientHeight / 2, 1.6); $('zout').onclick = () => zoomAt(cv.clientWidth / 2, cv.clientHeight / 2, 1 / 1.6);
$('zfit').onclick = () => { scope = ''; fit(); };
new ResizeObserver(size).observe(cv); const er = new ResizeObserver(edraw); er.observe(ec);
const recolor = () => { colors(); redraw(); edraw(); };
new MutationObserver(recolor).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', recolor);

async function start(kept) {
  colors();
  try { R = (await (await fetch('regions.json')).json()).map(decode); } catch { $('wait').textContent = '지도를 불러오지 못했습니다. 페이지를 새로 열어 주세요.'; return; }
  R.forEach(r => byCode.set(r.c, r)); $('wait').hidden = true; size(); refresh(); banner('저장소에 연결하는 중입니다.');
  if (server) { banner(''); await server.login(); }
  const use = n => Promise.race([host?.use ? host.use(n).catch(() => null) : null, wait(20000).then(() => null)]);
  [db, assets, user] = await Promise.all([use('db'), use('assets'), use('user')]);
  uid = (await user?.id()) ?? null; live = !!db; ready = true;
  if (!live) { banner('체험 중입니다. 저장소에 연결되지 않아 페이지를 닫으면 사진이 사라집니다.'); return openMap('me'); }
  if (!assets) baseMsg = '보기 전용입니다. 사진을 넣으려면 편집자(Editor)로 초대받아야 합니다.';
  banner('');
  const go = kept?.map || server?.joined; openMap(go && go !== 'me' ? go : firstMap());
  db.collection('maps').onSnapshot(s => {
    shared = s.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (a.at || 0) - (b.at || 0));
    if (cur !== 'me' && !shared.some(m => m.id === cur)) { if (firstMap() !== cur && !s.metadata.fromCache) openMap(firstMap()); }
    else if (!uid && cur === 'none' && shared[0]) openMap(shared[0].id);
    maps(); who();
  }, () => banner('공동 지도 목록과 연결이 끊겼습니다. 페이지를 새로 열어 주세요.'));
}
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ map: cur }));
hot?.ready ? hot.ready(start) : start(hot?.data);
}
