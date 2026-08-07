(() => {
  'use strict';
  const cfg = window.LANTERN_CONFIG;
  if (!cfg) return;

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const b64 = (value) => Uint8Array.from(atob(value), c => c.charCodeAt(0));
  const hex = (bytes) => Array.from(new Uint8Array(bytes)).map(b => b.toString(16).padStart(2, '0')).join('');

  async function sha256(text) {
    return hex(await crypto.subtle.digest('SHA-256', enc.encode(text)));
  }

  async function deriveKey(password) {
    const material = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey(
      { name: 'PBKDF2', salt: b64(cfg.salt), iterations: cfg.iterations, hash: 'SHA-256' },
      material,
      { name: 'AES-GCM', length: 256 },
      false,
      ['decrypt']
    );
  }

  async function decryptArchive(password) {
    const key = await deriveKey(password);
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(cfg.iv) }, key, b64(cfg.payload));
    return JSON.parse(dec.decode(plain));
  }

  const loginForm = document.getElementById('cis-login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = loginForm.querySelector('button');
      const message = document.getElementById('login-message');
      const username = document.getElementById('cis-user').value.trim().toLowerCase();
      const password = document.getElementById('cis-pass').value;
      button.disabled = true;
      button.textContent = 'Authenticating…';
      message.textContent = '';
      message.className = 'login-message';
      try {
        const userHash = await sha256(username);
        if (userHash !== cfg.userHash) throw new Error('denied');
        await decryptArchive(password);
        const expires = Date.now() + cfg.sessionMinutes * 60 * 1000;
        sessionStorage.setItem('cis_l5_session', JSON.stringify({ password, expires }));
        window.location.replace('lantern-5.html');
      } catch (_) {
        message.textContent = 'ACCESS DENIED — operator ID or access phrase rejected.';
        message.className = 'login-message error';
        button.disabled = false;
        button.textContent = 'Authenticate';
      }
    });
  }

  const root = document.getElementById('archive-root');
  if (root) {
    const logout = document.getElementById('cis-logout');
    const terminate = () => {
      sessionStorage.removeItem('cis_l5_session');
      window.location.replace('cis-login.html');
    };
    logout?.addEventListener('click', terminate);

    (async () => {
      try {
        const session = JSON.parse(sessionStorage.getItem('cis_l5_session') || 'null');
        if (!session || !session.password || Date.now() > session.expires) return terminate();
        const data = await decryptArchive(session.password);
        renderArchive(data);
      } catch (_) {
        terminate();
      }
    })();
  }

  function escapeHTML(value) {
    return String(value).replace(/[&<>'"]/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[ch]));
  }

  function renderArchive(data) {
    const facts = data.facts.map(([label, value]) => `<div class="archive-fact"><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`).join('');
    const sections = data.sections.map(section => `<article class="archive-card"><span class="redaction-code">L5-${String(section.title.length).padStart(3,'0')}</span><h2>${escapeHTML(section.title)}</h2><p>${escapeHTML(section.body)}</p></article>`).join('');
    const directives = data.directives.map(item => `<li>${escapeHTML(item)}</li>`).join('');
    root.innerHTML = `
      <section class="archive-classification"><span>${escapeHTML(data.classification)}</span><span>SESSION AUTHENTICATED</span></section>
      <section class="archive-title"><div><span class="terminal-label">DECLASSIFICATION: PROHIBITED</span><h1>${escapeHTML(data.archive)}</h1><p>${escapeHTML(data.notice)}</p></div><div class="l5-mark" aria-label="Lantern Five">L<span>5</span></div></section>
      <section class="archive-status"><span>FILE STATUS</span><strong>${escapeHTML(data.status)}</strong></section>
      <section class="archive-facts">${facts}</section>
      <section class="archive-grid">${sections}</section>
      <section class="directive-panel"><span class="terminal-label">STANDING DIRECTIVES</span><h2>Continuity restrictions</h2><ol>${directives}</ol></section>
      <footer class="archive-foot">CIS Continuity Archive · Concordia Node · Identity remains sealed</footer>`;
  }
})();
