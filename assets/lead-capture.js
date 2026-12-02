(() => {
  'use strict';
  const panel = document.querySelector('#lead-panel');
  const plan = document.querySelector('#flywheel-diagnostic');
  const result = document.querySelector('#diagnostic-result');
  const form = document.querySelector('#flywheel-lead-form');
  if (!panel || !plan || !result || !form) return;

  function httpsUrl(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.origin);
      return url.protocol === 'https:' && !url.username && !url.password &&
        !url.search && !url.hash ? url.href : null;
    } catch { return null; }
  }

  const endpoint = httpsUrl(panel.dataset.endpoint);
  const privacy = httpsUrl(panel.dataset.privacyUrl);
  // The demo can never accept personal information or send requests.
  const demo = !endpoint && !privacy &&
    (/^the-authority-flywheel-[a-z0-9-]+-kellys-2000\.vercel\.app$/.test(location.hostname) ||
      ['localhost', '127.0.0.1'].includes(location.hostname)) &&
    new URLSearchParams(location.search).get('lead_capture_demo') === '1';
  if (!demo && !(endpoint && privacy)) return;

  if (demo) document.querySelector('#lead-demo').hidden = false;
  const link = document.querySelector('#lead-privacy');
  if (privacy) {
    link.href = privacy;
    link.hidden = false;
  }

  const status = document.querySelector('#lead-status');
  const button = form.querySelector('button[type="submit"]');
  let chosen;
  let sending = false;
  let completed = false;
  plan.addEventListener('change', () => {
    panel.hidden = true;
    chosen = null;
  });
  plan.addEventListener('submit', () => {
    if (result.hidden) return;
    const selected = new FormData(plan);
    chosen = { role: selected.get('role'), stage: selected.get('stage') };
    panel.hidden = false;
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!chosen || sending || completed) return;
    const input = new FormData(form);
    const email = String(input.get('email') || '').trim();
    if (!email || input.get('consent') !== 'on') return;
    if (demo) {
      if (email.toLowerCase() !== 'trial@example.com') {
        status.textContent = 'For this preview, use trial@example.com.';
        return;
      }
      status.textContent = 'Demo complete. No email was sent or stored.';
      form.reset();
      return;
    }
    sending = true;
    button.disabled = true;
    status.textContent = 'Saving your request…';
    const timeout = new AbortController();
    const timer = setTimeout(() => timeout.abort(), 8000);
    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
        signal: timeout.signal,
        body: JSON.stringify({ email, consent: true, website: String(input.get('website') || ''), ...chosen }),
      });
      if (!response.ok || (await response.json()).ok !== true) throw Error('Request not accepted');
      completed = true;
      form.reset();
      form.hidden = true;
      status.textContent = 'Thanks! Your request was saved.';
    } catch {
      status.textContent = 'Your request wasn’t saved. Try again in a moment. Your starting plan is still above.';
    } finally {
      clearTimeout(timer);
      sending = false;
      button.disabled = false;
    }
  });
})();