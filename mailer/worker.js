// Sends Pull Up! emails from hello@pulluprhymes.com. Only the Railway API may call it (MAILER_KEY secret).
export default {
  async fetch(req, env) {
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/send') return new Response('Not found', { status: 404 });
    const key = req.headers.get('x-mailer-key') || '';
    if (!env.MAILER_KEY || key.length !== env.MAILER_KEY.length || !crypto.subtle.timingSafeEqual(new TextEncoder().encode(key), new TextEncoder().encode(env.MAILER_KEY)))
      return new Response('Unauthorized', { status: 401 });
    let m; try { m = await req.json(); } catch { return new Response('Bad JSON', { status: 400 }); }
    if (!m.to || !m.subject || !m.html) return new Response('Missing fields', { status: 400 });
    try {
      const r = await env.EMAIL.send({
        to: m.to, from: { email: 'hello@pulluprhymes.com', name: 'Pull Up!' },
        replyTo: m.replyTo || undefined, subject: m.subject, html: m.html, text: m.text || '',
      });
      return Response.json({ ok: true, id: r && r.messageId });
    } catch (e) {
      return Response.json({ ok: false, error: String(e && e.message || e) }, { status: 502 });
    }
  },
};
