// Sends Pull Up! emails from info@pulluprhymes.com through IONOS SMTP. Only the Railway API may call it (MAILER_KEY secret).
// Secrets: MAILER_KEY, SMTP_PASS (the info@pulluprhymes.com mailbox password, set with `npx wrangler secret put SMTP_PASS`).
import { WorkerMailer } from 'worker-mailer';

const FROM = 'info@pulluprhymes.com';
export default {
  async fetch(req, env) {
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/send') return new Response('Not found', { status: 404 });
    const key = req.headers.get('x-mailer-key') || '';
    if (!env.MAILER_KEY || key.length !== env.MAILER_KEY.length || !crypto.subtle.timingSafeEqual(new TextEncoder().encode(key), new TextEncoder().encode(env.MAILER_KEY)))
      return new Response('Unauthorized', { status: 401 });
    if (!env.SMTP_PASS) return Response.json({ ok: false, error: 'SMTP_PASS secret is not set' }, { status: 503 });
    let m; try { m = await req.json(); } catch { return new Response('Bad JSON', { status: 400 }); }
    if (!m.to || !m.subject || !m.html) return new Response('Missing fields', { status: 400 });
    try {
      await WorkerMailer.send(
        { host: 'smtp.ionos.fr', port: 465, secure: true, authType: ['plain', 'login'], credentials: { username: FROM, password: env.SMTP_PASS }, name: 'pulluprhymes.com' },
        { from: { name: 'Pull Up!', email: FROM }, to: [].concat(m.to).map(email => ({ email })), reply: m.replyTo || undefined,
          subject: m.subject, html: m.html, text: m.text || '' });
      return Response.json({ ok: true });
    } catch (e) {
      return Response.json({ ok: false, error: String(e && e.message || e) }, { status: 502 });
    }
  },
};
