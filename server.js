/* =========================================================
   灵梦英语学习助手 LingMeng English · 本地学习服务器 v15.0
   零依赖（仅 Node.js 内置模块）：
   - 手机号验证码登录（演示环境验证码直接返回）
   - 用户学习数据同步（写队列 + 原子落盘）
   - 好友系统：搜索 / 申请 / 同意 / 删除
   - 社区动态：发帖 / 点赞 / 评论 / 删除
   - 排行榜：积分 / 战力 / 连续天数
   - 好友异步单挑：出题→双方作答→自动结算
   - 演示种子用户（demo:true，仅用于让社区/排行有内容）
   稳定性设计：
   - 端口占用自动避让（3000 → 3011）
   - 所有 JSON 写入先写临时文件再原子重命名
   - 每分钟清理过期验证码与登录态
   ========================================================= */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const zlib = require('zlib');
const os = require('os');
const { spawn } = require('child_process');
const speechEval = require('./speech-eval');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
/* 词池总量：启动时读取前端词库自动同步（原硬编码 600，词库扩容后会导致房间对战只出前 600 词） */
const WORD_POOL_SIZE = (() => {
  try {
    const t = fs.readFileSync(path.join(PUBLIC_DIR, 'words-data.js'), 'utf8');
    const n = (t.match(/\{w:"/g) || []).length;
    return n > 0 ? n : 600;
  } catch (e) { return 600; }
})();
const DATA_DIR = path.join(ROOT, 'data');
const USERS_FILE = path.join(DATA_DIR, 'users.json');
const FEED_FILE = path.join(DATA_DIR, 'feed.json');
const CHAL_FILE = path.join(DATA_DIR, 'challenges.json');
const PORT_PREFERRED = Number(process.env.PORT || 3000);
const OPEN_BROWSER = process.env.LM_NO_OPEN !== '1';
/* 本地双击 bat 启动（不注入 PORT）只监听 127.0.0.1；云端注入 PORT 时自动绑 0.0.0.0 供反向代理访问。
   LM_HOST 始终优先，可用于局域网访问或强制指定绑定地址。 */
const HOST = process.env.LM_HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const IS_PUBLIC = !!(process.env.PORT && HOST !== '127.0.0.1');
const SESS_FILE = path.join(DATA_DIR, 'sessions.json');
const VERSION = '18.0';

fs.mkdirSync(DATA_DIR, { recursive: true });

/* ---------------- tiny json stores ---------------- */
function loadJson(file, fallback) {
  try {
    const obj = JSON.parse(fs.readFileSync(file, 'utf8'));
    return obj && typeof obj === 'object' ? obj : fallback;
  } catch (e) { return fallback; }
}
const db = loadJson(USERS_FILE, {});          // phone -> {profile, state, friends?}
const feed = loadJson(FEED_FILE, { posts: [] });   // {posts:[...]}
const chals = loadJson(CHAL_FILE, { list: [] });   // {list:[...]}
const ROOMS = new Map();                      // 6位房号 -> 实时对战房间（内存态）

/* 串行写队列 + 原子写（每个文件独立队列） */
function makePersister(file, getter) {
  let chain = Promise.resolve();
  return () => {
    chain = chain.then(() => {
      const tmp = file + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(getter(), null, 1));
      fs.renameSync(tmp, file);
    }).catch(e => console.error('[db] 写入失败', file, e.message));
    return chain;
  };
}
const persistUsers = makePersister(USERS_FILE, () => db);
const persistFeed = makePersister(FEED_FILE, () => feed);
const persistChals = makePersister(CHAL_FILE, () => chals);

/* ---------------- 会话与验证码 ---------------- */
const CODE_TTL = 5 * 60 * 1000;
const RESEND_GAP = 60 * 1000;
const TOKEN_TTL = 30 * 24 * 3600 * 1000;
/* 会话落盘：重启服务器后已登录用户不会掉线 */
const sessions = new Map(
  Object.entries(loadJson(SESS_FILE, {}))
    .filter(([, s]) => s && typeof s.phone === 'string' && Number(s.exp) > Date.now())
    .map(([t, s]) => [t, { phone: s.phone, exp: Number(s.exp) }])
);
const pendingCodes = new Map();
const persistSessions = makePersister(SESS_FILE, () => Object.fromEntries(sessions));

const GC = setInterval(() => {
  const now = Date.now();
  let cleaned = false;
  for (const [t, s] of sessions) if (s.exp < now) { sessions.delete(t); cleaned = true; }
  for (const [p, c] of pendingCodes) if (c.exp + RESEND_GAP < now) pendingCodes.delete(p);
  if (cleaned) persistSessions();
}, 60 * 1000);
GC.unref();

/* ---------------- 工具 ---------------- */
function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readBody(req, limit) {
  limit = limit || 2 * 1024 * 1024;
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(new Error('请求体过大')); req.destroy(); return; } chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function readJson(req) {
  try { const raw = await readBody(req); return raw ? JSON.parse(raw) : {}; } catch (e) { return null; }
}
const okPhone = p => typeof p === 'string' && /^1[3-9]\d{9}$/.test(p);
function phoneFromToken(token) {
  if (!token) return null;
  const s = sessions.get(token);
  if (!s || s.exp < Date.now()) return null;
  return s.phone;
}

/* ---------------- 演示种子用户 ---------------- */
function ensureDemoUsers() {
  const seeds = [
    { phone: '15900000001', nick: '小橘', points: 386, rating: 1042, streak: 5, frame: 'hunter' },
    { phone: '15900000002', nick: 'Kevin', points: 298, rating: 1108, streak: 3, frame: 'starter' },
    { phone: '15900000003', nick: '山田Akira', points: 210, rating: 987, streak: 9, frame: 'dawn' },
    { phone: '15900000004', nick: '阿哲', points: 154, rating: 1016, streak: 2, frame: 'default' },
    { phone: '15900000005', nick: 'Luna', points: 96, rating: 955, streak: 4, frame: 'daily' }
  ];
  let changed = false;
  seeds.forEach(s => {
    if (db[s.phone]) return;
    db[s.phone] = {
      profile: { phone: s.phone, nick: s.nick, uid: uidFor(s.phone), joined: Date.now() - 86400000 * 12, demo: true },
      state: {
        points: s.points,
        days: lastNDays(s.streak),
        pk: { rating: s.rating, history: [] },
        stats: { questions: 40, correct: 30, listening: 3, pkPlayed: 6, pkWin: 3 },
        vocab: { book: 'cet4', known: { cet4: [], cet6: [], kao: [] }, unknown: { cet4: [], cet6: [], kao: [] } }
      },
      friends: []
    };
    changed = true;
  });
  if (changed) persistUsers();

  if (!feed.posts.length) {
    const t = Date.now();
    feed.posts = [
      { id: 'p1', phone: '15900000001', nick: '小橘', frame: 'hunter', ts: t - 3600000, likes: ['15900000002', '15900000004'],
        text: '今晚把生词本清完了，感觉阅读顺多了！',
        card: { words: 20, questions: 4, listening: 1, news: 1, pk: 1, points: 80 },
        comments: [{ phone: '15900000002', nick: 'Kevin', ts: t - 1800000, text: '稳！明天挑战生词复仇赛' }] },
      { id: 'p2', phone: '15900000003', nick: '山田Akira', frame: 'dawn', ts: t - 7200000, likes: ['15900000005'],
        text: '连续第 9 天打卡，听力从 0.8 倍速调回 1 倍了 🎧',
        card: { words: 20, questions: 0, listening: 1, news: 1, pk: 0, points: 45 },
        comments: [{ phone: '15900000005', nick: 'Luna', ts: t - 5400000, text: '太快了！跟读打分我还没上 80…' }] },
      { id: 'p3', phone: '15900000002', nick: 'Kevin', frame: 'starter', ts: t - 10800000, likes: ['15900000001', '15900000003', '15900000004'],
        text: '词汇量测试 4600，比上次涨了 400，攒积分换头像框！',
        card: { words: 20, questions: 8, listening: 0, news: 1, pk: 2, points: 110 },
        comments: [] }
    ];
    persistFeed();
  }
}
function lastNDays(n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const d = new Date(Date.now() - i * 86400000);
    out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return out;
}
function uidFor(phone) {
  return 'LM' + String(Math.abs(hashCode(phone)) % 10000).padStart(4, '0');
}
function hashCode(s) { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return h; }
ensureDemoUsers();

/* ---------------- 公共信息（排行榜/好友/动态展示） ---------------- */
function brief(phone) {
  const u = db[phone];
  if (!u) return null;
  const st = u.state || {};
  return {
    phone, nick: u.profile.nick, uid: u.profile.uid, frame: (st.frames && st.frames.length ? st.frames : ['default'])[0],
    points: st.points || 0, rating: (st.pk && st.pk.rating) || 1000,
    streak: streakOf(st), demo: !!u.profile.demo,
    hideFromMates: !!(st.settings && st.settings.hideFromMates)
  };
}
function streakOf(st) {
  const set = new Set(st.days || []);
  const d = new Date();
  const k = dt => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  if (!set.has(k(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (set.has(k(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

/* ---------------- API ---------------- */
/* 宽松限流：只兜住异常刷接口，正常学习与自动化测试不受影响 */
const rateHits = new Map();
function tooFast(req, route) {
  const ip = req.socket.remoteAddress || 'local';
  const bucket = route === '/api/send-code' ? 'code' : (route === '/api/speech/evaluate' ? 'speech' : 'api');
  const key = ip + '|' + bucket;
  const now = Date.now();
  const h = rateHits.get(key);
  /* 诵读PK 逐词评测一局就要 10 次调用，配音每段 1 次，60 次/分足够连打数局 */
  const cap = bucket === 'code' ? 30 : (bucket === 'speech' ? 60 : 900);
  if (!h || now > h.reset) { rateHits.set(key, { n: 1, reset: now + 60000 }); return false; }
  h.n++;
  return h.n > cap;
}

async function handleApi(req, res, url) {
  const route = url.pathname;
  const t0 = Date.now();
  if (tooFast(req, route)) return json(res, 429, { ok: false, msg: '请求过于频繁，请稍后再试' });
  try {
    if (route === '/api/health') {
      return json(res, 200, { ok: true, app: '灵梦英语学习助手 LingMeng English', version: VERSION, host: HOST, uptime: Math.round(process.uptime()), users: Object.keys(db).length, sessions: sessions.size, ts: Date.now() });
    }

    if (route === '/api/speech/status' && req.method === 'GET') {
      /* 只回传引擎状态，密钥永远不下发前端 */
      return json(res, 200, speechEval.status());
    }
    if (route === '/api/speech/evaluate' && req.method === 'POST') {
      let body = null;
      try { body = JSON.parse(await readBody(req, 4 * 1024 * 1024) || '{}'); } catch (e) {}
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      if (!phoneFromToken(body.token)) return json(res, 401, { ok: false, msg: '登录已过期' });
      const out = await speechEval.evaluate({ refText: body.refText, audioBase64: body.audio });
      console.log('[speech]', out.ok ? 'ok' : 'fallback', out.engine || (out.error || '').slice(0, 60));
      return json(res, out.ok ? 200 : 502, out);
    }

    if (route === '/api/send-code' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = String(body.phone || '').trim();
      if (!okPhone(phone)) return json(res, 400, { ok: false, msg: '手机号格式不正确' });
      const prev = pendingCodes.get(phone);
      if (prev && prev.nextAt > Date.now()) {
        return json(res, 429, { ok: false, msg: '发送太频繁，请稍后再试', wait: Math.ceil((prev.nextAt - Date.now()) / 1000) });
      }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      pendingCodes.set(phone, { code, exp: Date.now() + CODE_TTL, nextAt: Date.now() + RESEND_GAP });
      console.log('[code]', phone, '->', code);
      return json(res, 200, { ok: true, demo: true, code, ttlMin: 5 });
    }

    if (route === '/api/login' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = String(body.phone || '').trim();
      const code = String(body.code || '').trim();
      if (!okPhone(phone)) return json(res, 400, { ok: false, msg: '手机号格式不正确' });
      const p = pendingCodes.get(phone);
      if (!p) return json(res, 400, { ok: false, msg: '请先获取验证码' });
      if (Date.now() > p.exp) return json(res, 400, { ok: false, msg: '验证码已过期，请重新获取' });
      if (p.code !== code) return json(res, 400, { ok: false, msg: '验证码不正确' });
      pendingCodes.delete(phone);
      const isNew = !db[phone];
      if (isNew) db[phone] = { profile: { phone, nick: '词友' + phone.slice(-4), uid: uidFor(phone), joined: Date.now() }, state: null, friends: [] };
      if (db[phone].friends === undefined) db[phone].friends = [];
      persistUsers();
      const token = crypto.randomUUID();
      sessions.set(token, { phone, exp: Date.now() + TOKEN_TTL });
      persistSessions();
      console.log('[login]', phone, db[phone].profile.nick, isNew ? '(新用户)' : '(老用户)');
      return json(res, 200, { ok: true, token, isNew, uid: db[phone].profile.uid, nick: db[phone].profile.nick, state: db[phone].state });
    }

    if (route === '/api/sync' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期，请重新登录' });
      if (!body.state || typeof body.state !== 'object') return json(res, 400, { ok: false, msg: '数据格式错误' });
      if (JSON.stringify(body.state).length > 3 * 1024 * 1024) return json(res, 413, { ok: false, msg: '数据体积超出限制' });
      db[phone].state = body.state;
      if (body.state.user && body.state.user.nick) db[phone].profile.nick = body.state.user.nick;
      persistUsers();
      return json(res, 200, { ok: true, savedAt: Date.now() });
    }

    if (route === '/api/state' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期，请重新登录' });
      return json(res, 200, { ok: true, state: db[phone].state, nick: db[phone].profile.nick, uid: db[phone].profile.uid });
    }

    if (route === '/api/logout' && req.method === 'POST') {
      let body = {};
      try { body = JSON.parse(await readBody(req) || '{}'); } catch (e) {}
      if (body && body.token && sessions.delete(body.token)) persistSessions();
      return json(res, 200, { ok: true });
    }

    /* ============ 好友 ============ */
    if (route === '/api/friends' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const fr = db[phone].friends || [];
      const friends = fr.map(x => brief(x.phone)).filter(Boolean);
      const incoming = [], outgoing = [];
      for (const [p, u] of Object.entries(db)) {
        const fl = u.friends || [];
        if (fl.some(x => x.phone === phone && x.status === 'pending')) incoming.push({ phone: p, ...brief(p) });
        if (fl.some(x => x.phone === phone && x.status === 'pending') && !fr.some(x => x.phone === p)) outgoing.push({ phone: p, ...brief(p) });
      }
      return json(res, 200, { ok: true, friends, incoming, outgoing });
    }

    if (route === '/api/friends/search' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      const q = String(body.query || '').trim().toLowerCase();
      if (q.length < 2) return json(res, 400, { ok: false, msg: '请输入手机号或用户 ID（至少 2 位）' });
      const out = [];
      for (const [p, u] of Object.entries(db)) {
        if (p === phone) continue;
        const hit = p === q || (u.profile.uid || '').toLowerCase() === q || (u.profile.nick || '').toLowerCase().includes(q);
        if (hit) { const b = brief(p); if (b) out.push({ ...b, isFriend: (db[phone].friends || []).some(x => x.phone === p) }); }
        if (out.length >= 20) break;
      }
      return json(res, 200, { ok: true, results: out });
    }

    if (route === '/api/friends/request' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      const to = String(body.to || '').trim();
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      if (!db[to]) return json(res, 404, { ok: false, msg: '没有找到这位用户（需已注册）' });
      if (to === phone) return json(res, 400, { ok: false, msg: '不能加自己为好友' });
      if (!(db[phone].friends)) db[phone].friends = [];
      if (!(db[to].friends)) db[to].friends = [];
      if (db[to].friends.some(x => x.phone === phone)) return json(res, 200, { ok: true, msg: '你们已经是好友了' });
      if (db[to].profile.demo) {
        /* 演示用户：自动同意，方便单机体验好友流程 */
        db[to].friends.push({ phone, status: 'accepted' });
        db[phone].friends.push({ phone: to, status: 'accepted' });
        persistUsers();
        return json(res, 200, { ok: true, msg: '对方已同意（演示用户自动通过）' });
      }
      if (db[phone].friends.some(x => x.phone === to)) {
        const rel = db[phone].friends.find(x => x.phone === to);
        rel.status = 'accepted';
        const other = db[to].friends.find(x => x.phone === phone);
        if (other) other.status = 'accepted'; else db[to].friends.push({ phone, status: 'accepted' });
        persistUsers();
        return json(res, 200, { ok: true, msg: '对方也发过申请，已直接成为好友' });
      }
      db[to].friends.push({ phone, status: 'pending' });
      persistUsers();
      return json(res, 200, { ok: true, msg: '申请已发送，等待对方同意' });
    }

    if (route === '/api/friends/respond' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      const from = String(body.from || '').trim();
      const accept = body.accept !== false;
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const my = db[phone].friends || [];
      const rel = my.find(x => x.phone === from && x.status === 'pending');
      if (!rel) return json(res, 404, { ok: false, msg: '这条申请不存在或已处理' });
      if (accept) {
        rel.status = 'accepted';
        if (!db[from].friends) db[from].friends = [];
        if (!db[from].friends.some(x => x.phone === phone)) db[from].friends.push({ phone, status: 'accepted' });
      } else {
        my.splice(my.indexOf(rel), 1);
      }
      persistUsers();
      return json(res, 200, { ok: true, msg: accept ? '已同意好友申请' : '已拒绝' });
    }

    if (route === '/api/friends/remove' && req.method === 'POST') {
      const body = await readJson(req);
      const phone = phoneFromToken(body.token);
      const to = String(body.to || '').trim();
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      db[phone].friends = (db[phone].friends || []).filter(x => x.phone !== to);
      if (db[to]) db[to].friends = (db[to].friends || []).filter(x => x.phone !== phone);
      persistUsers();
      return json(res, 200, { ok: true, msg: '已删除好友' });
    }

    /* ============ 英语搭子匹配 ============ */
    if (route === '/api/mates' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const me = brief(phone);
      const myFr = (db[phone].friends || []).map(x => x.phone);
      const lg = x => Math.log10((x || 0) + 10);
      const mates = [];
      for (const [p, u] of Object.entries(db)) {
        if (p === phone) continue;
        if (myFr.includes(p)) continue;          /* 我这边已记录（好友/待处理） */
        if ((u.friends || []).some(x => x.phone === phone)) continue;  /* 对方那边已有我的申请，不重复推荐 */
        /* 隐私保护：用户关闭「被推荐」则不对他人展示 */
        if (u.state && u.state.settings && u.state.settings.hideFromMates) continue;
        /* 演示模式过滤：当前用户关闭演示模式时，不展示演示用户 */
        const myDemo = !!(db[phone] && db[phone].state && db[phone].state.settings && db[phone].state.settings.demoMode);
        if (!myDemo && u.profile.demo) continue;
        const b = brief(p);
        if (!b) continue;
        /* 契合度 = 水平相近 45% + 活跃相当 25% + 打卡习惯 20% + 活力 10% */
        const lvl = Math.max(0, 1 - Math.abs(b.rating - me.rating) / 800);
        const act = Math.max(0, 1 - Math.abs(lg(b.points) - lg(me.points)) / 1.6);
        const stk = Math.max(0, 1 - Math.abs(b.streak - me.streak) / 14);
        const liv = (b.streak > 0 ? 0.5 : 0) + (b.points > 30 ? 0.5 : 0);
        const score = Math.round((lvl * 0.45 + act * 0.25 + stk * 0.2 + liv * 0.1) * 100);
        const reasons = [];
        if (lvl >= 0.75) reasons.push('战力相近');
        if (act >= 0.75) reasons.push('活跃度相当');
        if (stk >= 0.75) reasons.push('打卡习惯合拍');
        if (b.streak >= 3) reasons.push('连续打卡 ' + b.streak + ' 天');
        mates.push({ ...b, score, reasons: reasons.slice(0, 2) });
      }
      mates.sort((a, b2) => b2.score - a.score);
      return json(res, 200, { ok: true, mates: mates.slice(0, 6) });
    }

    /* ============ 演示模式：确保演示用户存在 ============ */
    if (route === '/api/demo/ensure' && req.method === 'POST') {
      const phone = phoneFromToken((await readJson(req) || {}).token);
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      /* 确保 5 个演示用户存在（小橘/Kevin/山田/阿哲/Luna） */
      const demos = [
        { phone: '15900000001', nick: '小橘', demo: true },
        { phone: '15900000002', nick: 'Kevin', demo: true },
        { phone: '15900000003', nick: '山田', demo: true },
        { phone: '15900000004', nick: '阿哲', demo: true },
        { phone: '15900000005', nick: 'Luna', demo: true }
      ];
      let created = 0;
      for (const d of demos) {
        if (!db[d.phone]) {
          db[d.phone] = {
            profile: { nick: d.nick, uid: d.phone, demo: true },
            state: { points: 50 + Math.floor(Math.random() * 200), days: [], pk: { rating: 900 + Math.floor(Math.random() * 400), history: [] }, vocab: { known: {}, unknown: {} }, stats: { questions: 0, correct: 0 } },
            friends: []
          };
          created++;
        }
      }
      if (created) persistUsers();
      return json(res, 200, { ok: true, created });
    }

    /* ============ 系统反馈 ============ */
    if (route === '/api/feedback' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const fb = {
        id: 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        phone, nick: db[phone].profile.nick, type: body.type || 'bug',
        content: String(body.content || '').slice(0, 500),
        at: Date.now()
      };
      /* 追加到 feedback.json */
      let list = [];
      try { list = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'feedback.json'), 'utf8')); } catch (e) {}
      list.push(fb);
      const fbDir = path.join(ROOT, 'data');
      if (!fs.existsSync(fbDir)) fs.mkdirSync(fbDir, { recursive: true });
      fs.writeFileSync(path.join(fbDir, 'feedback.json'), JSON.stringify(list, null, 2), 'utf8');
      return json(res, 200, { ok: true });
    }

    /* ============ 社区动态 ============ */
    if (route === '/api/feed' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      const posts = feed.posts.slice(-50).reverse().map(p => ({
        ...p,
        liked: (p.likes || []).includes(phone),
        likeCount: (p.likes || []).length,
        mine: p.phone === phone
      }));
      return json(res, 200, { ok: true, posts, me: brief(phone) });
    }

    if (route === '/api/feed/post' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const text = String(body.text || '').slice(0, 140).trim();
      const card = body.card && typeof body.card === 'object' ? body.card : null;
      if (!text && !card) return json(res, 400, { ok: false, msg: '内容不能为空' });
      const post = {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        phone, nick: db[phone].profile.nick, frame: ((db[phone].state || {}).frames || ['default'])[0],
        ts: Date.now(), text, card, likes: [], comments: []
      };
      feed.posts.push(post);
      if (feed.posts.length > 300) feed.posts = feed.posts.slice(-300);
      persistFeed();
      return json(res, 200, { ok: true, id: post.id });
    }

    if (route === '/api/feed/like' && req.method === 'POST') {
      const body = await readJson(req);
      const phone = phoneFromToken(body.token);
      const id = String(body.id || '');
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      const p = feed.posts.find(x => x.id === id);
      if (!p) return json(res, 404, { ok: false, msg: '动态不存在' });
      p.likes = p.likes || [];
      const i = p.likes.indexOf(phone);
      if (i > -1) p.likes.splice(i, 1); else p.likes.push(phone);
      persistFeed();
      return json(res, 200, { ok: true, liked: i === -1, count: p.likes.length });
    }

    if (route === '/api/feed/comment' && req.method === 'POST') {
      const body = await readJson(req);
      const phone = phoneFromToken(body.token);
      const id = String(body.id || '');
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const text = String(body.text || '').slice(0, 100).trim();
      if (!text) return json(res, 400, { ok: false, msg: '评论不能为空' });
      const p = feed.posts.find(x => x.id === id);
      if (!p) return json(res, 404, { ok: false, msg: '动态不存在' });
      p.comments = p.comments || [];
      p.comments.push({ phone, nick: db[phone].profile.nick, ts: Date.now(), text });
      persistFeed();
      return json(res, 200, { ok: true, comment: p.comments[p.comments.length - 1] });
    }

    if (route === '/api/feed/delete' && req.method === 'POST') {
      const body = await readJson(req);
      const phone = phoneFromToken(body.token);
      const id = String(body.id || '');
      const p = feed.posts.find(x => x.id === id);
      if (!phone || !p || p.phone !== phone) return json(res, 403, { ok: false, msg: '只能删除自己的动态' });
      feed.posts = feed.posts.filter(x => x.id !== id);
      persistFeed();
      return json(res, 200, { ok: true });
    }

    /* ============ 排行榜 ============ */
    if (route === '/api/leaderboard' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      const myDemo = !!(db[phone] && db[phone].state && db[phone].state.settings && db[phone].state.settings.demoMode);
      const all = Object.keys(db).map(brief).filter(Boolean);
      /* 演示模式过滤：关闭时不展示演示用户 */
      const visible = myDemo ? all : all.filter(x => !x.demo);
      const mk = (key, dir) => visible.slice().sort((a, b) => dir * (b[key] - a[key])).slice(0, 20).map((x, i) => ({ rank: i + 1, ...x, me: x.phone === phone }));
      return json(res, 200, {
        ok: true,
        points: mk('points', 1), rating: mk('rating', 1), streak: mk('streak', 1),
        myRank: {
          points: mk('points', 1).findIndex(x => x.phone === phone) + 1,
          rating: mk('rating', 1).findIndex(x => x.phone === phone) + 1
        }
      });
    }

    /* ============ 好友异步单挑 ============ */
    if (route === '/api/challenge/create' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      const to = String(body.to || '').trim();
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      if (!db[to]) return json(res, 404, { ok: false, msg: '没有找到对方' });
      if (to === phone) return json(res, 400, { ok: false, msg: '不能挑战自己' });
      const chal = {
        id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        from: phone, to, seed: Math.floor(Math.random() * 1e9),
        created: Date.now(), status: 'pending',
        result: {}   // phone -> {score, right, avgSec}
      };
      chals.list.push(chal);
      if (chals.list.length > 200) chals.list = chals.list.slice(-200);
      persistChals();
      return json(res, 200, { ok: true, id: chal.id, qs: buildChallengeQuestions(chal.seed) });
    }

    if (route === '/api/challenge/list' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      const mine = chals.list.filter(c => c.from === phone || c.to === phone).slice(-30).reverse()
        .map(c => ({ id: c.id, from: c.from, to: c.to, status: c.status, created: c.created, result: c.result, qs: buildChallengeQuestions(c.seed), iAmChallenger: c.from === phone, opp: brief(c.from === phone ? c.to : c.from) }));
      return json(res, 200, { ok: true, challenges: mine });
    }

    if (route === '/api/challenge/submit' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      const id = String(body.id || '');
      const c = chals.list.find(x => x.id === id);
      if (!c) return json(res, 404, { ok: false, msg: '挑战不存在' });
      if (c.from !== phone && c.to !== phone) return json(res, 403, { ok: false, msg: '你不是这场挑战的参与者' });
      if (c.result[phone]) return json(res, 200, { ok: true, already: true, status: c.status, result: c.result });
      c.result[phone] = { score: Math.max(0, Math.min(150, Number(body.score) || 0)), right: Math.max(0, Math.min(10, Number(body.right) || 0)), avgSec: Math.max(0, Math.min(12, Number(body.avgSec) || 0)) };
      const demoSide = db[c.from] && db[c.from].profile.demo ? c.from : (db[c.to] && db[c.to].profile.demo ? c.to : null);
      if (demoSide && !c.result[demoSide]) {
        const st = db[demoSide].state || {};
        const rating = (st.pk && st.pk.rating) || 1000;
        c.result[demoSide] = simulateDemoResult(rating);
      }
      const need = [c.from, c.to].filter(p => !c.result[p]);
      c.status = need.length ? 'pending' : 'done';
      persistChals();
      return json(res, 200, { ok: true, status: c.status, result: c.result });
    }

    /* 挑战题目：由 seed 确定性生成（双方拿到同一套题） */
    function buildChallengeQuestions(seed) {
      const words = [];
      /* 从内置词书挑词：前端有完整词表，服务器只给题干词索引，客户端渲染 */
      let x = seed || 1;
      const rnd = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
      const pick = n => Array.from({ length: n }, () => Math.floor(rnd() * WORD_POOL_SIZE));   /* 与前端全词池同步，客户端按 i % all.length 兜底 */
      return pick(10);
    }

    /* ============ 实时对战房间 ============ */
    /* 内存态：房号 -> {code, host, guest, status, seed, startedAt, scores, seq, progress, events} */
    /* status: waiting(等人) -> live(进行中) -> done(已结算) */

    function roomPublic(r, phone) {
      if (!r) return null;
      const host = brief(r.host), guest = r.guest ? brief(r.guest) : null;
      const myScore = phone && r.scores[phone] ? r.scores[phone] : { score: 0, right: 0 };
      const oppPhone = phone === r.host ? r.guest : (phone === r.guest ? r.host : null);
      const oppScore = oppPhone && r.scores[oppPhone] ? r.scores[oppPhone] : { score: 0, right: 0 };
      return {
        code: r.code, status: r.status, mode: r.mode,
        createdAt: r.createdAt, startedAt: r.startedAt, finishedAt: r.finishedAt,
        host: host, guest: guest, iAmHost: phone === r.host,
        my: myScore, opp: oppScore,
        oppNick: oppPhone && db[oppPhone] ? db[oppPhone].profile.nick : null,
        qsIdx: r.seed ? buildChallengeQuestions(r.seed) : null,
        progress: r.progress || {},
        totalQ: 10
      };
    }

    if (route === '/api/room/create' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      const mode = ['classic', 'speed', 'revenge'].includes(body.mode) ? body.mode : 'classic';
      /* 生成不重复 6 位房号 */
      let code = '';
      for (let i = 0; i < 8; i++) {
        code = String(Math.floor(100000 + Math.random() * 900000));
        if (!ROOMS.has(code)) break;
        code = '';
      }
      if (!code) return json(res, 500, { ok: false, msg: '房号分配失败，请重试' });
      const room = {
        code, host: phone, guest: null, status: 'waiting', mode,
        seed: Math.floor(Math.random() * 1e9),
        createdAt: Date.now(), startedAt: null, finishedAt: null,
        scores: {}, progress: {},
        lastActive: Date.now()
      };
      ROOMS.set(code, room);
      cleanupRooms(false);
      console.log('[room] create', code, 'by', db[phone].profile.nick);
      return json(res, 200, { ok: true, code, room: roomPublic(room, phone) });
    }

    if (route === '/api/room/join' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      const code = String(body.code || '').trim();
      if (!phone || !db[phone]) return json(res, 401, { ok: false, msg: '登录已过期' });
      if (!/^\d{6}$/.test(code)) return json(res, 400, { ok: false, msg: '房号是 6 位数字' });
      const r = ROOMS.get(code);
      if (!r) return json(res, 404, { ok: false, msg: '房间不存在或已结束（房号有效期约 1 小时）' });
      if (r.status === 'done') return json(res, 400, { ok: false, msg: '这局已经结束，请创建新房间' });
      if (phone === r.host) return json(res, 200, { ok: true, code, room: roomPublic(r, phone) });   /* 房主回到自己房间 */
      if (r.guest && r.guest !== phone && r.status === 'live') return json(res, 409, { ok: false, msg: '房间已满（房主 + 1 位对手）' });
      /* 加入或重新加入 */
      r.guest = phone;
      r.lastActive = Date.now();
      if (r.status === 'waiting') {
        r.status = 'live';
        r.startedAt = Date.now();
        r.scores = {};
      }
      console.log('[room] join', code, 'by', db[phone].profile.nick);
      return json(res, 200, { ok: true, code, room: roomPublic(r, phone) });
    }

    if (route === '/api/room/status' && req.method === 'GET') {
      const phone = phoneFromToken(url.searchParams.get('token'));
      const code = String(url.searchParams.get('code') || '').trim();
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      const r = ROOMS.get(code);
      if (!r) return json(res, 404, { ok: false, msg: '房间不存在或已结束' });
      if (phone !== r.host && phone !== r.guest) return json(res, 403, { ok: false, msg: '你不在这个房间里' });
      r.lastActive = Date.now();
      return json(res, 200, { ok: true, room: roomPublic(r, phone) });
    }

    if (route === '/api/room/answer' && req.method === 'POST') {
      const body = await readJson(req);
      if (!body) return json(res, 400, { ok: false, msg: '请求格式错误' });
      const phone = phoneFromToken(body.token);
      const code = String(body.code || '').trim();
      const r = ROOMS.get(code);
      if (!r || !phone) return json(res, 404, { ok: false, msg: '房间不存在' });
      if (phone !== r.host && phone !== r.guest) return json(res, 403, { ok: false, msg: '你不在这个房间里' });
      if (r.status !== 'live') return json(res, 400, { ok: false, msg: '对局未开始或已结束' });
      const gain = Math.max(0, Math.min(150, Number(body.gain) || 0));
      r.scores[phone] = r.scores[phone] || { score: 0, right: 0 };
      r.scores[phone].score += gain;
      if (body.right) r.scores[phone].right += 1;
      r.progress[phone] = Number(body.qIndex) || 0;
      r.lastActive = Date.now();
      /* 双方都完成 10 题 → 结算 */
      const both = r.host && r.guest;
      const hostDone = (r.progress[r.host] || 0) >= 9;
      const guestDone = r.guest ? (r.progress[r.guest] || 0) >= 9 : false;
      const allDone = both && hostDone && guestDone;
      if (allDone) {
        r.status = 'done';
        r.finishedAt = Date.now();
      }
      const oppPhone = phone === r.host ? r.guest : r.host;
      const oppScore = (oppPhone && r.scores[oppPhone]) || { score: 0, right: 0 };
      return json(res, 200, { ok: true, status: r.status, allDone, my: r.scores[phone], opp: oppScore, oppNick: oppPhone && db[oppPhone] ? db[oppPhone].profile.nick : '对手' });
    }

    if (route === '/api/room/leave' && req.method === 'POST') {
      const body = await readJson(req);
      const phone = phoneFromToken(body.token);
      const code = String(body.code || '').trim();
      const r = ROOMS.get(code);
      if (!r || !phone) return json(res, 200, { ok: true });
      if (phone === r.host || phone === r.guest) {
        r.status = 'done';
        r.finishedAt = Date.now();
        console.log('[room] leave', code, phone);
      }
      return json(res, 200, { ok: true });
    }

    if (route === '/api/room/active' && req.method === 'GET') {
      /* 等人中的房间列表（可搜索前先看看有哪些局） */
      const phone = phoneFromToken(url.searchParams.get('token'));
      if (!phone) return json(res, 401, { ok: false, msg: '登录已过期' });
      cleanupRooms(false);
      const waiting = [];
      for (const [code, r] of ROOMS) {
        if (r.status === 'waiting' && r.host !== phone) {
          waiting.push({ code, host: brief(r.host), mode: r.mode, createdAt: r.createdAt });
        }
        if (waiting.length >= 20) break;
      }
      return json(res, 200, { ok: true, waiting });
    }

    /* 房间清理：结算完成 10 分钟后移除；等待中超过 1 小时移除 */
    function cleanupRooms(force) {
      const now = Date.now();
      for (const [code, r] of ROOMS) {
        const idle = now - (r.lastActive || r.createdAt);
        if (r.status === 'done' && idle > 10 * 60 * 1000) ROOMS.delete(code);
        else if (r.status !== 'done' && idle > 60 * 60 * 1000) ROOMS.delete(code);
        else if (force && r.status === 'done') ROOMS.delete(code);
      }
    }
    const ROOMS_GC = setInterval(() => cleanupRooms(false), 5 * 60 * 1000);
    ROOMS_GC.unref();

    return json(res, 404, { ok: false, msg: '接口不存在' });
  } catch (e) {
    console.error('[api-error]', route, e.message);
    return json(res, 500, { ok: false, msg: '服务器内部错误' });
  } finally {
    console.log('[api]', req.method, route, res.statusCode, (Date.now() - t0) + 'ms');
  }
}

function simulateDemoResult(rating) {
  const right = Math.max(1, Math.min(9, Math.round((rating - 800) / 60)));
  let score = 0;
  for (let i = 0; i < right; i++) score += 10 + Math.floor(Math.random() * 5);
  return { score, right, avgSec: Math.round((3 + Math.random() * 5) * 10) / 10 };
}

/* ---------------- 静态文件：ETag / 304 / gzip / HEAD ---------------- */
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.ico': 'image/x-icon'
};
/* 1.6MB 词库每次现压太浪费，按 ETag 缓存压缩结果（最多 8 份） */
const GZIP_CACHE = new Map();
function gzipped(etag, data, cb) {
  const hit = GZIP_CACHE.get(etag);
  if (hit) return cb(null, hit);
  zlib.gzip(data, { level: 6 }, (e, buf) => {
    if (e) return cb(e);
    GZIP_CACHE.set(etag, buf);
    if (GZIP_CACHE.size > 8) GZIP_CACHE.delete(GZIP_CACHE.keys().next().value);
    cb(null, buf);
  });
}
function notFound(res, req) {
  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
  res.end(req.method === 'HEAD' ? undefined : '404 Not Found');
}
function serveStatic(req, res, pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch (e) { res.writeHead(400); return res.end('Bad Request'); }
  if (rel === '/' || rel === '') rel = '/index.html';
  /* resolve + 边界校验：彻底挡住 ../ 穿越与 public-evil 之类的前缀绕过 */
  const file = path.resolve(PUBLIC_DIR, '.' + (rel.startsWith('/') ? rel : '/' + rel));
  if (file !== PUBLIC_DIR && !file.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403); return res.end('Forbidden');
  }
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return notFound(res, req);
    const ext = path.extname(file).toLowerCase();
    const type = MIME[ext] || 'application/octet-stream';
    const etag = '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"';
    const headers = {
      'Content-Type': type,
      /* 页面每次校验，词库等大资源可缓存 1 小时，刷新时 304 秒回 */
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600, must-revalidate',
      'ETag': etag,
      'Vary': 'Accept-Encoding',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin'
    };
    if (req.headers['if-none-match'] === etag) { res.writeHead(304, headers); return res.end(); }
    if (req.method === 'HEAD') { res.writeHead(200, headers); return res.end(); }
    fs.readFile(file, (err2, data) => {
      if (err2) return notFound(res, req);
      const compressible = /^(text\/|application\/(json|javascript))/.test(type);
      const wantsGzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (compressible && wantsGzip && data.length > 1024) {
        return gzipped(etag, data, (e, buf) => {
          if (e) { res.writeHead(200, headers); return res.end(data); }
          res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip' });
          res.end(buf);
        });
      }
      res.writeHead(200, headers);
      res.end(data);
    });
  });
}

/* ---------------- 启动 ---------------- */
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname.startsWith('/api/')) return handleApi(req, res, url);
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); return res.end(); }
  return serveStatic(req, res, url.pathname);
});
process.on('uncaughtException', e => console.error('[uncaught]', e.message));
process.on('unhandledRejection', e => console.error('[unhandled]', e));

