'use strict';

// ── Auth ──────────────────────────────────────────────────────────────────────

const TOKEN_KEY = 'riona_token';

function getToken() { return localStorage.getItem(TOKEN_KEY) || ''; }
function setToken(t) { localStorage.setItem(TOKEN_KEY, t); }
function clearToken() { localStorage.removeItem(TOKEN_KEY); }

// ── API helper ────────────────────────────────────────────────────────────────

async function api(method, path, body) {
    const opts = {
        method,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
    };
    if (body !== undefined) opts.body = JSON.stringify(body);
    const res = await fetch(path, opts);
    if (res.status === 401) { showLogin(); return null; }
    const text = await res.text();
    try { return JSON.parse(text); } catch { return text; }
}

function escHtml(s) {
    return String(s)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// ── Login / logout ────────────────────────────────────────────────────────────

function showLogin() {
    clearToken();
    document.getElementById('page-login').style.display = '';
    document.getElementById('main-layout').classList.add('hidden');
}

function showApp() {
    document.getElementById('page-login').style.display = 'none';
    document.getElementById('main-layout').classList.remove('hidden');
    init();
}

document.getElementById('loginBtn').addEventListener('click', async () => {
    const user = document.getElementById('loginUser').value.trim();
    const pass = document.getElementById('loginPass').value;
    const errEl = document.getElementById('loginError');
    errEl.textContent = '';
    try {
        const res = await fetch('/auth/login', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ username: user, password: pass }),
        });
        if (!res.ok) { errEl.textContent = 'Invalid credentials.'; return; }
        const data = await res.json();
        setToken(data.accessToken);
        showApp();
    } catch (e) {
        errEl.textContent = 'Could not connect to server.';
    }
});

document.getElementById('loginPass').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') document.getElementById('loginBtn').click();
});

document.getElementById('logoutBtn').addEventListener('click', showLogin);

// ── Navigation ────────────────────────────────────────────────────────────────

function navigateTo(page) {
    document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
    const pageEl = document.getElementById('page-' + page);
    if (pageEl) pageEl.classList.add('active');
    const navEl = document.querySelector(`.nav-item[data-page="${page}"]`);
    if (navEl) navEl.classList.add('active');

    if (page === 'characters') loadCharacters();
    if (page === 'config') loadConfig();
    if (page === 'logs') connectSSE();
    if (page === 'jobs') loadJobs();
}

document.querySelectorAll('.nav-item[data-page]').forEach(n => {
    n.addEventListener('click', () => navigateTo(n.dataset.page));
});

// ── Status polling ────────────────────────────────────────────────────────────

let statusInterval = null;

async function pollStatus() {
    const data = await api('GET', '/health');
    if (!data) return;
    const dot = document.getElementById('statusDot');
    const label = document.getElementById('statusLabel');
    const mongoEl = document.getElementById('statMongo');
    if (data.status === 'ok') {
        dot.className = 'status-dot online';
        label.textContent = 'Online';
    } else {
        dot.className = 'status-dot offline';
        label.textContent = 'Offline';
    }
    if (mongoEl) mongoEl.textContent = data.mongo ? 'Connected' : 'Not connected';

    const dash = await api('GET', '/dashboard/status');
    if (!dash) return;
    const charEl = document.getElementById('statCharacter');
    if (charEl) charEl.textContent = dash.character ? dash.character.replace('.character.json', '').replace('.json', '') : 'None selected';

    await refreshDashboardJobs();
}

async function refreshDashboardJobs() {
    const data = await api('GET', '/jobs?limit=5');
    if (!Array.isArray(data)) return;

    const counts = { queued: 0, running: 0, completed: 0, failed: 0 };
    data.forEach(j => { if (counts[j.status] !== undefined) counts[j.status]++; });

    document.getElementById('statQueued').textContent    = counts.queued;
    document.getElementById('statRunning').textContent   = counts.running;
    document.getElementById('statCompleted').textContent = counts.completed;
    document.getElementById('statFailed').textContent    = counts.failed;

    const wrap = document.getElementById('recentJobsTable');
    if (!data.length) { wrap.innerHTML = '<p class="muted-text">No jobs yet.</p>'; return; }
    wrap.innerHTML = buildJobsTable(data);
}

