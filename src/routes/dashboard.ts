import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { EventEmitter } from 'events';

const router = Router();

// ── In-memory state ──────────────────────────────────────────────────────────
export interface LogEntry { ts: string; level: 'info' | 'warn' | 'error'; msg: string; }

export const agentState = {
    running: false,
    character: null as string | null,
    stats: { likes: 0, comments: 0, startedAt: null as string | null },
    logs: [] as LogEntry[],
    emitter: new EventEmitter(),
};

export function pushLog(level: LogEntry['level'], msg: string): void {
    const entry: LogEntry = { ts: new Date().toISOString(), level, msg };
    agentState.logs.push(entry);
    if (agentState.logs.length > 200) agentState.logs.shift();
    agentState.emitter.emit('log', entry);
}

// ── Helpers ──────────────────────────────────────────────────────────────────
const envPath = path.join(process.cwd(), '.env');
const charactersDir = path.join(process.cwd(), 'src', 'Agent', 'characters');

function readEnv(): Record<string, string> {
    if (!fs.existsSync(envPath)) return {};
    const lines = fs.readFileSync(envPath, 'utf8').split('\n');
    const result: Record<string, string> = {};
    for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#')) continue;
        const eqIdx = trimmed.indexOf('=');
        if (eqIdx === -1) continue;
        result[trimmed.slice(0, eqIdx).trim()] = trimmed.slice(eqIdx + 1).trim();
    }
    return result;
}

function writeEnv(vars: Record<string, string>): void {
    const lines = Object.entries(vars).map(([k, v]) => `${k}=${v}`);
    fs.writeFileSync(envPath, lines.join('\n') + '\n', 'utf8');
    for (const [k, v] of Object.entries(vars)) process.env[k] = v;
}

// ── Routes ───────────────────────────────────────────────────────────────────

router.get('/status', (_req: Request, res: Response): void => {
    res.json({ running: agentState.running, character: agentState.character, stats: agentState.stats });
});

router.post('/start', (_req: Request, res: Response): void => {
    if (agentState.running) { res.json({ ok: false, message: 'Already running' }); return; }
    if (!agentState.character) { res.json({ ok: false, message: 'Select a character first' }); return; }
    if (!process.env.IGusername || process.env.IGusername === 'default_IGusername') {
        res.json({ ok: false, message: 'Instagram credentials not configured' }); return;
    }
    agentState.running = true;
    agentState.stats.startedAt = new Date().toISOString();
    agentState.stats.likes = 0;
    agentState.stats.comments = 0;
    pushLog('info', `Agent started with character: ${agentState.character}`);

    import('../client/Instagram').then(({ runInstagram }) => {
        runInstagram().catch((err: Error) => {
            pushLog('error', `Agent crashed: ${err.message}`);
            agentState.running = false;
        });
    }).catch((err: Error) => {
        pushLog('error', `Failed to load Instagram client: ${err.message}`);
        agentState.running = false;
    });

    res.json({ ok: true, message: 'Agent started' });
});

router.post('/stop', (_req: Request, res: Response): void => {
    agentState.running = false;
    pushLog('warn', 'Agent stopped by user');
    res.json({ ok: true, message: 'Agent stopped' });
});

router.get('/characters', (_req: Request, res: Response): void => {
    try {
        const buildDir = path.join(process.cwd(), 'build', 'Agent', 'characters');
        const dir = fs.existsSync(buildDir) ? buildDir : charactersDir;
        const files = fs.existsSync(dir)
            ? fs.readdirSync(dir).filter((f: string) => f.endsWith('.json'))
            : [];
        const characters = files.map((file: string) => {
            try {
                const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8'));
                return { file, name: data.name || file, clients: data.clients || [], bio: (data.bio || [])[0] || '' };
            } catch { return { file, name: file, clients: [], bio: '' }; }
        });
        res.json({ characters, selected: agentState.character });
    } catch (e: unknown) {
        res.status(500).json({ error: e instanceof Error ? e.message : 'Unknown error' });
    }
});

router.post('/characters/select', (req: Request, res: Response): void => {
    const { file } = req.body as { file?: string };
    if (!file) { res.status(400).json({ error: 'file required' }); return; }
    agentState.character = file;
    pushLog('info', `Character selected: ${file}`);
    res.json({ ok: true });
});

