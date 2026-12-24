'use strict';
// 깃허브 주소에서 쓰는 저장소 연결: 로그인, 기록(db), 사진 파일(assets), 이름(user)을 Supabase로 처리한다.
// config.js가 비어 있으면 아무것도 하지 않고, 앱은 체험 모드로 열린다.
(() => {
const cfg = window.MAP_CONFIG || {};
if (!cfg.url || !cfg.key || !window.supabase) return;
const sb = window.supabase.createClient(cfg.url, cfg.key);
const CACHE = 'travel-map-photos';
let me = null, home = null;           // 로그인한 사람, '내 지도'의 id

// ---------- 오류를 앱이 아는 코드로 ----------
const fail = (e, code) => Object.assign(new Error(e?.message || 'error'), { code });
function check({ data, error }) {
  if (!error) return data;
  const s = String(error.statusCode || error.status || ''), c = String(error.code || '');
  throw fail(error, s === '429' ? 'rate_limited' : c === '42501' || s === '403' || /row-level security/i.test(error.message) ? 'not_granted' : 'store_unavailable');
}

// ---------- 기록 ----------
const live = new Set();               // 지금 화면에서 보고 있는 목록들
const reload = kind => live.forEach(s => (!kind || s.kind === kind) && s.load());
function watch(kind, channel, fetchDocs, f) {
  let last = null, turn = 0, stopped = false, retry;
  const s = { kind, async load() {
    const t = ++turn; clearTimeout(retry);
    try {
      const docs = await fetchDocs(); if (stopped || t !== turn) return;
      const now = JSON.stringify(docs); if (now === last) return; last = now;
      f({ docs: docs.map(d => ({ id: d.id, exists: true, data: () => d.data, metadata: { fromCache: false } })), metadata: { fromCache: false } });
    } catch { if (!stopped && t === turn) retry = setTimeout(s.load, 5000); }
  } };
  live.add(s); s.load();
  // 실시간 알림은 연결된 뒤에도 준비에 몇 초가 걸리므로, 준비됐다는 신호가 오면 그사이 바뀐 것을 다시 읽는다
  const ch = channel(() => s.load()).on('system', {}, () => s.load()).subscribe(st => { if (st === 'SUBSCRIBED') s.load(); });   // 연결이 끊겼다 이어져도 다시 읽는다
  return () => { stopped = true; clearTimeout(retry); live.delete(s); sb.removeChannel(ch); };
}
addEventListener('online', () => reload());
document.addEventListener('visibilitychange', () => { if (!document.hidden) reload(); });
setInterval(() => { if (!document.hidden) reload(); }, 30000);      // 알림을 놓쳐도 30초 안에는 맞춘다
let nth = 0;
const cellsOf = map => ({
  doc: code => ({
    async set(data) { check(await sb.from('cells').upsert({ map_id: map, code, data, updated_at: new Date().toISOString() })); reload('cells'); },
    async delete() { check(await sb.from('cells').delete().eq('map_id', map).eq('code', code)); reload('cells'); }
  }),
  onSnapshot: f => watch('cells', on => sb.channel('cells-' + ++nth)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'cells', filter: 'map_id=eq.' + map }, on)
    .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'cells', filter: 'map_id=eq.' + map }, on)
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'cells' }, on),      // 삭제 알림에는 필터를 쓸 수 없다
    async () => check(await sb.from('cells').select('code,data').eq('map_id', map).order('code')).map(c => ({ id: c.code, data: c.data })), f)
});
const codes = new Map();
const mapList = {
  async add({ name }) { const id = check(await sb.rpc('create_map', { map_name: name })); reload('maps'); return { id }; },
  onSnapshot: f => watch('maps', on => sb.channel('maps-' + ++nth).on('postgres_changes', { event: '*', schema: 'public', table: 'maps' }, on),
    async () => check(await sb.from('maps').select('id,name,owner,code,created_at').eq('personal', false)).map(m => { codes.set(m.id, m.code); return { id: m.id, data: { name: m.name, by: m.owner, at: Date.parse(m.created_at) } }; }), f)
};
const db = {
  collection: p => p === 'maps' ? mapList : cellsOf(p.startsWith('maps/') ? p.split('/')[1] : home),
  doc: p => ({ async delete() { check(await sb.from('maps').delete().eq('id', p.split('/')[1])); reload('maps'); } })
};

// ---------- 사진 파일 ----------
const box = sb.storage.from('photos');
const cache = () => window.caches ? caches.open(CACHE).catch(() => null) : null;
const cacheKey = id => location.origin + '/photo-cache/' + encodeURIComponent(id);
const assets = {
  async upload(blob, { type }, map) {
    const id = `${!map || map === 'me' ? home : map}/${crypto.randomUUID()}.jpg`;
    check(await box.upload(id, blob, { contentType: type, cacheControl: '31536000' }));
    (await cache())?.put(cacheKey(id), new Response(blob)).catch(() => {});
    return { id };
  },
  async delete(id) { (await cache())?.delete(cacheKey(id)); check(await box.remove([id])); }
};
async function blob(id) {             // 한 번 받은 사진은 기기에 두어 전송량을 아낀다
  const c = await cache(), hit = await c?.match(cacheKey(id)); if (hit) return hit.blob();
  const b = check(await box.download(id)); c?.put(cacheKey(id), new Response(b)).catch(() => {}); return b;
}

