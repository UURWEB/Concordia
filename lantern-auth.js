(() => {
  'use strict';

  const cfg = window.LANTERN_CONFIG;
  if (!cfg) return;

  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const b64 = (value) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  const hex = (bytes) => Array.from(new Uint8Array(bytes)).map((b) => b.toString(16).padStart(2, '0')).join('');
  const escapeHTML = (value) => String(value ?? '').replace(/[&<>'"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[ch]));
  const sessionKey = 'cis_l5_session';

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

  function terminateSession() {
    sessionStorage.removeItem(sessionKey);
    window.location.replace('cis-login.html');
  }

  function setupLogin() {
    const form = document.getElementById('cis-login-form');
    if (!form) return;

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const button = form.querySelector('button[type="submit"]');
      const message = document.getElementById('login-message');
      const username = document.getElementById('cis-user').value.trim().toLowerCase();
      const password = document.getElementById('cis-pass').value;

      button.disabled = true;
      button.querySelector('span').textContent = 'Authenticating…';
      message.textContent = 'Verifying operator clearance and decrypting archive key…';
      message.className = 'login-message';

      try {
        if (!window.crypto?.subtle) throw new Error('unsupported');
        const userHash = await sha256(username);
        if (userHash !== cfg.userHash) throw new Error('denied');
        await decryptArchive(password);
        const expires = Date.now() + cfg.sessionMinutes * 60 * 1000;
        sessionStorage.setItem(sessionKey, JSON.stringify({ password, expires }));
        message.textContent = 'ACCESS ACCEPTED — opening Lantern Five archive.';
        message.className = 'login-message success';
        setTimeout(() => window.location.replace('lantern-5.html'), 350);
      } catch (error) {
        message.textContent = error.message === 'unsupported'
          ? 'SECURE CONTEXT REQUIRED — publish the files through GitHub Pages before testing.'
          : 'ACCESS DENIED — operator ID or access phrase rejected.';
        message.className = 'login-message error';
        button.disabled = false;
        button.querySelector('span').textContent = 'Authenticate';
      }
    });
  }

  function setupArchive() {
    const root = document.getElementById('archive-root');
    if (!root) return;

    document.getElementById('cis-logout')?.addEventListener('click', terminateSession);

    (async () => {
      try {
        const session = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
        if (!session?.password || Date.now() > session.expires) return terminateSession();
        const data = await decryptArchive(session.password);
        startArchive(root, data, session.expires);
      } catch (_) {
        terminateSession();
      }
    })();
  }

  function startArchive(root, data, expires) {
    const state = { active: 'dashboard', data, expires, activityTick: 0 };
    const navItems = [
      ['dashboard', '⌁', 'Command overview'],
      ['presidency', '◈', 'Presidential file'],
      ['lineage', '⟲', 'CIS–NCN lineage'],
      ['dossiers', '▤', 'Encrypted dossiers'],
      ['intelligence', '⌖', 'Intelligence desk'],
      ['directives', '§', 'Standing directives'],
      ['terminal', '›_', 'Command terminal']
    ];

    const nav = document.getElementById('l5-nav');
    nav.innerHTML = navItems.map(([id, icon, label]) => `<button type="button" data-view="${id}"><span>${icon}</span>${label}</button>`).join('');
    document.getElementById('l5-build').textContent = data.build;

    const sidebar = document.getElementById('l5-sidebar');
    const menu = document.getElementById('l5-menu');
    menu?.addEventListener('click', () => {
      const open = sidebar.classList.toggle('open');
      menu.setAttribute('aria-expanded', String(open));
    });

    nav.addEventListener('click', (event) => {
      const button = event.target.closest('[data-view]');
      if (!button) return;
      showView(button.dataset.view);
      sidebar.classList.remove('open');
      menu?.setAttribute('aria-expanded', 'false');
    });

    function showView(view) {
      state.active = view;
      nav.querySelectorAll('button').forEach((button) => button.classList.toggle('active', button.dataset.view === view));
      const renderers = {
        dashboard: renderDashboard,
        presidency: renderPresidency,
        lineage: renderLineage,
        dossiers: renderDossiers,
        intelligence: renderIntelligence,
        directives: renderDirectives,
        terminal: renderTerminal
      };
      root.innerHTML = renderers[view](data);
      root.focus({ preventScroll: true });
      bindViewActions(view);
    }

    function bindViewActions(view) {
      if (view === 'dashboard') {
        document.querySelectorAll('[data-open-file]').forEach((button) => button.addEventListener('click', () => openDossier(button.dataset.openFile)));
      }
      if (view === 'dossiers') {
        document.querySelectorAll('[data-dossier]').forEach((card) => card.addEventListener('click', () => openDossier(card.dataset.dossier)));
      }
      if (view === 'terminal') setupTerminal(data);
      const notes = document.getElementById('l5-local-notes');
      if (notes) {
        notes.value = localStorage.getItem('l5_operator_notes') || '';
        let timeout;
        notes.addEventListener('input', () => {
          clearTimeout(timeout);
          timeout = setTimeout(() => {
            localStorage.setItem('l5_operator_notes', notes.value);
            const status = document.getElementById('l5-note-status');
            if (status) status.textContent = `SAVED LOCALLY · ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
          }, 250);
        });
      }
    }

    function openDossier(id) {
      const dossier = data.dossiers.find((item) => item.id === id);
      if (!dossier) return;
      const modal = document.getElementById('l5-modal');
      document.getElementById('l5-modal-class').textContent = dossier.classification;
      document.getElementById('l5-modal-title').textContent = dossier.title;
      document.getElementById('l5-modal-body').innerHTML = `
        <span class="l5-doc-stamp">${escapeHTML(dossier.stamp)}</span>
        <div class="l5-doc-meta">
          <div><span>FILE NUMBER</span><strong>${escapeHTML(dossier.id)}</strong></div>
          <div><span>ORIGIN</span><strong>${escapeHTML(dossier.origin)}</strong></div>
          <div><span>STATUS</span><strong>${escapeHTML(dossier.status)}</strong></div>
        </div>
        ${dossier.sections.map((section) => `<h3>${escapeHTML(section.heading)}</h3><p>${escapeHTML(section.body)}</p>`).join('')}
      `;
      modal.hidden = false;
      document.body.style.overflow = 'hidden';
      modal.querySelector('button[data-close-modal]')?.focus();
    }

    function closeModal() {
      const modal = document.getElementById('l5-modal');
      modal.hidden = true;
      document.body.style.overflow = '';
    }

    document.getElementById('l5-modal')?.addEventListener('click', (event) => {
      if (event.target.closest('[data-close-modal]')) closeModal();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeModal();
    });

    const clock = document.getElementById('l5-session-clock');
    const updateClock = () => {
      const remaining = expires - Date.now();
      if (remaining <= 0) return terminateSession();
      const total = Math.floor(remaining / 1000);
      const minutes = String(Math.floor(total / 60)).padStart(2, '0');
      const seconds = String(total % 60).padStart(2, '0');
      clock.textContent = `SESSION ${minutes}:${seconds}`;
    };
    updateClock();
    setInterval(updateClock, 1000);

    showView('dashboard');
  }

  function pageHead(kicker, title, description, classification = 'LANTERN 5 // RESTRICTED') {
    return `<header class="l5-pagehead"><div><span class="l5-kicker">${escapeHTML(kicker)}</span><h1>${escapeHTML(title)}</h1><p>${escapeHTML(description)}</p></div><span class="l5-classification">${escapeHTML(classification)}</span></header>`;
  }

  function renderDashboard(data) {
    const metrics = data.metrics.map((item) => `<div class="l5-metric-row"><span>${escapeHTML(item.label)}</span><div class="l5-meter"><i style="width:${Number(item.value)}%"></i></div><strong>${Number(item.value)}%</strong></div>`).join('');
    const feed = data.activity.slice(0, 7).map((item) => `<div class="l5-feed-item"><time>${escapeHTML(item.time)}</time><p><b>${escapeHTML(item.source)}</b> ${escapeHTML(item.text)}</p></div>`).join('');
    const recentFiles = data.dossiers.slice(0, 4).map((item) => `<div class="l5-feed-item"><time>${escapeHTML(item.id)}</time><p><b>${escapeHTML(item.title)}</b><br>${escapeHTML(item.summary)}</p><button class="l5-mini-button" data-open-file="${escapeHTML(item.id)}">OPEN</button></div>`).join('');
    return `<section class="l5-view">
      ${pageHead('CIS CONTINUITY NETWORK', 'Command overview', data.notice)}
      <div class="l5-alert"><i></i><span><b>IDENTITY PROTECTION ACTIVE.</b> The true Confederate President remains sealed under Lantern Five protocol. Public office records continue to identify President Mutant.</span></div>
      <div class="l5-stat-grid">
        ${data.stats.map((item) => `<article class="l5-stat"><span>${escapeHTML(item.label)}</span><strong>${escapeHTML(item.value)}</strong><small>${escapeHTML(item.note)}</small></article>`).join('')}
      </div>
      <div class="l5-grid">
        <article class="l5-panel wide"><div class="l5-panel-head"><div><span>Continuity systems</span><strong>Archive integrity</strong></div><span>LIVE</span></div><div class="l5-metric-bars">${metrics}</div></article>
        <article class="l5-panel narrow"><div class="l5-panel-head"><div><span>Threat posture</span><strong>${escapeHTML(data.threat.level)}</strong></div></div><p style="color:#9ca39e;margin:0">${escapeHTML(data.threat.summary)}</p><div class="l5-president-meta"><div><span>Internal</span><strong>${escapeHTML(data.threat.internal)}</strong></div><div><span>External</span><strong>${escapeHTML(data.threat.external)}</strong></div><div><span>Identity risk</span><strong>${escapeHTML(data.threat.identity)}</strong></div></div></article>
        <article class="l5-panel wide"><div class="l5-panel-head"><div><span>Node traffic</span><strong>Secure network activity</strong></div></div><div class="l5-feed">${feed}</div></article>
        <article class="l5-panel narrow"><div class="l5-panel-head"><div><span>Network map</span><strong>Continuity nodes</strong></div></div><div class="l5-network">
          <span class="l5-node primary" style="left:46%;top:43%"><label>CONCORDIA-L5</label></span>
          <span class="l5-node" style="left:20%;top:25%"><label>CIS ARCHIVE</label></span>
          <span class="l5-node" style="left:72%;top:23%"><label>NCN VAULT</label></span>
          <span class="l5-node" style="left:23%;top:72%"><label>PUBLIC OFFICE</label></span>
          <span class="l5-node" style="left:76%;top:69%"><label>CONTINUITY CELL</label></span>
        </div></article>
        <article class="l5-panel full"><div class="l5-panel-head"><div><span>Recently accessed</span><strong>Priority records</strong></div></div><div class="l5-feed">${recentFiles}</div></article>
      </div>
    </section>`;
  }

  function renderPresidency(data) {
    const pub = data.presidency.public;
    const hidden = data.presidency.hidden;
    const authority = data.presidency.authority.map((item) => `<div class="l5-directive"><div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.body)}</p></div></div>`).join('');
    return `<section class="l5-view">
      ${pageHead('PRESIDENTIAL CONTINUITY FILE', 'Two records. One protected state.', data.presidency.intro, 'L5 PRESIDENTIAL EYES ONLY')}
      <div class="l5-president-grid">
        <article class="l5-president-card public" data-watermark="M">
          <span class="l5-office-tag">PUBLIC EXECUTIVE RECORD</span>
          <div class="l5-president-seal"><span>M</span></div>
          <h2>${escapeHTML(pub.name)}</h2>
          <p>${escapeHTML(pub.description)}</p>
          <div class="l5-president-meta">
            ${pub.meta.map(([label, value]) => `<div><span>${escapeHTML(label)}</span><strong>${escapeHTML(value)}</strong></div>`).join('')}
          </div>
        </article>
        <article class="l5-president-card hidden" data-watermark="L5">
          <span class="l5-office-tag">TRUE CONFEDERATE CONTINUITY RECORD</span>
          <div class="l5-president-seal"><span>L5</span></div>
          <h2>${escapeHTML(hidden.designation)}</h2>
          <p>${escapeHTML(hidden.description)}</p>
          <div class="l5-president-meta">
            ${hidden.meta.map(([label, value]) => `<div><span>${escapeHTML(label)}</span><strong>${value === '[REDACTED]' ? '<i class="l5-redacted" aria-label="redacted"></i>' : escapeHTML(value)}</strong></div>`).join('')}
          </div>
        </article>
      </div>
      <div style="height:.8rem"></div>
      <div class="l5-grid"><article class="l5-panel full"><div class="l5-panel-head"><div><span>Authority separation</span><strong>Lantern Five doctrine</strong></div></div><div class="l5-directives">${authority}</div></article></div>
    </section>`;
  }

  function renderLineage(data) {
    return `<section class="l5-view">
      ${pageHead('INSTITUTIONAL GENEALOGY', 'CIS to NCN to Concordia', data.lineageIntro)}
      <div class="l5-timeline">
        ${data.lineage.map((era) => `<article class="l5-era"><span class="l5-era-year">${escapeHTML(era.period)}</span><h2>${escapeHTML(era.title)}</h2><p>${escapeHTML(era.body)}</p><div class="l5-era-tags">${era.tags.map((tag) => `<span>${escapeHTML(tag)}</span>`).join('')}</div></article>`).join('')}
      </div>
    </section>`;
  }

  function renderDossiers(data) {
    return `<section class="l5-view">
      ${pageHead('ENCRYPTED RECORDS', 'Presidential dossiers', 'Open a sealed file to inspect the continuity record. No file contains the protected identity of Lantern Five.')}
      <div class="l5-dossier-grid">
        ${data.dossiers.map((item) => `<article class="l5-dossier" tabindex="0" role="button" data-dossier="${escapeHTML(item.id)}"><span class="file-id">${escapeHTML(item.id)} // ${escapeHTML(item.classification)}</span><h2>${escapeHTML(item.title)}</h2><p>${escapeHTML(item.summary)}</p><footer><span>${escapeHTML(item.origin)}</span><span>${escapeHTML(item.status)}</span></footer></article>`).join('')}
      </div>
    </section>`;
  }

  function renderIntelligence(data) {
    return `<section class="l5-view">
      ${pageHead('CIS INTELLIGENCE DESK', 'Current and historical briefs', data.intelligenceIntro)}
      <div class="l5-intel-list">
        ${data.intelligence.map((item) => `<article class="l5-intel"><code>${escapeHTML(item.code)}</code><div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.body)}</p></div><span class="l5-priority ${item.priority === 'HIGH' ? 'high' : ''}">${escapeHTML(item.priority)}</span></article>`).join('')}
      </div>
      <div style="height:.8rem"></div>
      <div class="l5-grid">
        <article class="l5-panel wide"><div class="l5-panel-head"><div><span>Intercept summary</span><strong>Analyst notes</strong></div></div><div class="l5-feed">${data.intercepts.map((item) => `<div class="l5-feed-item"><time>${escapeHTML(item.channel)}</time><p><b>${escapeHTML(item.source)}</b> ${escapeHTML(item.text)}</p></div>`).join('')}</div></article>
        <article class="l5-panel narrow l5-notes"><div class="l5-panel-head"><div><span>Local workstation</span><strong>Operator notes</strong></div></div><textarea id="l5-local-notes" placeholder="Notes are stored only in this browser…"></textarea><div id="l5-note-status" class="l5-note-status">LOCAL STORAGE READY</div></article>
      </div>
    </section>`;
  }

  function renderDirectives(data) {
    return `<section class="l5-view">
      ${pageHead('CONTINUITY LAW', 'Standing directives', 'These orders define how the protected presidency, public executive, archives, and Confederate identity are preserved.')}
      <div class="l5-directives">
        ${data.directives.map((item) => `<article class="l5-directive"><div><h3>${escapeHTML(item.title)}</h3><p>${escapeHTML(item.body)}</p></div></article>`).join('')}
      </div>
      <div style="height:.8rem"></div>
      <div class="l5-grid"><article class="l5-panel full"><div class="l5-panel-head"><div><span>Codeword index</span><strong>Lantern codebook</strong></div></div><div class="l5-codebook">${data.codebook.map((item) => `<div class="l5-codeword"><strong>${escapeHTML(item.word)}</strong><p>${escapeHTML(item.meaning)}</p></div>`).join('')}</div></article></div>
    </section>`;
  }

  function renderTerminal(data) {
    return `<section class="l5-view">
      ${pageHead('CIS COMMAND INTERFACE', 'Archive terminal', 'Query the continuity archive with approved commands. The protected identity cannot be returned by this terminal.')}
      <div class="l5-grid">
        <article class="l5-panel wide" style="padding:0"><div class="l5-terminal"><div class="l5-terminal-head"><span>CONCORDIA-L5 / OPERATOR SHELL</span><span>ENCRYPTED</span></div><div id="l5-terminal-output" class="l5-terminal-output"></div><form id="l5-terminal-form" class="l5-terminal-form"><span>CIS&gt;</span><input id="l5-terminal-input" autocomplete="off" spellcheck="false" aria-label="Terminal command" placeholder="type help"></form></div></article>
        <article class="l5-panel narrow"><div class="l5-panel-head"><div><span>Quick commands</span><strong>Operator guide</strong></div></div><div class="l5-codebook" style="grid-template-columns:1fr">${['help','status','president','lineage','files','threat','directive','clear'].map((command) => `<button class="l5-mini-button" type="button" data-terminal-command="${command}">${command}</button>`).join('')}</div></article>
      </div>
    </section>`;
  }

  function setupTerminal(data) {
    const output = document.getElementById('l5-terminal-output');
    const form = document.getElementById('l5-terminal-form');
    const input = document.getElementById('l5-terminal-input');
    const write = (text, cls = '') => {
      const line = document.createElement('div');
      if (cls) line.className = cls;
      line.textContent = text;
      output.appendChild(line);
      output.scrollTop = output.scrollHeight;
    };
    const run = (raw) => {
      const command = raw.trim().toLowerCase();
      write(`CIS> ${raw}`, 'prompt');
      if (!command) return;
      const commands = {
        help: () => write('AVAILABLE: help, status, president, mutant, lantern5, lineage, files, threat, directive, codebook, clear'),
        status: () => write(`NODE ${data.node}: ONLINE\nARCHIVE: ${data.status}\nCLASSIFICATION: ${data.classification}\nIDENTITY SHIELD: ACTIVE`, 'ok'),
        president: () => write('PUBLIC PRESIDENT: Mutant\nTRUE CONFEDERATE PRESIDENT: LANTERN FIVE\nIDENTITY: [SEALED BY CONTINUITY ORDER]'),
        mutant: () => write(data.presidency.public.description),
        lantern5: () => write('REQUEST DENIED. Lantern Five identity is not stored in retrievable client records. Designation and constitutional role only.', 'warn'),
        lineage: () => write(data.lineage.map((era) => `${era.period} — ${era.title}`).join('\n')),
        files: () => write(data.dossiers.map((file) => `${file.id}  ${file.title}  [${file.status}]`).join('\n')),
        threat: () => write(`POSTURE: ${data.threat.level}\nINTERNAL: ${data.threat.internal}\nEXTERNAL: ${data.threat.external}\nIDENTITY RISK: ${data.threat.identity}`),
        directive: () => write(data.directives.map((item, index) => `D-${String(index + 1).padStart(2, '0')} ${item.title}`).join('\n')),
        codebook: () => write(data.codebook.map((item) => `${item.word}: ${item.meaning}`).join('\n')),
        clear: () => { output.innerHTML = ''; }
      };
      (commands[command] || (() => write(`UNKNOWN COMMAND: ${command}. Type help.`, 'warn')))();
    };
    write('CIS LANTERN FIVE COMMAND SHELL');
    write('Secure session authenticated. Type help for approved commands.', 'ok');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      run(input.value);
      input.value = '';
    });
    document.querySelectorAll('[data-terminal-command]').forEach((button) => button.addEventListener('click', () => run(button.dataset.terminalCommand)));
    input.focus();
  }

  setupLogin();
  setupArchive();
})();
