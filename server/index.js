// Pull Up! community API: beat submissions, accounts, votes.
// Env: DATABASE_URL (Postgres), DATA_DIR (volume for audio, default ./data), ADMIN_KEY, ALLOWED_ORIGINS (comma list)
import express from 'express';
import multer from 'multer';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import QRCode from 'qrcode';

const PORT = process.env.PORT || 8080;
const DATA_DIR = process.env.DATA_DIR || './data';
const AUDIO_DIR = path.join(DATA_DIR, 'audio');
fs.mkdirSync(AUDIO_DIR, { recursive: true });
const COVER_DIR = path.join(DATA_DIR, 'covers');
fs.mkdirSync(COVER_DIR, { recursive: true });
const ADMIN_KEY = process.env.ADMIN_KEY || '';
const ADMINS = (process.env.ADMIN_EMAIL || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);   // comma list: each can log in and gets new-beat emails
const ADMIN_EMAIL = ADMINS.join(',');
const SITE = process.env.SITE_URL || 'https://pulluprhymes.com';
const MAILER_URL = process.env.MAILER_URL || '', MAILER_KEY = process.env.MAILER_KEY || '';
const ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://blake97190.github.io,http://localhost:8781').split(',').map(s => s.trim());
const GENRES = ['dancehall','reggae','hiphop','rap','trap','drill','rnb'];

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl: process.env.DATABASE_URL?.includes('railway.internal') ? false : (process.env.PGSSL === '1' ? { rejectUnauthorized: false } : false) });
const q = (text, params) => pool.query(text, params);

await q(`
CREATE TABLE IF NOT EXISTS users(
  id SERIAL PRIMARY KEY, username TEXT UNIQUE NOT NULL, pass TEXT NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY, user_id INT REFERENCES users(id) ON DELETE CASCADE, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS beats(
  id SERIAL PRIMARY KEY, title TEXT NOT NULL, genre TEXT NOT NULL, artist TEXT NOT NULL, real_name TEXT,
  instagram TEXT, link TEXT, buy_link TEXT, contact TEXT, bpm REAL NOT NULL, beat_offset REAL DEFAULT 0,
  file TEXT NOT NULL, mime TEXT, size INT, status TEXT DEFAULT 'pending', ip TEXT, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE IF EXISTS beats ADD COLUMN IF NOT EXISTS custom_genre TEXT;
ALTER TABLE IF EXISTS beats ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ;
ALTER TABLE IF EXISTS beats ADD COLUMN IF NOT EXISTS cover TEXT;
ALTER TABLE IF EXISTS beats ADD COLUMN IF NOT EXISTS cover_mime TEXT;
CREATE TABLE IF NOT EXISTS admin_links(token TEXT PRIMARY KEY, expires TIMESTAMPTZ NOT NULL, used BOOLEAN DEFAULT false);
CREATE TABLE IF NOT EXISTS admin_sessions(token TEXT PRIMARY KEY, expires TIMESTAMPTZ NOT NULL);
CREATE TABLE IF NOT EXISTS crowd(
  id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, mode TEXT NOT NULL, target INT NOT NULL,
  ends TIMESTAMPTZ, closed BOOLEAN DEFAULT false, created_at TIMESTAMPTZ DEFAULT now());
ALTER TABLE IF EXISTS crowd ADD COLUMN IF NOT EXISTS next TEXT;
CREATE TABLE IF NOT EXISTS crowd_votes(
  crowd_id TEXT REFERENCES crowd(id) ON DELETE CASCADE, voter TEXT NOT NULL, side SMALLINT NOT NULL, created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY(crowd_id, voter));
CREATE TABLE IF NOT EXISTS crowd_s(
  id TEXT PRIMARY KEY, key_hash TEXT NOT NULL, a TEXT NOT NULL, b TEXT NOT NULL, phase TEXT NOT NULL DEFAULT 'lobby', turn SMALLINT NOT NULL DEFAULT 0,
  seq INT NOT NULL DEFAULT 0, round SMALLINT NOT NULL DEFAULT 0, ends TIMESTAMPTZ, closed BOOLEAN DEFAULT false, info JSONB, created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS crowd_m(
  crowd_id TEXT REFERENCES crowd_s(id) ON DELETE CASCADE, voter TEXT NOT NULL, seen TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(crowd_id, voter));
CREATE TABLE IF NOT EXISTS crowd_a(
  crowd_id TEXT REFERENCES crowd_s(id) ON DELETE CASCADE, seq INT NOT NULL, voter TEXT NOT NULL, side SMALLINT NOT NULL, PRIMARY KEY(crowd_id, seq, voter));
CREATE TABLE IF NOT EXISTS votes(
  user_id INT REFERENCES users(id) ON DELETE CASCADE, beat_id INT REFERENCES beats(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT now(), PRIMARY KEY(user_id, beat_id));
`);