// ---------- 이름 ----------
async function profiles(ids) {
  const { data } = await sb.from('profiles').select('id,name').in('id', ids.filter(i => /^[0-9a-f-]{36}$/.test(i)));
  return Object.fromEntries((data || []).map(p => [p.id, { name: p.name }]));
}

// ---------- 로그인 ----------
const h = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const WHY = {
  invalid_credentials: '이메일이나 비밀번호가 맞지 않습니다.', user_already_exists: '이미 가입한 이메일입니다. 로그인해 주세요.', email_exists: '이미 가입한 이메일입니다. 로그인해 주세요.',
  weak_password: '비밀번호가 너무 쉽습니다. 더 길게 정해 주세요.', signup_disabled: '새 가입을 막아 둔 지도입니다. 만든 사람에게 문의해 주세요.', email_address_invalid: '사용할 수 없는 이메일 주소입니다.', validation_failed: '이메일 주소를 확인해 주세요.',
  email_not_confirmed: '이메일 확인이 끝나지 않았습니다. 만든 사람은 Supabase에서 ‘Confirm email’을 꺼 주세요.', email_address_not_authorized: '이 주소로 확인 메일을 보낼 수 없습니다. 만든 사람은 Supabase에서 ‘Confirm email’을 꺼 주세요.',
  over_request_rate_limit: '요청이 많아 잠시 막혔습니다. 몇 분 뒤 다시 해 주세요.', over_email_send_rate_limit: '확인 메일을 너무 많이 보냈습니다. 만든 사람은 Supabase에서 ‘Confirm email’을 꺼 주세요.'
};
const DOWN = '서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요. 일주일쯤 쓰지 않으면 Supabase가 멈출 수 있는데, 만든 사람이 Supabase 화면에서 다시 켜면 사진은 그대로 있습니다.';
const SETUP = '서버 설정이 끝나지 않았습니다. setup.sql을 Supabase의 SQL Editor에서 실행했는지 확인해 주세요.';
const say = e => WHY[e?.code] || (e?.name === 'AuthRetryableFetchError' || /fetch|network|load failed/i.test(e?.message || '') ? DOWN : '로그인하지 못했습니다. 잠시 뒤 다시 해 주세요.');

function ask() {                      // 로그인이 끝날 때까지 열려 있는 창
  return new Promise(done => {
    let joining = false;
    const title = h('h2', { id: 'lgname' }), msg = h('p', { className: 'hint' }); msg.setAttribute('role', 'alert');
    const name = h('input', { type: 'text', maxLength: 20, autocomplete: 'nickname', placeholder: '지도에 보일 이름' });
    const mail = h('input', { type: 'email', required: true, autocomplete: 'email' }), pw = h('input', { type: 'password', required: true, minLength: 8 });
    const nameRow = h('label', {}, '이름', name), pwRow = h('label', {}, '비밀번호', pw), ok = h('button', { className: 'main' }), other = h('button', { type: 'button' });
    const invited = /^#join=/.test(location.hash) ? h('p', { className: 'hint', textContent: '공동 지도에 초대받으셨습니다. 로그인하거나 새로 가입하면 바로 들어갑니다.' }) : '';
    const form = h('form', { className: 'login' }, invited, nameRow, h('label', {}, '이메일', mail), pwRow, msg, h('div', { className: 'acts' }, ok, other));
    const d = h('dialog', { id: 'login' }, h('header', {}, title), form); d.setAttribute('aria-labelledby', 'lgname');
    const show = j => { joining = j; title.textContent = j ? '새로 가입하기' : '로그인'; ok.textContent = j ? '가입하기' : '로그인'; other.textContent = j ? '로그인으로 돌아가기' : '새로 가입하기'; nameRow.hidden = !j; name.required = j; pw.autocomplete = j ? 'new-password' : 'current-password'; pwRow.firstChild.textContent = j ? '비밀번호 (8자 이상)' : '비밀번호'; msg.textContent = ''; };
    other.onclick = () => show(!joining); show(false);
    d.addEventListener('cancel', e => e.preventDefault());
    form.onsubmit = async e => {
      e.preventDefault(); if (joining && !name.value.trim()) { msg.textContent = '이름을 적어 주세요.'; return; }
      ok.disabled = other.disabled = true; msg.textContent = '';
      const id = { email: mail.value.trim(), password: pw.value };
      const { data, error } = await (joining ? sb.auth.signUp({ ...id, options: { data: { name: name.value.trim() } } }) : sb.auth.signInWithPassword(id)).catch(error => ({ error }));
      ok.disabled = other.disabled = false;
      if (error) msg.textContent = say(error);
      else if (!data.session) msg.textContent = '확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.';
      else { d.close(); d.remove(); done(data.session); }
    };
    document.body.append(d); d.showModal();
  });
}
function stuck(text) {                // 다시 해 볼 수 있을 때까지 기다린다
  return new Promise(again => {
    const d = h('dialog', {}, h('h2', { textContent: '지도를 열지 못했습니다' }), h('p', { className: 'hint', textContent: text }), h('div', { className: 'acts' },
      h('button', { className: 'main', textContent: '다시 해 보기', onclick: () => { d.close(); d.remove(); again(); } }), h('button', { textContent: '로그아웃', onclick: logout })));
    d.addEventListener('cancel', e => e.preventDefault()); document.body.append(d); d.showModal();
  });
}
async function logout() { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); await window.caches?.delete(CACHE).catch(() => {}); location.reload(); }

