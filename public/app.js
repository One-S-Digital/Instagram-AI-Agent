/* ── Navigation ──────────────────────────────────────────────────────────── */
function navigateTo(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  const pageEl = document.getElementById('page-' + page);
  const navEl  = document.querySelector('[data-page="' + page + '"]');
  if (pageEl) pageEl.classList.add('active');
  if (navEl)  navEl.classList.add('active');
}

document.querySelectorAll('[data-page]').forEach(el => {
  el.addEventListener('click', e => { e.preventDefault(); navigateTo(el.dataset.page); });
});

document.querySelectorAll('[data-goto]').forEach(el => {
  el.addEventListener('click', e => { e.preventDefault(); navigateTo(el.dataset.goto); });
});

/* ── API helpers ─────────────────────────────────────────────────────────── */
async function api(method, path, body) {
  const opts = { method, headers: { 'Content-Type': 'application/json' } };
  if (body) opts.body = JSON.stringify(body);
  const res = await fetch('/api' + path, opts);
  return res.json();
}

/* ── Alert banner ────────────────────────────────────────────────────────── */
function showAlert(msg, type = 'info') {
  const el = document.getElementById('alertBanner');
  el.textContent = msg;
  el.className = 'alert ' + type;
  el.style.display = 'block';
  setTimeout(() => { el.style.display = 'none'; }, 4000);
}

/* ── Status polling ──────────────────────────────────────────────────────── */
let startedAt = null;

async function pollStatus() {
  try {
    const s = await api('GET', '/status');
    const dot  = document.getElementById('globalStatus');
    const txt  = document.getElementById('globalStatusText');
    const btnStart = document.getElementById('btnStart');
    const btnStop  = document.getElementById('btnStop');

    if (s.running) {
      dot.className = 'status-dot running';
      txt.textContent = 'Running';
      btnStart.style.display = 'none';
      btnStop.style.display  = '';
      if (!startedAt && s.stats.startedAt) startedAt = new Date(s.stats.startedAt);
    } else {
      dot.className = 'status-dot';
      txt.textContent = 'Idle';
      btnStart.style.display = '';
      btnStop.style.display  = 'none';
      startedAt = null;
    }

    document.getElementById('statLikes').textContent    = s.stats.likes;
    document.getElementById('statComments').textContent = s.stats.comments;

    if (startedAt) {
      const diff = Math.floor((Date.now() - startedAt) / 1000);
      const h = String(Math.floor(diff / 3600)).padStart(2,'0');
      const m = String(Math.floor((diff % 3600) / 60)).padStart(2,'0');
      const sc = String(diff % 60).padStart(2,'0');
      document.getElementById('statUptime').textContent = `${h}:${m}:${sc}`;
    }

    const charName = s.character
      ? s.character.replace('.character.json','').replace('.json','').replace('.System.Agent','')
      : 'None';
    document.getElementById('statCharacter').textContent = charName;

    // Checklist
    updateChecklist(s);
  } catch (_) {}
}

function updateChecklist(s) {
  // We'll re-check config from a separate endpoint lazily; for now use known state
  const chkChar = document.getElementById('chkChar');
  if (s.character) chkChar.classList.add('done');
  else chkChar.classList.remove('done');
}

setInterval(pollStatus, 2000);
pollStatus();

/* ── Start / Stop ────────────────────────────────────────────────────────── */
document.getElementById('btnStart').addEventListener('click', async () => {
  const res = await api('POST', '/start');
  if (res.ok) {
    showAlert('Agent started!', 'success');
  } else {
    showAlert(res.message || 'Failed to start', 'error');
  }
});

document.getElementById('btnStop').addEventListener('click', async () => {
  await api('POST', '/stop');
  showAlert('Agent stopped', 'info');
  startedAt = null;
});

/* ── Characters ──────────────────────────────────────────────────────────── */
async function loadCharacters() {
  const data = await api('GET', '/characters');
  const grid = document.getElementById('charactersList');
  grid.innerHTML = '';

  if (!data.characters || data.characters.length === 0) {
    grid.innerHTML = '<div class="log-empty">No characters found. Create one below.</div>';
    document.getElementById('newCharForm').style.display = 'block';
    return;
  }

  data.characters.forEach(c => {
    const card = document.createElement('div');
    card.className = 'char-card' + (data.selected === c.file ? ' selected' : '');
    const clients = c.clients.map(cl => `<span class="badge">${cl}</span>`).join('');
    card.innerHTML = `
      ${data.selected === c.file ? '<span class="char-selected-tag">Active</span>' : ''}
      <div class="char-card-name">${escHtml(c.name)}</div>
      <div class="char-card-bio">${escHtml(c.bio || 'No description')}</div>
      <div class="char-badges">${clients}</div>
    `;
    card.addEventListener('click', async () => {
      await api('POST', '/characters/select', { file: c.file });
      loadCharacters();
      showAlert(`Character "${c.name}" selected`, 'success');
    });
    grid.appendChild(card);
  });
}