// ── Dashboard quick actions ───────────────────────────────────────────────────

document.getElementById('submitJobBtn').addEventListener('click', () => navigateTo('jobs'));

// ── Jobs ──────────────────────────────────────────────────────────────────────

function buildJobsTable(jobs) {
    const rows = jobs.map(j => `
        <tr data-id="${escHtml(j.id)}">
          <td><code style="font-size:.75rem">${escHtml(j.id.slice(-8))}</code></td>
          <td>${escHtml(j.type)}</td>
          <td><span class="job-status ${escHtml(j.status)}">${escHtml(j.status)}</span></td>
          <td>${j.createdAt ? new Date(j.createdAt).toLocaleTimeString() : '—'}</td>
          <td>${j.finishedAt ? new Date(j.finishedAt).toLocaleTimeString() : '—'}</td>
        </tr>`).join('');
    return `<table>
      <thead><tr><th>ID</th><th>Type</th><th>Status</th><th>Created</th><th>Finished</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
}

async function loadJobs() {
    const wrap = document.getElementById('jobsTableWrap');
    wrap.innerHTML = '<p class="muted-text">Loading…</p>';
    const data = await api('GET', '/jobs?limit=50');
    if (!Array.isArray(data)) {
        const msg = (data && data.message) ? data.message : 'Failed to load jobs.';
        wrap.innerHTML = `<p class="muted-text">${escHtml(msg)}</p>`;
        return;
    }
    if (!data.length) { wrap.innerHTML = '<p class="muted-text">No jobs yet.</p>'; return; }
    wrap.innerHTML = buildJobsTable(data);
    wrap.querySelectorAll('tbody tr').forEach(tr => {
        tr.addEventListener('click', () => showJobDetail(tr.dataset.id));
    });
}

async function showJobDetail(id) {
    const detail = document.getElementById('jobDetail');
    const title = document.getElementById('jobDetailTitle');
    const body = document.getElementById('jobDetailBody');
    detail.classList.remove('hidden');
    title.textContent = `Job ${id.slice(-8)}`;
    body.textContent = 'Loading…';
    const data = await api('GET', `/jobs/${id}`);
    if (!data) return;
    const logs = (data.logs || []).map(l => `[${l.level.toUpperCase()}] ${l.message}`).join('\n');
    body.textContent = [
        `Type:    ${data.type}`,
        `Status:  ${data.status}`,
        `Payload: ${JSON.stringify(data.payload)}`,
        `Created: ${data.createdAt ? new Date(data.createdAt).toLocaleString() : '—'}`,
        `Started: ${data.startedAt ? new Date(data.startedAt).toLocaleString() : '—'}`,
        `Done:    ${data.finishedAt ? new Date(data.finishedAt).toLocaleString() : '—'}`,
        data.lastError ? `Error:   ${data.lastError}` : '',
        '',
        '── Logs ─────────────────────────────────',
        logs || '(no logs)',
    ].filter(l => l !== '').join('\n');
}

document.getElementById('closeJobDetail').addEventListener('click', () => {
    document.getElementById('jobDetail').classList.add('hidden');
});

document.getElementById('refreshJobsBtn').addEventListener('click', loadJobs);

// Job type payload switching

const jobTypePayloads = {
    runHashtagEngagement: 'payloadHashtag',
    processPostUrl:       'payloadPostUrl',
    loginAndSaveSession:  'payloadSession',
};

document.getElementById('jobType').addEventListener('change', function () {
    Object.values(jobTypePayloads).forEach(id => document.getElementById(id).classList.add('hidden'));
    const active = jobTypePayloads[this.value];
    if (active) document.getElementById(active).classList.remove('hidden');
});

function buildPayload() {
    const type = document.getElementById('jobType').value;
    if (type === 'runHashtagEngagement') {
        return {
            hashtag: document.getElementById('payloadHashtag_tag').value.replace(/^#/, '').trim(),
            maxPosts: Number(document.getElementById('payloadHashtag_max').value) || 5,
        };
    }
    if (type === 'processPostUrl') {
        return { postUrl: document.getElementById('payloadPostUrl_url').value.trim() };
    }
    if (type === 'loginAndSaveSession') {
        return { account: document.getElementById('payloadSession_account').value.trim() || 'default' };
    }
    return {};
}

document.getElementById('enqueueBtn').addEventListener('click', async () => {
    const statusEl = document.getElementById('jobSubmitStatus');
    statusEl.textContent = 'Submitting…';
    statusEl.className = 'status-text';
    const type = document.getElementById('jobType').value;
    const payload = buildPayload();
    const data = await api('POST', '/jobs', { type, payload });
    if (!data) return;
    if (data.id) {
        statusEl.textContent = `Queued — ID: ${data.id.slice(-8)}`;
        statusEl.className = 'status-text ok';
        await loadJobs();
    } else {
        statusEl.textContent = data.message || 'Failed to queue job.';
        statusEl.className = 'status-text err';
    }
});

// ── Characters ────────────────────────────────────────────────────────────────

async function loadCharacters() {
    const grid = document.getElementById('charGrid');
    grid.innerHTML = '<p class="muted-text">Loading…</p>';
    const data = await api('GET', '/dashboard/characters');
    if (!data || !data.characters) { grid.innerHTML = '<p class="muted-text">Failed to load characters.</p>'; return; }

    if (!data.characters.length) { grid.innerHTML = '<p class="muted-text">No characters found. Create one below.</p>'; return; }

    grid.innerHTML = data.characters.map(c => `
        <div class="char-card ${data.selected === c.file ? 'selected' : ''}">
          <div class="char-card-name">${escHtml(c.name)}</div>
          <div class="char-card-bio">${escHtml(c.bio || 'No bio')}</div>
          <div class="char-card-actions">
            ${data.selected === c.file
                ? '<span class="badge">Active</span>'
                : `<button class="btn-primary" onclick="selectChar('${escHtml(c.file)}')">Activate</button>`
            }
          </div>
        </div>`).join('');
}

async function selectChar(file) {
    await api('POST', '/dashboard/characters/select', { file });
    await loadCharacters();
}

window.selectChar = selectChar;

document.getElementById('newCharBtn').addEventListener('click', () => {
    document.getElementById('newCharForm').classList.toggle('hidden');
});

document.getElementById('cancelCharBtn').addEventListener('click', () => {
    document.getElementById('newCharForm').classList.add('hidden');
});

document.getElementById('createCharBtn').addEventListener('click', async () => {
    const statusEl = document.getElementById('charStatus');
    const name = document.getElementById('charName').value.trim();
    if (!name) { statusEl.textContent = 'Name is required.'; statusEl.className = 'status-text err'; return; }
    statusEl.textContent = 'Creating…'; statusEl.className = 'status-text';
    const data = await api('POST', '/dashboard/characters/create', {
        name,
        bio: document.getElementById('charBio').value.trim(),
        style: document.getElementById('charStyle').value.trim(),
        topics: document.getElementById('charTopics').value.trim(),
    });
    if (data && data.ok) {
        statusEl.textContent = 'Created!'; statusEl.className = 'status-text ok';
        document.getElementById('newCharForm').classList.add('hidden');
        await loadCharacters();
    } else {
        statusEl.textContent = (data && data.error) || 'Failed.';
        statusEl.className = 'status-text err';
    }
});

// ── Config ────────────────────────────────────────────────────────────────────

async function loadConfig() {
    const data = await api('GET', '/dashboard/config');
    if (!data) return;
    const map = {
        cfgIGuser:    'IGusername',
        cfgMongo:     'MONGODB_URI',
        cfgAdminUser: 'ADMIN_USERNAME',
        cfgORFree:    'OPENROUTER_FREE_MODELS',
        cfgORPaid:    'OPENROUTER_PAID_FALLBACK_MODELS',
        cfgORSite:    'OPENROUTER_SITE_URL',
        cfgORApp:     'OPENROUTER_APP_NAME',
    };
    for (const [id, key] of Object.entries(map)) {
        const el = document.getElementById(id);
        if (el && data[key]) el.value = data[key];
    }
    // Password-style fields — show placeholder if set, blank if not
    const pwFields = { cfgIGpass: 'IGpassword', cfgORKey: 'OPENROUTER_API_KEY', cfgAdminPass: 'ADMIN_PASSWORD', cfgJWT: 'JWT_SECRET' };
    for (const [id, key] of Object.entries(pwFields)) {
        const el = document.getElementById(id);
        if (el) el.placeholder = data[key] ? '(saved — enter new to change)' : '(not set)';
    }
}

document.getElementById('configForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('configStatus');
    statusEl.textContent = 'Saving…'; statusEl.className = 'status-text';
    const fd = new FormData(e.target);
    const body = {};
    fd.forEach((v, k) => { if (String(v).trim()) body[k] = String(v).trim(); });
    const data = await api('POST', '/dashboard/config', body);
    if (data && data.ok) {
        statusEl.textContent = 'Saved!'; statusEl.className = 'status-text ok';
    } else {
        statusEl.textContent = (data && data.message) || 'Failed to save.';
        statusEl.className = 'status-text err';
    }
});

// ── Training ──────────────────────────────────────────────────────────────────

document.getElementById('trainYtBtn').addEventListener('click', async () => {
    const statusEl = document.getElementById('ytStatus');
    const url = document.getElementById('ytUrl').value.trim();
    if (!url) { statusEl.textContent = 'Enter a URL first.'; statusEl.className = 'status-text err'; return; }
    statusEl.textContent = 'Training…'; statusEl.className = 'status-text';
    const data = await api('POST', '/train/youtube', { url });
    if (data && data.ok) {
        statusEl.textContent = 'Training complete!'; statusEl.className = 'status-text ok';
    } else {
        statusEl.textContent = (data && (data.error || data.message)) || 'Failed.';
        statusEl.className = 'status-text err';
    }
});

document.getElementById('trainWebBtn').addEventListener('click', async () => {
    const statusEl = document.getElementById('webStatus');
    const url = document.getElementById('webUrl').value.trim();
    if (!url) { statusEl.textContent = 'Enter a URL first.'; statusEl.className = 'status-text err'; return; }
    statusEl.textContent = 'Scraping in background…'; statusEl.className = 'status-text ok';
    await api('POST', '/train/website', { url });
});

// ── Live logs (SSE) ───────────────────────────────────────────────────────────

let sseSource = null;

function connectSSE() {
    if (sseSource) return;
    const token = getToken();
    sseSource = new EventSource(`/dashboard/logs/stream?token=${encodeURIComponent(token)}`);
    sseSource.onmessage = (e) => {
        try {
            const entry = JSON.parse(e.data);
            appendLog(entry);
        } catch { /* ignore */ }
    };
    sseSource.onerror = () => {
        sseSource.close();
        sseSource = null;
    };
}

function appendLog(entry) {
    const container = document.getElementById('logContainer');
    if (!container) return;
    const line = document.createElement('div');
    line.className = `log-${entry.level}`;
    const time = new Date(entry.ts).toLocaleTimeString();
    line.textContent = `[${time}] [${entry.level.toUpperCase()}] ${entry.msg}`;
    container.appendChild(line);
    container.scrollTop = container.scrollHeight;
}

document.getElementById('clearLogsBtn').addEventListener('click', () => {
    const c = document.getElementById('logContainer');
    if (c) c.innerHTML = '';
});

// ── Init ──────────────────────────────────────────────────────────────────────

function init() {
    pollStatus();
    if (statusInterval) clearInterval(statusInterval);
    statusInterval = setInterval(pollStatus, 5000);
}

// ── Boot ──────────────────────────────────────────────────────────────────────

(async function boot() {
    const token = getToken();
    if (!token) { showLogin(); return; }
    // Validate existing token
    const res = await fetch('/health', { headers: { Authorization: `Bearer ${token}` } });
    if (res.ok) {
        showApp();
    } else {
        showLogin();
    }
})();
