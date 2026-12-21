// Sends email through Resend (resend.com). Without RESEND_API_KEY and EMAIL_FROM the features that need email say so instead of
// pretending to send.
export const emailReady = () => !!(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function sendEmail(to: string[], subject: string, text: string, button?: { label: string; url: string }): Promise<boolean> {
  if (!emailReady() || !to.length) return false;
  const html = `<div style="font:16px/1.5 -apple-system,Segoe UI,sans-serif;color:#1d1d1f;max-width:560px">${text.split('\n').map((l) => `<p style="margin:0 0 10px">${esc(l)}</p>`).join('')}${button ? `<p style="margin:22px 0"><a href="${esc(button.url)}" style="background:#0071e3;color:#fff;text-decoration:none;padding:11px 20px;border-radius:980px">${esc(button.label)}</a></p>` : ''}</div>`;
  try {
    // One message per person, so members do not see each other's addresses.
    const sent = await Promise.all(to.map(async (address) => {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST', signal: AbortSignal.timeout(10_000),
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: process.env.EMAIL_FROM, to: address, subject: subject.replace(/[\r\n]+/g, ' ').slice(0, 200), html, text: button ? `${text}\n\n${button.label}: ${button.url}` : text }),
      });
      if (!r.ok) console.error('[email] refused with status', r.status);
      return r.ok;
    }));
    return sent.every(Boolean);
  } catch (e) {
    console.error('[email]', (e as Error).message);
    return false;
  }
}