document.querySelector('[data-page="characters"]').addEventListener('click', loadCharacters);

document.getElementById('btnNewChar').addEventListener('click', () => {
  const form = document.getElementById('newCharForm');
  form.style.display = form.style.display === 'none' ? 'block' : 'none';
});

document.getElementById('btnCancelChar').addEventListener('click', () => {
  document.getElementById('newCharForm').style.display = 'none';
});

document.getElementById('btnSaveChar').addEventListener('click', async () => {
  const name   = document.getElementById('charName').value.trim();
  const bio    = document.getElementById('charBio').value.trim();
  const topics = document.getElementById('charTopics').value.trim();
  const style  = document.getElementById('charStyle').value.trim();
  const clients = document.getElementById('charClients').value;

  if (!name) { showAlert('Character name is required', 'error'); return; }

  const res = await api('POST', '/characters/create', { name, bio, topics, style, clients: clients.split(',') });
  if (res.ok) {
    document.getElementById('newCharForm').style.display = 'none';
    document.getElementById('charName').value = '';
    document.getElementById('charBio').value = '';
    document.getElementById('charTopics').value = '';
    document.getElementById('charStyle').value = '';
    loadCharacters();
    showAlert('Character created!', 'success');
  } else {
    showAlert(res.error || 'Failed to create character', 'error');
  }
});

/* ── Training ────────────────────────────────────────────────────────────── */
document.getElementById('btnTrainYT').addEventListener('click', async () => {
  const url = document.getElementById('ytUrl').value.trim();
  if (!url) { setTrainStatus('ytStatus', 'Please enter a YouTube URL', 'err'); return; }
  setTrainStatus('ytStatus', 'Training... this may take a minute', 'loading');
  const res = await api('POST', '/train/youtube', { url });
  if (res.ok) {
    setTrainStatus('ytStatus', 'Training complete!', 'ok');
    document.getElementById('ytUrl').value = '';
  } else {
    setTrainStatus('ytStatus', res.error || 'Training failed', 'err');
  }
});

document.getElementById('btnTrainWeb').addEventListener('click', async () => {
  const url = document.getElementById('webUrl').value.trim();
  if (!url) { setTrainStatus('webStatus', 'Please enter a website URL', 'err'); return; }
  setTrainStatus('webStatus', 'Scraping started in background...', 'loading');
  const res = await api('POST', '/train/website', { url });
  if (res.ok) {
    setTrainStatus('webStatus', res.message || 'Done', 'ok');
  } else {
    setTrainStatus('webStatus', res.error || 'Failed', 'err');
  }
});

document.getElementById('fileInput').addEventListener('change', async e => {
  const file = e.target.files[0];
  if (!file) return;
  setTrainStatus('fileStatus', `Uploading "${file.name}"...`, 'loading');
  const form = new FormData();
  form.append('file', file);
  try {
    const res = await fetch('/api/train/file', { method: 'POST', body: form });
    const data = await res.json();
    if (data.ok) setTrainStatus('fileStatus', 'File training complete!', 'ok');
    else setTrainStatus('fileStatus', data.error || 'Failed', 'err');
  } catch (err) {
    setTrainStatus('fileStatus', 'Upload failed', 'err');
  }
});

// Drag & drop styling
const drop = document.getElementById('fileDrop');
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('drag'); });
drop.addEventListener('dragleave', () => drop.classList.remove('drag'));
drop.addEventListener('drop', e => {
  e.preventDefault();
  drop.classList.remove('drag');
  const file = e.dataTransfer.files[0];
  if (file) {
    document.getElementById('fileInput').files = e.dataTransfer.files;
    document.getElementById('fileInput').dispatchEvent(new Event('change'));
  }
});

function setTrainStatus(id, msg, type) {
  const el = document.getElementById(id);
  el.textContent = msg;
  el.className = 'train-status ' + (type || '');
}