let attempts = 0;
function listen(port) {
  const onError = err => {
    if (err.code === 'EADDRINUSE' && attempts < 12) { attempts++; console.log('[boot] 端口', port, '被占用，尝试', port + 1, '…'); listen(port + 1); }
    else { console.error('[boot] 启动失败:', err.message); process.exit(1); }
  };
  server.once('error', onError);
  server.listen(port, HOST, () => {
    server.removeListener('error', onError);
    /* 记录 PID，供「停止服务.bat」精确定位本服务，避免误杀其他 node 进程 */
    try {
      fs.mkdirSync(path.join(ROOT, '.temp'), { recursive: true });
      fs.writeFileSync(path.join(ROOT, '.temp', 'server.pid'), String(process.pid));
    } catch (e) {}
    const addr = 'http://localhost:' + port;
    console.log('');
    console.log('  灵梦英语学习助手 LingMeng English v' + VERSION + ' · 服务器已就绪');
    console.log('  打开地址:  ' + addr);
    console.log('  功能:  登录同步 / 频道化首页 / 全局搜索 / AI 伙伴对话 / 打卡 / 配音闯关');
    console.log('        好友 / 社区 / 排行榜 / 好友单挑 / 实时对战 / 情境配音 / 诵读PK');
    console.log('        v18 迭代工坊：8 轮真实提示词链 + 提示词优化对照 + 首次使用引导');
    console.log('  健康检查:  ' + addr + '/api/health');
    if (IS_PUBLIC) console.log('  公网演示: 已绑定 0.0.0.0 供反向代理访问 · 验证码公开显示，请勿使用真实手机号');
    if (HOST === '0.0.0.0') {
      const ips = [];
      for (const list of Object.values(os.networkInterfaces()))
        for (const i of list || []) if (i.family === 'IPv4' && !i.internal) ips.push(i.address);
      if (ips.length) {
        console.log('  同一 WiFi 下同学 / 手机可访问:');
        ips.forEach(ip => console.log('    http://' + ip + ':' + port));
        console.log('  注意: 局域网 HTTP 下浏览器会禁用麦克风，口语打分请用「手动录入」');
      }
    }
    console.log('  本窗口可最小化，关闭窗口即停止服务');
    const sp = speechEval.status();
    console.log('  语音评测:  ' + sp.engineLabel + ' · 情境配音 + 经典单段 + 诵读PK' + (sp.enabled ? '' : '（填 config/speech.local.json 可启用）'));
    console.log('  配音素材:  8 个原创剧情片段（58 句 / 多角色 / 可导入本地视频画面）+ 12 段经典素材');
    console.log('  v17 新增: 学段筛选 / 7 频道 / 本机搜索 / 每日速递 / 每日打卡 / 闯关地图 / 消息中心 / AI 伙伴对话');
    if (sp.enabled) console.log('  安全提醒: config/speech.local.json 含密钥，打包提交时务必排除');
    console.log('');
    if (OPEN_BROWSER && process.platform === 'win32') {
      try { spawn('cmd', ['/c', 'start', '', addr], { detached: true, stdio: 'ignore' }).unref(); } catch (e) {}
    }
  });
}
listen(PORT_PREFERRED);