router.post('/characters/create', (req: Request, res: Response): void => {
    const { name, bio, clients, style, topics } = req.body as {
        name?: string; bio?: string; clients?: string[]; style?: string; topics?: string;
    };
    if (!name) { res.status(400).json({ error: 'name required' }); return; }
    const filename = name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9-]/g, '') + '.character.json';
    const filePath = path.join(charactersDir, filename);
    const data = {
        name,
        clients: clients || ['Instagram'],
        settings: { voice: { model: 'en_US-male-medium' } },
        bio: bio ? [bio] : [],
        lore: [],
        knowledge: [],
        messageExamples: [],
        postExamples: [],
        topics: topics ? topics.split(',').map((t: string) => t.trim()) : [],
        style: { all: style ? [style] : ['friendly', 'concise'], chat: [], post: [] },
        adjectives: [],
    };
    fs.mkdirSync(charactersDir, { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(data, null, 2));
    pushLog('info', `Character created: ${filename}`);
    res.json({ ok: true, file: filename });
});

router.get('/config', (_req: Request, res: Response): void => {
    const env = readEnv();
    const geminiCount = Object.keys(env).filter(k => k.startsWith('GEMINI_API_KEY_') && env[k]).length;
    res.json({
        IGusername:      env.IGusername || '',
        IGpassword:      env.IGpassword ? '••••••••' : '',
        MONGODB_URI:     env.MONGODB_URI || '',
        NODE_ENV:        env.NODE_ENV || 'development',
        geminiKeysCount: geminiCount,
    });
});

router.post('/config', (req: Request, res: Response): void => {
    const { IGusername, IGpassword, MONGODB_URI, NODE_ENV, GEMINI_API_KEYS } = req.body as {
        IGusername?: string; IGpassword?: string; MONGODB_URI?: string;
        NODE_ENV?: string; GEMINI_API_KEYS?: string;
    };
    const current = readEnv();
    if (IGusername !== undefined) current.IGusername = IGusername;
    if (IGpassword && !IGpassword.includes('•')) current.IGpassword = IGpassword;
    if (MONGODB_URI !== undefined) current.MONGODB_URI = MONGODB_URI;
    if (NODE_ENV !== undefined) current.NODE_ENV = NODE_ENV;
    if (GEMINI_API_KEYS) {
        const keys = GEMINI_API_KEYS.split('\n').map((k: string) => k.trim()).filter(Boolean);
        keys.forEach((key: string, i: number) => { current[`GEMINI_API_KEY_${i + 1}`] = key; });
    }
    writeEnv(current);
    pushLog('info', 'Configuration saved');
    res.json({ ok: true });
});

router.get('/logs/stream', (req: Request, res: Response): void => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    for (const entry of agentState.logs) res.write(`data: ${JSON.stringify(entry)}\n\n`);

    const handler = (entry: LogEntry) => res.write(`data: ${JSON.stringify(entry)}\n\n`);
    agentState.emitter.on('log', handler);
    req.on('close', () => agentState.emitter.off('log', handler));
});

router.get('/logs', (_req: Request, res: Response): void => {
    res.json(agentState.logs.slice(-100));
});

router.post('/train/youtube', async (req: Request, res: Response): Promise<void> => {
    const { url } = req.body as { url?: string };
    if (!url) { res.status(400).json({ error: 'url required' }); return; }
    pushLog('info', `Training started with YouTube URL: ${url}`);
    try {
        const { Train_Agent_with_Youtube_URL } = await import('../Agent/training/youtubeURL');
        const result = await Train_Agent_with_Youtube_URL(url);
        pushLog('info', 'YouTube training completed');
        res.json({ ok: true, result });
    } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : 'Unknown error';
        pushLog('error', `YouTube training failed: ${msg}`);
        res.status(500).json({ error: msg });
    }
});

router.post('/train/website', async (req: Request, res: Response): Promise<void> => {
    const { url } = req.body as { url?: string };
    if (!url) { res.status(400).json({ error: 'url required' }); return; }
    pushLog('info', `Website scraping started: ${url}`);
    res.json({ ok: true, message: 'Scraping started in background' });
    try {
        const puppeteer = await import('puppeteer');
        const browser = await puppeteer.default.launch({ headless: true });
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
        const text: string = await page.evaluate(() => document.body.innerText);
        await browser.close();
        pushLog('info', `Website scraped: ${text.slice(0, 100)}...`);
    } catch (e: unknown) {
        pushLog('error', `Website scraping failed: ${e instanceof Error ? e.message : 'Unknown error'}`);
    }
});

export default router;