/* ── Configuration ───────────────────────────────────────────────────────── */
async function loadConfig() {
  const cfg = await api('GET', '/config');
  document.getElementById('cfgIGUser').value  = cfg.IGusername || '';
  document.getElementById('cfgIGPass').value  = cfg.IGpassword || '';
  document.getElementById('cfgMongo').value   = cfg.MONGODB_URI || '';
  document.getElementById('cfgEnv').value     = cfg.NODE_ENV || 'development';
  document.getElementById('cfgKeyCount').textContent =
    cfg.geminiKeysCount + ' key' + (cfg.geminiKeysCount === 1 ? '' : 's') + ' configured';

  // Update dashboard checklist
  const chkCreds = document.getElementById('chkCreds');
  const chkKeys  = document.getElementById('chkKeys');
  if (cfg.IGusername && cfg.IGpassword) chkCreds.classList.add('done');
  else chkCreds.classList.remove('done');
  if (cfg.geminiKeysCount > 0) chkKeys.classList.add('done');
  else chkKeys.classList.remove('done');
}

document.querySelector('[data-page="config"]').addEventListener('click', loadConfig);

document.getElementById('btnSaveConfig').addEventListener('click', async () => {
  const msg = document.getElementById('configMsg');
  const body = {
    IGusername:    document.getElementById('cfgIGUser').value,
    IGpassword:    document.getElementById('cfgIGPass').value,
    MONGODB_URI:   document.getElementById('cfgMongo').value,
    NODE_ENV:      document.getElementById('cfgEnv').value,
    GEMINI_API_KEYS: document.getElementById('cfgGeminiKeys').value,
  };
  const res = await api('POST', '/config', body);
  if (res.ok) {
    msg.textContent = '✓ Saved successfully';
    msg.className = 'save-msg ok';
    loadConfig();
  } else {
    msg.textContent = '✗ ' + (res.error || 'Save failed');
    msg.className = 'save-msg err';
  }
  setTimeout(() => { msg.textContent = ''; }, 3000);
});

/* ── Show/hide password ──────────────────────────────────────────────────── */
document.querySelectorAll('.toggle-vis').forEach(btn => {
  btn.addEventListener('click', () => {
    const inp = document.getElementById(btn.dataset.target);
    if (inp.type === 'password') { inp.type = 'text'; btn.textContent = 'Hide'; }
    else { inp.type = 'password'; btn.textContent = 'Show'; }
  });
});

/* ── Live Logs (SSE) ─────────────────────────────────────────────────────── */
function formatTs(iso) {
  const d = new Date(iso);
  return d.toLocaleTimeString('en-GB', { hour12: false });
}

function appendLog(container, entry, prepend = false) {
  const div = document.createElement('div');
  div.className = 'log-entry ' + (entry.level || 'info');
  div.innerHTML = `<span class="log-ts">${formatTs(entry.ts)}</span><span class="log-level">${(entry.level||'info').toUpperCase()}</span><span class="log-msg">${escHtml(entry.msg)}</span>`;
  if (prepend) container.insertBefore(div, container.firstChild);
  else container.appendChild(div);
}

function escHtml(s) {
  return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

const logContainer = document.getElementById('logContainer');
const recentLogs   = document.getElementById('recentLogs');

let evtSource = null;

function connectSSE() {
  if (evtSource) evtSource.close();
  evtSource = new EventSource('/api/logs/stream');
  evtSource.onmessage = e => {
    const entry = JSON.parse(e.data);
    appendLog(logContainer, entry);
    logContainer.scrollTop = logContainer.scrollHeight;

    // Also update recent logs on dashboard (keep last 5)
    appendLog(recentLogs, entry, true);
    while (recentLogs.children.length > 5) recentLogs.removeChild(recentLogs.lastChild);

    if (recentLogs.children.length === 0) {
      recentLogs.innerHTML = '<div class="log-empty">No activity yet</div>';
    }
  };
  evtSource.onerror = () => {
    setTimeout(connectSSE, 3000);
  };
}

connectSSE();

document.getElementById('btnClearLogs').addEventListener('click', () => {
  logContainer.innerHTML = '';
});

/* ── Init ────────────────────────────────────────────────────────────────── */
(async function init() {
  await loadConfig();
  await loadCharacters();
  recentLogs.innerHTML = '<div class="log-empty">No activity yet</div>';
})();