async function login() {
  let session = (await sb.auth.getSession()).data.session || await ask();
  for (;;) {
    const { data, error } = await sb.rpc('ensure_me');
    if (data) { home = data; break; }
    if (error?.code === '28000' || error?.code === '23503' || /JWT/i.test(error?.message || '')) { await sb.auth.signOut({ scope: 'local' }).catch(() => {}); session = await ask(); continue; }   // 만료되었거나 지워진 계정
    await stuck(/fetch|network|load failed/i.test(error?.message || '') ? DOWN : error?.code === 'PGRST202' || error?.code === '42883' ? SETUP : DOWN);
  }
  me = session.user.id;
  const code = /^#join=([0-9a-f]{32})$/.exec(location.hash)?.[1];
  if (location.hash.startsWith('#join=')) {
    const { data } = code ? await sb.rpc('join_map', { invite: code }) : {};
    if (data) api.joined = data; else notice('초대 링크가 맞지 않거나 새 링크로 바뀌었습니다. 다시 받아 주세요.');
    history.replaceState(null, '', location.pathname + location.search);
  }
  const name = (await profiles([me]))[me]?.name || session.user.email;
  document.querySelector('aside .src').before(h('p', { className: 'account' }, h('span', { textContent: name + ' 님으로 로그인함' }), h('button', { textContent: '로그아웃', onclick: logout })));
  sb.auth.onAuthStateChange(ev => { if (ev === 'SIGNED_OUT') location.reload(); });
}
addEventListener('hashchange', () => { if (location.hash.startsWith('#join=')) location.reload(); });
const notice = t => { const d = h('dialog', {}, h('p', { textContent: t }), h('div', { className: 'acts' }, h('button', { className: 'main', textContent: '확인', onclick: () => d.remove() }))); document.body.append(d); d.showModal(); };

// ---------- 공동 지도의 초대와 구성원 ----------
const panels = new Map();
function panel(m, ui) {
  let p = panels.get(m.id);
  if (!p) { p = h('div', { className: 'people' }); panels.set(m.id, p); fill(p, m, ui); }
  return p;
}
async function fill(p, m, ui) {
  const mine = m.by === me, link = () => `${location.origin}${location.pathname}#join=${codes.get(m.id)}`;
  const { data } = await sb.from('members').select('user_id').eq('map_id', m.id), ids = (data || []).map(x => x.user_id), names = await profiles(ids);
  const who = id => names[id]?.name || '이름 없음';
  const out = id => async () => { const { error } = await sb.from('members').delete().eq('map_id', m.id).eq('user_id', id); if (error) return ui.toast('처리하지 못했습니다. 다시 해 주세요.'); panels.delete(m.id); if (id === me) { reload('maps'); ui.leave(); } else { ui.toast(`${who(id)} 님을 내보냈습니다. 초대 링크도 새로 만들어 주세요.`); panels.set(m.id, p); fill(p, m, ui); } };
  const copy = h('button', { textContent: '초대 링크 복사', onclick: async () => {
    try { await navigator.clipboard.writeText(link()); ui.toast('초대 링크를 복사했습니다. 함께할 사람에게만 보내세요.'); } catch { box.hidden = false; box.value = link(); box.select(); }
  } }), box = h('input', { readOnly: true, hidden: true }); box.setAttribute('aria-label', '초대 링크');
  p.replaceChildren(h('p', { textContent: '함께하는 사람: ' + ids.map(who).join(', ') }), h('div', { className: 'acts' }, copy,
    ...(mine ? [ui.sure('초대 링크 바꾸기', '예전 링크 막기', async () => { const { data } = await sb.rpc('renew_code', { map: m.id }); if (data) { codes.set(m.id, data); box.hidden = true; ui.toast('초대 링크를 새로 만들었습니다. 예전 링크로는 들어올 수 없습니다.'); } else ui.toast('바꾸지 못했습니다. 다시 해 주세요.'); }),
      ...ids.filter(i => i !== me).map(i => ui.sure(who(i) + ' 내보내기', '정말 내보내기', out(i)))] : [ui.sure('이 지도에서 나가기', '정말 나가기', out(me))])), box);
}

const api = window.mapServer = {
  joined: null, login, blob, panel,
  use: async n => ({ db, assets, user: { id: async () => me, profiles } })[n] || null
};
})();
