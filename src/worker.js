// 워크숍 안내 페이지 + 버스 탑승 체크 API (Cloudflare Workers + D1)
const STAGES = ['busan', 'gaegeum', 'arte'];
const NAMES = ['나홍석','곽승우','최동석','이은택','이선영','주봉환','권혁민','기노귀','김민찬','장이구','임세원','최민석','이은숙','권나윤','배혜진','윤현주','김경희','이혜승','황미옥'];

const json = (obj, status = 200) =>
  new Response(JSON.stringify(obj), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

async function ensureTable(db) {
  await db.prepare(
    'CREATE TABLE IF NOT EXISTS checkin (stage TEXT NOT NULL, name TEXT NOT NULL, boarded INTEGER NOT NULL DEFAULT 0, updated TEXT, PRIMARY KEY (stage, name))'
  ).run();
}

async function state(db) {
  const st = { busan: [], gaegeum: [], arte: [] };
  const { results } = await db.prepare('SELECT stage, name FROM checkin WHERE boarded = 1 ORDER BY updated').all();
  for (const r of results) if (st[r.stage]) st[r.stage].push(r.name);
  return st;
}

async function checkin(url, env) {
  const db = env.DB;
  await ensureTable(db);
  const p = url.searchParams;
  if (p.get('action') === 'set') {
    const stage = p.get('stage'), name = p.get('name'), on = p.get('on') === '1' ? 1 : 0;
    if (!STAGES.includes(stage) || !NAMES.includes(name)) return json({ ok: false, error: 'bad request' }, 400);
    await db.prepare(
      "INSERT INTO checkin (stage, name, boarded, updated) VALUES (?1, ?2, ?3, datetime('now','+9 hours')) " +
      'ON CONFLICT(stage, name) DO UPDATE SET boarded = excluded.boarded, updated = excluded.updated'
    ).bind(stage, name, on).run();
  }
  return json({ ok: true, state: await state(db) });
}

const SCHED_KEYS = ['bus1','lunch1','ws1','room','bus2','arte','bus3','checkin','dinner','breakfast','ws2','checkout','lunch2'];

async function readSettings(db) {
  const { results } = await db.prepare('SELECT k, v FROM settings').all();
  const m = {}; for (const r of results) m[r.k] = r.v;
  const schedule = {};
  for (const k of SCHED_KEYS) if (m['sch_' + k]) schedule[k] = m['sch_' + k];
  let roadmap = [];
  try { roadmap = JSON.parse(m.roadmap || '[]'); } catch (e) { roadmap = []; }
  return { ok: true, passwords: { teum: m.pw_teum || '' }, schedule, notice: m.notice || '', report: m.report_md || '', roadmap };
}

async function settings(request, env) {
  const db = env.DB;
  await db.prepare('CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT)').run();
  if (request.method === 'POST') {
    if (!env.ADMIN_PIN) return json({ ok: false, error: '관리자 PIN이 설정되지 않았습니다.' }, 503);
    let body = {};
    try { body = await request.json(); } catch (e) { return json({ ok: false, error: '잘못된 요청입니다.' }, 400); }
    if (String(body.pin || '') !== String(env.ADMIN_PIN)) return json({ ok: false, error: '관리자 PIN이 일치하지 않습니다.' }, 403);
    const up = db.prepare('INSERT INTO settings (k, v) VALUES (?1, ?2) ON CONFLICT(k) DO UPDATE SET v = excluded.v');
    const ops = [];
    if ('teum' in body) ops.push(up.bind('pw_teum', String(body.teum || '').slice(0, 20)));
    if ('notice' in body) ops.push(up.bind('notice', String(body.notice || '').slice(0, 200)));
    if ('report' in body) ops.push(up.bind('report_md', String(body.report || '').slice(0, 200000)));
    if (Array.isArray(body.roadmap)) {
      const clean = body.roadmap.slice(0, 60).map(x => ({
        when: String(x.when || '').slice(0, 40), status: ['done', 'doing', 'plan'].includes(x.status) ? x.status : 'plan',
        title: String(x.title || '').slice(0, 100), desc: String(x.desc || '').slice(0, 600), owner: String(x.owner || '').slice(0, 60) }));
      ops.push(up.bind('roadmap', JSON.stringify(clean)));
    }
    if (body.schedule && typeof body.schedule === 'object') {
      for (const k of SCHED_KEYS) if (k in body.schedule) ops.push(up.bind('sch_' + k, String(body.schedule[k] || '').slice(0, 60)));
    }
    if (ops.length) await db.batch(ops);
  }
  return json(await readSettings(db));
}

function b64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function ensurePhotos(db) {
  await db.prepare('CREATE TABLE IF NOT EXISTS photos (id INTEGER PRIMARY KEY AUTOINCREMENT, caption TEXT, full BLOB, thumb BLOB, created TEXT)').run();
}

async function listPhotos(db) {
  const { results } = await db.prepare('SELECT id, caption FROM photos ORDER BY id').all();
  return results.map(r => ({ id: r.id, caption: r.caption || '' }));
}

async function photos(request, env, url) {
  const db = env.DB;
  await ensurePhotos(db);
  const path = url.pathname;
  if (path.startsWith('/api/photo/')) {
    const id = parseInt(path.split('/').pop(), 10);
    const col = url.searchParams.get('s') === 'f' ? 'full' : 'thumb';
    const row = await db.prepare(`SELECT ${col} AS img FROM photos WHERE id = ?1`).bind(id).first();
    if (!row || !row.img) return new Response('not found', { status: 404 });
    return new Response(new Uint8Array(row.img), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=31536000, immutable' } });
  }
  if (request.method === 'POST') {
    if (!env.ADMIN_PIN) return json({ ok: false, error: '관리자 PIN이 설정되지 않았습니다.' }, 503);
    let body = {};
    try { body = await request.json(); } catch (e) { return json({ ok: false, error: '잘못된 요청입니다.' }, 400); }
    if (String(body.pin || '') !== String(env.ADMIN_PIN)) return json({ ok: false, error: '관리자 PIN이 일치하지 않습니다.' }, 403);
    if (path === '/api/photos/update') {
      const id = parseInt(body.id, 10);
      if (body.del) await db.prepare('DELETE FROM photos WHERE id = ?1').bind(id).run();
      else await db.prepare('UPDATE photos SET caption = ?2 WHERE id = ?1').bind(id, String(body.caption || '').slice(0, 300)).run();
    } else {
      const full = b64ToBytes(body.full), thumb = b64ToBytes(body.thumb);
      if (!full.length || full.length > 1900000 || !thumb.length) return json({ ok: false, error: '사진 크기가 너무 큽니다.' }, 413);
      await db.prepare("INSERT INTO photos (caption, full, thumb, created) VALUES (?1, ?2, ?3, datetime('now','+9 hours'))")
        .bind(String(body.caption || '').slice(0, 300), full, thumb).run();
    }
  }
  return json({ ok: true, photos: await listPhotos(db) });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/photos' || url.pathname === '/api/photos/update' || url.pathname.startsWith('/api/photo/')) {
      try { return await photos(request, env, url); }
      catch (e) { return json({ ok: false, error: '서버 오류' }, 500); }
    }
    if (url.pathname === '/api/phones') {
      try {
        await env.DB.prepare('CREATE TABLE IF NOT EXISTS phones (name TEXT PRIMARY KEY, phone TEXT)').run();
        const { results } = await env.DB.prepare('SELECT name, phone FROM phones').all();
        const phones = {}; for (const r of results) phones[r.name] = r.phone;
        return json({ ok: true, phones });
      } catch (e) { return json({ ok: false, phones: {} }, 500); }
    }
    if (url.pathname === '/api/settings') {
      try { return await settings(request, env); }
      catch (e) { return json({ ok: false, error: '서버 오류' }, 500); }
    }
    if (url.pathname === '/api/checkin') {
      try { return await checkin(url, env); }
      catch (e) { return json({ ok: false, error: 'server error' }, 500); }
    }
    return env.ASSETS.fetch(request);
  },
};