const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '50kb' }));
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && ORIGINS.includes(o)) { res.set('Access-Control-Allow-Origin', o); res.set('Vary', 'Origin'); }
  res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Admin-Key');
  res.set('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// tiny per-IP rate limiter
const hits = new Map();
const limit = (key, max, windowMs) => (req, res, next) => {
  const k = key + ':' + req.ip, now = Date.now();
  const h = (hits.get(k) || []).filter(t => now - t < windowMs);
  if (h.length >= max) return res.status(429).json({ error: 'Too many tries. Wait a bit and try again.' });
  h.push(now); hits.set(k, h); next();
};

const clean = (v, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const url = v => { const s = clean(v, 400); if (!s) return ''; const u = /^https?:\/\//i.test(s) ? s : 'https://' + s; try { const p = new URL(u); return (p.protocol === 'https:' || p.protocol === 'http:') ? p.href : ''; } catch { return ''; } };
const ig = v => { const s = clean(v, 120).replace(/^@/, ''); if (!s) return ''; if (/^https?:\/\//i.test(s)) return url(s); return /^[A-Za-z0-9._]{1,30}$/.test(s) ? 'https://instagram.com/' + s : ''; };

async function userFrom(req) {
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t) return null;
  const r = await q('SELECT u.id, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = $1', [t]);
  return r.rows[0] || null;
}
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
async function isAdmin(req) {
  if (ADMIN_KEY && req.headers['x-admin-key'] === ADMIN_KEY) return true;
  const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!t.startsWith('adm_')) return false;
  const r = await q('SELECT 1 FROM admin_sessions WHERE token=$1 AND expires > now()', [sha(t)]);
  return !!r.rows[0];
}
const H = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isEmail = v => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/.test(v || '');
async function sendMail(to, subject, html, text) {
  if (!MAILER_URL || !MAILER_KEY) { console.warn('mailer not configured'); return false; }
  try {
    const r = await fetch(MAILER_URL, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-mailer-key': MAILER_KEY }, body: JSON.stringify({ to, subject, html, text }) });
    if (!r.ok) console.error('mail failed', r.status, await r.text());
    return r.ok;
  } catch (e) { console.error('mail error', e); return false; }
}
const shell = (title, body) => `<!doctype html><html><body style="margin:0;background:#17100b;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#fff4e0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#261a11;border-radius:22px;border:2px solid #4a3222">
<tr><td style="padding:28px 26px 8px;text-align:center"><div style="font-size:34px;font-weight:900;color:#ffc93c;letter-spacing:1px">PULL UP!</div>
<div style="font-size:13px;color:#cbb59a;margin-top:4px">We bring the beat, you bring the flow.</div></td></tr>
<tr><td style="padding:10px 26px 28px;font-size:16px;line-height:1.55">${body}</td></tr></table>
<p style="font-size:12px;color:#8a7560;margin:16px 0 0">Pull Up! · <a href="${SITE}" style="color:#8a7560">pulluprhymes.com</a></p></td></tr></table></body></html>`;
const btn = (href, label, bg = '#ff4f7b', fg = '#ffffff') => `<a href="${href}" style="display:inline-block;background:${bg};color:${fg};text-decoration:none;font-weight:800;padding:14px 22px;border-radius:14px;margin:4px">${label}</a>`;

// email to the producer right after they submit (no link to click: keeps it out of spam folders)
const CONFIRM = {
  en: { subject: t => `🎧 We got your beat: ${t}`, title: 'Beat received',
    body: (t, a) => `<p style="font-size:22px;font-weight:800;margin:0 0 10px">Your beat is in, ${a}! 🔥</p>
<p><b>${t}</b> just landed in the Pull Up! inbox. We're listening to it now.</p>
<p>Once we approve it, it goes live in the game and rappers can start spitting on it. We'll email you the moment that happens.</p>
<p style="margin-top:18px">Keep cooking,<br>The Pull Up! crew</p>`,
    text: t => `Your beat "${t}" is in the Pull Up! inbox. Once we approve it, it goes live in the game, and we'll email you the moment that happens. Keep cooking! The Pull Up! crew` },
  fr: { subject: t => `🎧 On a bien reçu ton beat : ${t}`, title: 'Beat reçu',
    body: (t, a) => `<p style="font-size:22px;font-weight:800;margin:0 0 10px">Ton beat est arrivé, ${a} ! 🔥</p>
<p><b>${t}</b> vient d’arriver chez Pull Up!. On l’écoute en ce moment.</p>
<p>Dès qu’on le valide, il passe en ligne dans le jeu et les rappeurs peuvent poser dessus. On t’envoie un email à ce moment-là.</p>
<p style="margin-top:18px">Continue à produire,<br>L’équipe Pull Up!</p>`,
    text: t => `Ton beat "${t}" est bien arrivé chez Pull Up!. Dès qu'on le valide, il passe en ligne dans le jeu et on t'envoie un email. Continue à produire ! L'équipe Pull Up!` },
  es: { subject: t => `🎧 Recibimos tu beat: ${t}`, title: 'Beat recibido',
    body: (t, a) => `<p style="font-size:22px;font-weight:800;margin:0 0 10px">¡Tu beat ya está aquí, ${a}! 🔥</p>
<p><b>${t}</b> acaba de llegar a Pull Up!. Lo estamos escuchando.</p>
<p>En cuanto lo aprobemos, sale en el juego y los raperos podrán rapear sobre él. Te escribimos en ese momento.</p>
<p style="margin-top:18px">Sigue produciendo,<br>El equipo de Pull Up!</p>`,
    text: t => `Tu beat "${t}" ya llegó a Pull Up!. En cuanto lo aprobemos, sale en el juego y te escribimos. ¡Sigue produciendo! El equipo de Pull Up!` },
  pt: { subject: t => `🎧 Recebemos seu beat: ${t}`, title: 'Beat recebido',
    body: (t, a) => `<p style="font-size:22px;font-weight:800;margin:0 0 10px">Seu beat chegou, ${a}! 🔥</p>
<p><b>${t}</b> acabou de chegar no Pull Up!. Estamos ouvindo agora.</p>
<p>Assim que aprovarmos, ele entra no jogo e os rappers podem rimar nele. A gente te avisa por email na hora.</p>
<p style="margin-top:18px">Continue produzindo,<br>Equipe Pull Up!</p>`,
    text: t => `Seu beat "${t}" chegou no Pull Up!. Assim que aprovarmos, ele entra no jogo e a gente te avisa por email. Continue produzindo! Equipe Pull Up!` },
};

app.get('/api/health', (req, res) => res.json({ ok: true }));

// ---- accounts
app.post('/api/signup', limit('signup', 10, 3600e3), async (req, res) => {
  const username = clean(req.body?.username, 24), password = String(req.body?.password || '');
  if (!/^[A-Za-z0-9_.]{3,24}$/.test(username)) return res.status(400).json({ error: 'Username: 3 to 24 letters, numbers, _ or .' });
  if (password.length < 8) return res.status(400).json({ error: 'Password: at least 8 characters.' });
  try {
    const r = await q('INSERT INTO users(username, pass) VALUES($1,$2) RETURNING id, username', [username, await bcrypt.hash(password, 10)]);
    const token = crypto.randomBytes(24).toString('hex');
    await q('INSERT INTO sessions(token, user_id) VALUES($1,$2)', [token, r.rows[0].id]);
    res.json({ token, username: r.rows[0].username });
  } catch (e) {
    if (e.code === '23505') return res.status(409).json({ error: 'That username is taken.' });
    throw e;
  }
});
app.post('/api/login', limit('login', 20, 900e3), async (req, res) => {
  const username = clean(req.body?.username, 24), password = String(req.body?.password || '');
  const r = await q('SELECT id, username, pass FROM users WHERE lower(username) = lower($1)', [username]);
  if (!r.rows[0] || !(await bcrypt.compare(password, r.rows[0].pass))) return res.status(401).json({ error: 'Wrong username or password.' });
  const token = crypto.randomBytes(24).toString('hex');
  await q('INSERT INTO sessions(token, user_id) VALUES($1,$2)', [token, r.rows[0].id]);
  res.json({ token, username: r.rows[0].username });
});
app.get('/api/me', async (req, res) => { const u = await userFrom(req); u ? res.json(u) : res.status(401).json({ error: 'Not logged in.' }); });
app.post('/api/logout', async (req, res) => { const t = (req.headers.authorization || '').replace(/^Bearer\s+/i, ''); if (t) await q('DELETE FROM sessions WHERE token=$1', [t]); res.json({ ok: true }); });

// ---- beats
const IMG = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/webp': '.webp' };
const upload = multer({   // audio (required) + cover image (optional)
  storage: multer.diskStorage({
    destination: (req, f, cb) => cb(null, f.fieldname === 'cover' ? COVER_DIR : AUDIO_DIR),
    filename: (req, f, cb) => cb(null, crypto.randomBytes(12).toString('hex') + (f.fieldname === 'cover' ? IMG[f.mimetype] : (path.extname(f.originalname).toLowerCase().match(/^\.(mp3|wav|m4a|aac|ogg)$/) ? path.extname(f.originalname).toLowerCase() : '.mp3'))) }),
  limits: { fileSize: 25 * 1024 * 1024, files: 2 },
  fileFilter: (req, f, cb) => cb(null, f.fieldname === 'cover' ? !!IMG[f.mimetype] : f.fieldname === 'audio' && (/^audio\//.test(f.mimetype) || /\.(mp3|wav|m4a|aac|ogg)$/i.test(f.originalname))),
}).fields([{ name: 'audio', maxCount: 1 }, { name: 'cover', maxCount: 1 }]);
function realImage(file, mime) {   // the bytes must match the type, so nothing else is served as an image
  try { const fd = fs.openSync(file, 'r'), h = Buffer.alloc(12); fs.readSync(fd, h, 0, 12, 0); fs.closeSync(fd);
    return mime === 'image/png' ? h.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))
      : mime === 'image/jpeg' ? h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff
      : mime === 'image/webp' ? h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP' : false;
  } catch { return false; } }
const pub = (b, mine) => ({ id: b.id, title: b.title, genre: b.genre, genre_name: b.genre === 'custom' ? b.custom_genre : null, artist: b.artist, instagram: b.instagram, link: b.link, buy: b.buy_link,
  bpm: b.bpm, offset: b.beat_offset, votes: Number(b.votes || 0), voted: !!(mine && mine.has(b.id)), audio: `/api/beats/${b.id}/audio`, cover: b.cover ? `/api/beats/${b.id}/cover` : null, created: b.created_at });

app.post('/api/beats', limit('submit', 6, 3600e3), upload, async (req, res) => {
  const f = req.files?.audio?.[0]; let cv = req.files?.cover?.[0] || null; const drop = () => { if (f) fs.rm(f.path, () => {}); if (cv) fs.rm(cv.path, () => {}); };
  if (cv && (cv.size > 5 * 1024 * 1024 || !realImage(cv.path, cv.mimetype))) { drop(); return res.status(400).json({ error: 'Cover: a PNG, JPG or WebP image, up to 5 MB.' }); }
  if (!f) { drop(); return res.status(400).json({ error: 'Add an audio file (mp3, wav or m4a, up to 25 MB).' }); }
  const b = req.body || {};
  const title = clean(b.title, 80), artist = clean(b.artist, 60), genre = clean(b.genre, 20);
  const bpm = Number(b.bpm), offset = Math.max(0, Number(b.offset) || 0);
  if (!title || !artist) { drop(); return res.status(400).json({ error: 'Beat title and artist name are required.' }); }
  const customGenre = genre === 'custom' ? clean(b.custom_genre, 30).replace(/[<>&"]/g, '') : '';
  if (!GENRES.includes(genre) && !(genre === 'custom' && customGenre.length >= 2)) { drop(); return res.status(400).json({ error: 'Pick a music category, or type your own.' }); }
  if (!(bpm >= 50 && bpm <= 200)) { drop(); return res.status(400).json({ error: 'BPM should be between 50 and 200.' }); }
  if (b.rights !== 'yes') { drop(); return res.status(400).json({ error: 'Please confirm the beat is yours to share.' }); }
  if (!isEmail(clean(b.contact, 120))) { drop(); return res.status(400).json({ error: 'Add your email so we can tell you when your beat is live.' }); }
  const r = await q(`INSERT INTO beats(title, genre, artist, real_name, instagram, link, buy_link, contact, bpm, beat_offset, file, mime, size, ip, custom_genre, cover, cover_mime)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17) RETURNING id`,
    [title, genre, artist, clean(b.real_name, 80), ig(b.instagram), url(b.link), url(b.buy), clean(b.contact, 120), bpm, offset, path.basename(f.path), f.mimetype, f.size, req.ip, customGenre || null, cv ? path.basename(cv.path) : null, cv ? cv.mimetype : null]);
  res.json({ id: r.rows[0].id, status: 'pending' });
  const L = ({ fr: 'fr', es: 'es', pt: 'pt' })[clean(b.lang, 5)] || 'en', C = CONFIRM[L];
  sendMail(clean(b.contact, 120), C.subject(title), shell(C.title, C.body(H(title), H(artist))), C.text(title));
  if (ADMIN_EMAIL) sendMail(ADMINS, `New beat to review: ${title} by ${artist}`,
    shell('New beat', `<p style="font-size:20px;font-weight:800;margin:0 0 8px">New beat in the inbox 🎧</p>
<p><b>${H(title)}</b> by <b>${H(artist)}</b> · ${H(genre === 'custom' ? customGenre + ' (new category)' : genre)} · ${Math.round(bpm)} BPM</p>
<p style="text-align:center;margin:22px 0 6px">${btn(SITE + '/admin.html', 'Review it', '#ffc93c', '#17100b')}</p>`),
    `New beat to review: ${title} by ${artist}. Review it at ${SITE}/admin.html`);
});

// ---- contact / ideas form: emailed to the admins, nothing stored
const KINDS = { idea: 'Idea', feedback: 'Feedback', bug: 'Bug', beat: 'Beats', other: 'Other' };
app.post('/api/contact', limit('contact', 5, 3600e3), async (req, res) => {
  const b = req.body || {};
  if (b.website) return res.json({ ok: true });   // bots fill the hidden field
  const kind = KINDS[b.kind] ? b.kind : 'other', msg = String(b.message || '').trim().slice(0, 4000);
  const name = clean(b.name, 80), email = clean(b.email, 120);
  if (msg.length < 5) return res.status(400).json({ error: 'Write a few words first.' });
  if (email && !isEmail(email)) return res.status(400).json({ error: 'That email doesn’t look right.' });
  if (!ADMIN_EMAIL) return res.status(503).json({ error: 'Messages are off right now. Try again later.' });
  const ok = await sendMail(ADMINS, `Pull Up! ${KINDS[kind].toLowerCase()}: ${msg.replace(/\s+/g, ' ').slice(0, 60)}`,
    shell(KINDS[kind], `<p style="font-size:20px;font-weight:800;margin:0 0 8px">${H(KINDS[kind])} from the site</p>
<p style="white-space:pre-wrap;font-size:16px;line-height:1.5;background:#17100b;border-radius:14px;padding:14px">${H(msg)}</p>
<p style="color:#c9b49a">${name ? H(name) : 'No name'} · ${email ? `<a style="color:#ffc93c" href="mailto:${H(email)}">${H(email)}</a>` : 'no email'} · ${H(clean(b.lang, 5) || 'us')}</p>`),
    `${KINDS[kind]} from the site\n\n${msg}\n\n${name || 'No name'} · ${email || 'no email'}`);
  ok ? res.json({ ok: true }) : res.status(502).json({ error: 'Couldn’t send it. Try again in a moment.' });
});

app.get('/api/beats', async (req, res) => {
  const u = await userFrom(req);
  const g = clean(req.query.genre, 20);
  const r = await q(`SELECT b.*, (SELECT count(*) FROM votes v WHERE v.beat_id = b.id) AS votes FROM beats b
    WHERE b.status = 'approved' ${GENRES.includes(g) ? 'AND b.genre = $1' : ''} ORDER BY votes DESC, b.created_at DESC LIMIT 200`, GENRES.includes(g) ? [g] : []);
  let mine = null;
  if (u) mine = new Set((await q('SELECT beat_id FROM votes WHERE user_id=$1', [u.id])).rows.map(x => x.beat_id));
  res.json(r.rows.map(b => pub(b, mine)));
});

app.get('/api/beats/:id/cover', async (req, res) => {
  const r = await q('SELECT cover, cover_mime, status FROM beats WHERE id=$1', [Number(req.params.id) || 0]);
  const b = r.rows[0];
  if (!b || !b.cover || (b.status !== 'approved' && !(await isAdmin(req)))) return res.sendStatus(404);
  res.set({ 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Cross-Origin-Resource-Policy': 'cross-origin' });
  res.type(b.cover_mime); res.sendFile(path.resolve(COVER_DIR, b.cover));
});
app.get('/api/beats/:id/audio', async (req, res) => {
  const r = await q('SELECT file, mime, status FROM beats WHERE id=$1', [Number(req.params.id) || 0]);
  const b = r.rows[0];
  if (!b || (b.status !== 'approved' && !(await isAdmin(req)))) return res.sendStatus(404);
  res.set('Cache-Control', 'public, max-age=86400');
  res.type(b.mime || 'audio/mpeg');
  res.sendFile(path.resolve(AUDIO_DIR, b.file));
});

app.post('/api/beats/:id/vote', async (req, res) => {
  const u = await userFrom(req); if (!u) return res.status(401).json({ error: 'Log in to vote.' });
  const id = Number(req.params.id) || 0;
  const b = await q("SELECT id FROM beats WHERE id=$1 AND status='approved'", [id]);
  if (!b.rows[0]) return res.sendStatus(404);
  const del = await q('DELETE FROM votes WHERE user_id=$1 AND beat_id=$2', [u.id, id]);
  if (!del.rowCount) await q('INSERT INTO votes(user_id, beat_id) VALUES($1,$2)', [u.id, id]);
  const c = await q('SELECT count(*) FROM votes WHERE beat_id=$1', [id]);
  res.json({ voted: !del.rowCount, votes: Number(c.rows[0].count) });
});

// ---- admin login: a one-time link sent to ADMIN_EMAIL

/* ---------- crowd for battles: people scan one QR code before the beat, press PULL UP during each verse, then pick the winner ---------- */
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(5), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
const PHASES = ['lobby', 'turn', 'vote', 'result', 'end'];
const VOTE_SECS = 60;
const okVoter = v => /^[a-z0-9-]{16,64}$/i.test(v);
async function crowdState(id, voter) {
  const c = (await q('SELECT * FROM crowd_s WHERE id=$1', [id])).rows[0]; if (!c) return null;
  if (voter && okVoter(voter)) await q("UPDATE crowd_m SET seen=now() WHERE crowd_id=$1 AND voter=$2 AND seen < now() - interval '4 seconds'", [id, voter]);
  const crowd = (await q("SELECT count(*)::int n FROM crowd_m WHERE crowd_id=$1 AND seen > now() - interval '20 seconds'", [id])).rows[0].n;   // people with the page open right now
  const acts = (await q('SELECT side, count(*)::int n FROM crowd_a WHERE crowd_id=$1 AND seq=$2 GROUP BY side', [id, c.seq])).rows;
  let pulls = 0; const votes = [0, 0]; acts.forEach(r => { if (r.side < 0) pulls = r.n; else votes[r.side] = r.n; });
  const total = votes[0] + votes[1], now = Date.now(), ends = c.ends ? new Date(c.ends).getTime() : 0;
  const done = c.phase === 'vote' && (c.closed || (crowd > 0 && total >= crowd) || now >= ends);
  let me = null;
  if (voter && okVoter(voter)) {
    const j = (await q('SELECT 1 FROM crowd_m WHERE crowd_id=$1 AND voter=$2', [id, voter])).rowCount > 0;
    const a = (await q('SELECT side FROM crowd_a WHERE crowd_id=$1 AND seq=$2 AND voter=$3', [id, c.seq, voter])).rows[0];
    me = { joined: j, act: a ? a.side : null };
  }
  return { id: c.id, a: c.a, b: c.b, phase: c.phase, turn: c.turn, seq: c.seq, round: c.round, info: c.info || {},
    crowd, need: Math.floor(crowd / 2) + 1, pulls, votes, total,
    left: c.phase === 'vote' ? Math.max(0, Math.ceil((ends - now) / 1000)) : null, done,
    winner: done ? (votes[0] === votes[1] ? 'draw' : votes[0] > votes[1] ? 0 : 1) : null, me };
}
app.post('/api/crowd', limit('crowd', 40, 3600e3), async (req, res) => {
  const a = clean(req.body.a, 30) || 'Player A', b = clean(req.body.b, 30) || 'Player B';
  await q("DELETE FROM crowd_s WHERE created_at < now() - interval '2 days'");
  const key = crypto.randomBytes(18).toString('hex');
  for (let i = 0; i < 5; i++) {
    const id = newCode();
    try {
      await q('INSERT INTO crowd_s(id,key_hash,a,b) VALUES($1,$2,$3,$4)', [id, sha(key), a, b]);
      return res.json({ key, url: `${SITE}/vote?c=${id}`, ...(await crowdState(id)) });
    } catch (e) { if (e.code !== '23505') throw e; }
  }
  res.status(500).json({ error: 'Try again.' });
});
app.get('/api/crowd/:id', async (req, res) => {
  const s = await crowdState(clean(req.params.id, 8).toUpperCase(), clean(req.query.v, 64)); s ? res.json(s) : res.status(404).json({ error: 'This battle does not exist.' });
});
app.get('/api/crowd/:id/qr.svg', async (req, res) => {
  const id = clean(req.params.id, 8).toUpperCase(); if (!/^[A-Z2-9]{5}$/.test(id)) return res.sendStatus(404);
  const svg = await QRCode.toString(`${SITE}/vote?c=${id}`, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#120f0b', light: '#ffffff' } });
  res.set('Content-Type', 'image/svg+xml').set('Cache-Control', 'public, max-age=86400').send(svg);
});
// a phone joins the crowd (people around the speaker can join any time; the count is whoever has the page open)
app.post('/api/crowd/:id/join', limit('crowdjoin', 300, 600e3), async (req, res) => {
  const id = clean(req.params.id, 8).toUpperCase(), voter = clean(req.body.voter, 64);
  if (!okVoter(voter)) return res.status(400).json({ error: 'Bad request.' });
  if (!(await q('SELECT 1 FROM crowd_s WHERE id=$1', [id])).rowCount) return res.status(404).json({ error: 'This battle does not exist.' });
  await q('INSERT INTO crowd_m(crowd_id,voter) VALUES($1,$2) ON CONFLICT (crowd_id,voter) DO UPDATE SET seen=now()', [id, voter]);
  res.json(await crowdState(id, voter));
});
// side -1 = "pull up!" during a verse, 0/1 = vote for player A/B
app.post('/api/crowd/:id/act', limit('crowdact', 1200, 600e3), async (req, res) => {
  const id = clean(req.params.id, 8).toUpperCase(), voter = clean(req.body.voter, 64), side = Number(req.body.side), seq = Number(req.body.seq);
  if (!okVoter(voter) || ![-1, 0, 1].includes(side)) return res.status(400).json({ error: 'Bad request.' });
  const s = await crowdState(id); if (!s) return res.status(404).json({ error: 'This battle does not exist.' });
  if (Number.isFinite(seq) && seq !== s.seq) return res.status(409).json({ error: 'Too late.', ...(await crowdState(id, voter)) });
  if (side < 0 ? s.phase !== 'turn' : (s.phase !== 'vote' || s.done)) return res.status(409).json({ error: 'Too late.', ...(await crowdState(id, voter)) });
  await q('INSERT INTO crowd_m(crowd_id,voter) VALUES($1,$2) ON CONFLICT (crowd_id,voter) DO UPDATE SET seen=now()', [id, voter]);
  const r = await q('INSERT INTO crowd_a(crowd_id,seq,voter,side) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING', [id, s.seq, voter, side]);
  res.status(r.rowCount ? 200 : 409).json({ ...(await crowdState(id, voter)), ...(r.rowCount ? {} : { error: 'Already counted.' }) });
});
// the game on the laptop moves the crowd along: lobby -> turn (each verse, and again after each pull up) -> vote -> result -> end
app.post('/api/crowd/:id/host', async (req, res) => {
  const id = clean(req.params.id, 8).toUpperCase(), key = clean(req.body.key, 80), phase = String(req.body.phase || '');
  const c = (await q('SELECT key_hash FROM crowd_s WHERE id=$1', [id])).rows[0];
  if (!c || c.key_hash !== sha(key)) return res.status(403).json({ error: 'Not your battle.' });
  if (phase === 'close') await q('UPDATE crowd_s SET closed=true WHERE id=$1', [id]);
  else {
    if (!PHASES.includes(phase)) return res.status(400).json({ error: 'Bad phase.' });
    const turn = req.body.turn ? 1 : 0, round = Math.max(0, Math.min(9, Number(req.body.round) || 0));
    const info = req.body.info && typeof req.body.info === 'object' ? JSON.stringify(req.body.info).slice(0, 600) : '{}';
    const bump = phase === 'turn' || phase === 'vote';
    await q(`UPDATE crowd_s SET phase=$2, turn=$3, round=$4, info=$5::jsonb, closed=false, seq=seq+$6, ends=$7 WHERE id=$1`,
      [id, phase, turn, round, info, bump ? 1 : 0, phase === 'vote' ? new Date(Date.now() + VOTE_SECS * 1000) : null]);
  }
  res.json(await crowdState(id));
});

app.post('/api/admin/login', limit('adminlogin', 5, 900e3), async (req, res) => {
  const email = clean(req.body?.email, 120).toLowerCase();
  res.json({ ok: true }); // same answer whatever the email, so it can't be probed
  if (!ADMINS.includes(email)) return;
  const t = 'lnk_' + crypto.randomBytes(24).toString('hex');
  await q("INSERT INTO admin_links(token, expires) VALUES($1, now() + interval '20 minutes')", [sha(t)]);
  const link = `${SITE}/admin.html#login=${t}`;
  await sendMail(email, 'Your Pull Up! admin login link',
    shell('Admin login', `<p>Tap to open the beat inbox. The link works once, for 20 minutes.</p><p style="text-align:center;margin:22px 0">${btn(link, 'Open the beat inbox', '#ffc93c', '#17100b')}</p><p style="font-size:13px;color:#cbb59a">Didn’t ask for this? Ignore it, nothing happens.</p>`),
    `Open the Pull Up! beat inbox (works once, 20 minutes): ${link}`);
});
app.post('/api/admin/verify', limit('adminverify', 20, 900e3), async (req, res) => {
  const t = clean(req.body?.token, 100);
  const r = await q('UPDATE admin_links SET used=true WHERE token=$1 AND used=false AND expires > now() RETURNING token', [sha(t)]);
  if (!r.rows[0]) return res.status(401).json({ error: 'That link has expired or was already used. Ask for a new one.' });
  const s = 'adm_' + crypto.randomBytes(24).toString('hex');
  await q("INSERT INTO admin_sessions(token, expires) VALUES($1, now() + interval '30 days')", [sha(s)]);
  res.json({ token: s });
});
app.get('/api/admin/me', async (req, res) => res.json({ admin: await isAdmin(req) }));

// ---- admin (moderation)
app.get('/api/admin/beats', async (req, res) => {
  if (!(await isAdmin(req))) return res.sendStatus(401);
  const r = await q(`SELECT b.*, (SELECT count(*) FROM votes v WHERE v.beat_id=b.id) AS votes FROM beats b ORDER BY b.status='pending' DESC, b.created_at DESC LIMIT 300`);
  res.json(r.rows.map(b => ({ ...pub(b), status: b.status, real_name: b.real_name, contact: b.contact, size: b.size })));
});
app.post('/api/admin/beats/:id/:action(approve|reject)', async (req, res) => {
  if (!(await isAdmin(req))) return res.sendStatus(401);
  const id = Number(req.params.id) || 0, approve = req.params.action === 'approve';
  const r = await q('UPDATE beats SET status=$1 WHERE id=$2 RETURNING *', [approve ? 'approved' : 'rejected', id]);
  const b = r.rows[0]; if (!b) return res.sendStatus(404);
  let emailed = false;
  if (approve && !b.notified_at && isEmail(b.contact)) {
    const link = `${SITE}/#/beat/${b.id}`, share = encodeURIComponent(`My beat "${b.title}" is live on Pull Up! Come rap on it 🎤🔥`);
    emailed = await sendMail(b.contact, `🔥 ${b.title} is live on Pull Up!`,
      shell('Your beat is live', `<p style="font-size:26px;font-weight:900;margin:0 0 6px;color:#ffc93c">Big tune, ${H(b.artist)}! 🎉</p>
<p>Your beat <b>“${H(b.title)}”</b> just pulled up on <b>Pull Up!</b> Rappers and singers can now spit bars on it, vote for it${b.buy_link ? ' and buy it straight from you' : ''}.</p>
<p>The more votes it gets, the higher it climbs the community chart. So get your people on it 👇</p>
<p style="text-align:center;margin:22px 0 10px">${btn(link, '▶ Hear it on Pull Up!')}</p>
<p style="text-align:center;font-size:14px;color:#cbb59a;margin:0 0 6px">Share it everywhere:</p>
<p style="text-align:center;margin:0 0 14px">${btn('https://wa.me/?text=' + share + '%20' + encodeURIComponent(link), 'WhatsApp', '#20c77a', '#0b1a10')}${btn('https://twitter.com/intent/tweet?text=' + share + '&url=' + encodeURIComponent(link), 'X', '#fff4e0', '#17100b')}${btn('https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(link), 'Facebook', '#3b6bff')}</p>
<p style="font-size:14px;color:#cbb59a">Your link: <a href="${link}" style="color:#ffc93c">${link}</a><br>Drop it in your Instagram bio and stories so your fans can vote.</p>
<p>Keep cooking 🔥<br><b>The Pull Up! crew</b></p>`),
      `Big tune, ${b.artist}! Your beat "${b.title}" is live on Pull Up!\nHear it, vote and share: ${link}\nKeep cooking, the Pull Up! crew`);
    if (emailed) await q('UPDATE beats SET notified_at=now() WHERE id=$1', [b.id]);
  }
  res.json({ ok: true, emailed, hasEmail: isEmail(b.contact) });
});
app.patch('/api/admin/beats/:id', async (req, res) => {
  if (!(await isAdmin(req))) return res.sendStatus(401);
  const b = req.body || {}, id = Number(req.params.id) || 0;
  const bpm = Number(b.bpm), offset = Number(b.offset);
  if (!(bpm >= 50 && bpm <= 200) || !(offset >= 0 && offset < 600)) return res.status(400).json({ error: 'BPM 50-200 and a start time in seconds.' });
  const title = clean(b.title, 80), genre = clean(b.genre, 20);
  await q(`UPDATE beats SET bpm=$1, beat_offset=$2, title=COALESCE(NULLIF($3,''), title), genre=CASE WHEN $4 = ANY($5::text[]) THEN $4 ELSE genre END,
    custom_genre=CASE WHEN $4 = ANY($5::text[]) THEN NULL WHEN $7 <> '' THEN $7 ELSE custom_genre END WHERE id=$6`,
    [bpm, offset, title, genre, GENRES, id, clean(b.custom_genre, 30).replace(/[<>&"]/g, '')]);
  res.json({ ok: true });
});
app.delete('/api/admin/beats/:id', async (req, res) => {
  if (!(await isAdmin(req))) return res.sendStatus(401);
  const r = await q('DELETE FROM beats WHERE id=$1 RETURNING file, cover', [Number(req.params.id) || 0]);
  if (r.rows[0]) { fs.rm(path.resolve(AUDIO_DIR, r.rows[0].file), () => {}); if (r.rows[0].cover) fs.rm(path.resolve(COVER_DIR, r.rows[0].cover), () => {}); }
  res.json({ ok: true });
});

app.delete('/api/admin/users/:username', async (req, res) => {
  if (!(await isAdmin(req))) return res.sendStatus(401);
  const r = await q('DELETE FROM users WHERE lower(username) = lower($1) RETURNING username', [clean(req.params.username, 24)]);
  res.json({ deleted: r.rows.length });
});
app.use((err, req, res, next) => {
  if (err instanceof multer.MulterError) return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'File too big: 25 MB max for the beat, 5 MB for the cover.' : 'Upload failed.' });
  console.error(err); res.status(500).json({ error: 'Something went wrong. Try again.' });
});
app.listen(PORT, () => console.log('Pull Up API on', PORT));
