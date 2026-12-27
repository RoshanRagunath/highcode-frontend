// POST /api/contact: sends a message from the contact form on highcode.nl to the HighCode inbox.
//
// Pages Functions have no send_email binding, so this calls the Cloudflare Email Sending REST API.
// Set these in the Pages dashboard (Settings, Variables and Secrets) of the highcode-frontend project:
//   CF_ACCOUNT_ID     plaintext  the Cloudflare account id
//   EMAIL_API_TOKEN   secret     API token with the permission "Email Sending Write"
//   CONTACT_TO        plaintext  the inbox that receives the messages
//   CONTACT_FROM      plaintext  optional, defaults to website@highcode.nl (must be on a sending domain)

const MAX_MESSAGE = 5000;
const MAX_NAME = 120;
const MAX_EMAIL = 254;
const EMAIL_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/;

const TEXT = {
  nl: {
    title: 'Bericht verzonden',
    sent: 'Uw bericht is verzonden. U ontvangt per mail een reactie.',
    invalid: 'Vul uw bericht en een geldig e-mailadres in.',
    failed: 'Het verzenden is niet gelukt. Probeer het opnieuw of mail naar hello@highcode.nl.',
    back: 'Terug naar highcode.nl',
    home: '/',
  },
  en: {
    title: 'Message sent',
    sent: 'Your message has been sent. You will receive a reply by email.',
    invalid: 'Enter your message and a valid email address.',
    failed: 'Sending failed. Try again or email hello@highcode.nl.',
    back: 'Back to highcode.nl',
    home: '/en/',
  },
};

const oneLine = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const escapeHtml = (s) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function readFields(request) {
  const type = request.headers.get('content-type') || '';
  if (type.includes('application/json')) {
    const body = await request.json();
    return body && typeof body === 'object' ? body : {};
  }
  return Object.fromEntries(await request.formData());
}

export async function onRequestPost({ request, env }) {
  const wantsJson = (request.headers.get('accept') || '').includes('application/json');
  let lang = 'nl';

  // The page without JavaScript posts the form itself and gets a small page back.
  const reply = (status, key) => {
    const t = TEXT[lang];
    if (wantsJson) {
      return Response.json({ ok: status === 200, message: t[key] }, { status });
    }
    const page = `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>HighCode</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;font:400 18px/1.6 system-ui,sans-serif;color:#0b1b2b"><main style="max-width:480px;padding:24px"><p>${t[key]}</p><p><a href="${t.home}" style="color:#0b1b2b">${t.back}</a></p></main></body></html>`;
    return new Response(page, { status, headers: { 'content-type': 'text/html; charset=utf-8' } });
  };

  // Only the site's own form may post here.
  const origin = request.headers.get('origin');
  if (origin && new URL(origin).host !== new URL(request.url).host) {
    return reply(403, 'failed');
  }

  let fields;
  try {
    fields = await readFields(request);
  } catch {
    return reply(400, 'invalid');
  }
  if (fields.lang === 'en') lang = 'en';

  // A filled hidden field means a bot. Answer as if it worked and send nothing.
  if (oneLine(fields.website, 10)) return reply(200, 'sent');

  const message = String(fields.message ?? '').trim();
  const email = oneLine(fields.email, MAX_EMAIL + 1);
  const name = oneLine(fields.name, MAX_NAME);
  if (!message || message.length > MAX_MESSAGE || email.length > MAX_EMAIL || !EMAIL_RE.test(email)) {
    return reply(400, 'invalid');
  }

  if (!env.CF_ACCOUNT_ID || !env.EMAIL_API_TOKEN || !env.CONTACT_TO) {
    console.error('contact: CF_ACCOUNT_ID, EMAIL_API_TOKEN or CONTACT_TO is not set');
    return reply(503, 'failed');
  }

  const sender = name || email;
  const text = `Naam: ${name || '(niet ingevuld)'}\nE-mail: ${email}\nTaal: ${lang}\n\n${message}\n`;
  const html = `<p><b>Naam:</b> ${escapeHtml(name || '(niet ingevuld)')}<br><b>E-mail:</b> ${escapeHtml(email)}<br><b>Taal:</b> ${lang}</p><p style="white-space:pre-wrap">${escapeHtml(message)}</p>`;

  let res;
  try {
    res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`, {
      method: 'POST',
      headers: { authorization: `Bearer ${env.EMAIL_API_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: { address: env.CONTACT_FROM || 'website@highcode.nl', name: 'HighCode website' },
        to: env.CONTACT_TO,
        reply_to: email,
        subject: `Nieuw bericht via highcode.nl van ${sender}`,
        text,
        html,
      }),
    });
  } catch (err) {
    console.error('contact: request to the email API failed', err);
    return reply(502, 'failed');
  }

  const result = await res.json().catch(() => null);
  if (!res.ok || !result?.success) {
    // Log the API's own error codes, never the visitor's message.
    console.error('contact: email API answered', res.status, JSON.stringify(result?.errors ?? null));
    return reply(502, 'failed');
  }
  return reply(200, 'sent');
}

// Any other method.
export function onRequest() {
  return new Response('Method not allowed', { status: 405, headers: { allow: 'POST' } });
}
