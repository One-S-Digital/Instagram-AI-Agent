import fs from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { createAccessToken, verifyAccessToken } from '../shared/auth';
import { config, type JobType } from '../shared/config';
import { enqueueJob } from '../shared/queue';
import { mongoConnected } from '../shared/mongo';
import { JobModel } from '../models/job';
import { JobLogModel } from '../models/jobLog';
import { getLogs, onLog } from '../shared/logStream';

const router = Router();

// ── In-memory dashboard state ─────────────────────────────────────────────────

let selectedCharacter: string | null = null;

// ── Helpers ───────────────────────────────────────────────────────────────────

const envPath = path.join(process.cwd(), '.env');
const charactersDir = path.join(process.cwd(), 'src', 'Agent', 'characters');

function readEnv(): Record<string, string> {
    if (!fs.existsSync(envPath)) return {};
    const result: Record<string, string> = {};
    for (const line of fs.readFileSync(envPath, 'utf8').split('\n')) {
        const t = line.trim();
        if (!t || t.startsWith('#')) continue;
        const eq = t.indexOf('=');
        if (eq === -1) continue;
        result[t.slice(0, eq).trim()] = t.slice(eq + 1).trim();
    }
    return result;
}

function writeEnv(vars: Record<string, string>): void {
    fs.writeFileSync(envPath, Object.entries(vars).map(([k, v]) => `${k}=${v}`).join('\n') + '\n', 'utf8');
    for (const [k, v] of Object.entries(vars)) process.env[k] = v;
}

// ── Public routes ─────────────────────────────────────────────────────────────

router.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({ status: 'ok', mongo: mongoConnected() });
});

router.post('/auth/login', (req: Request, res: Response) => {
    const username = String(req.body?.username ?? '');
    const password = String(req.body?.password ?? '');

    if (username !== config.adminUsername || password !== config.adminPassword) {
        res.status(401).json({ message: 'Invalid credentials' });
        return;
    }

    const accessToken = createAccessToken(username);
    res.status(200).json({ accessToken, tokenType: 'Bearer' });
});

// ── Auth middleware ───────────────────────────────────────────────────────────

const auth: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
    const header = req.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token || !verifyAccessToken(token)) {
        res.status(401).json({ message: 'Unauthorized' });
        return;
    }
    next();
};

const requireMongo: RequestHandler = (_req: Request, res: Response, next: NextFunction) => {
    if (!mongoConnected()) {
        res.status(503).json({ message: 'MongoDB not connected. Set MONGODB_URI in Config to enable job queue.' });
        return;
    }
    next();
};

// ── Job queue routes (need MongoDB) ──────────────────────────────────────────

router.get('/jobs', auth, requireMongo, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const limit = Math.min(Number(req.query.limit ?? 20), 100);
        const jobs = await JobModel.find().sort({ createdAt: -1 }).limit(limit).lean();
        res.status(200).json(jobs.map((j) => ({
            id: String(j._id),
            type: j.type,
            status: j.status,
            attempts: j.attempts,
            payload: j.payload,
            createdAt: j.createdAt,
            startedAt: j.startedAt,
            finishedAt: j.finishedAt,
            lastError: j.lastError,
        })));
    } catch (error) {
        next(error);
    }
});

router.post('/jobs', auth, requireMongo, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const allowedTypes: JobType[] = ['runHashtagEngagement', 'processPostUrl', 'loginAndSaveSession'];
        const type = req.body?.type as JobType | undefined;
        if (!type || !allowedTypes.includes(type)) {
            res.status(400).json({ message: 'Invalid job type' });
            return;
        }
        const payload = (req.body?.payload ?? {}) as Record<string, unknown>;
        const job = await enqueueJob({ type, payload });
        res.status(202).json({ id: job._id.toString(), status: job.status });
    } catch (error) {
        next(error);
    }
});

router.get('/jobs/:id', auth, requireMongo, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            res.status(400).json({ message: 'Invalid job id' });
            return;
        }
        const job = (await JobModel.findById(id).lean()) as Record<string, unknown> | null;
        if (!job) {
            res.status(404).json({ message: 'Job not found' });
            return;
        }
        const logs = await JobLogModel.find({ jobId: job._id }).sort({ createdAt: 1 }).lean();
        res.status(200).json({
            id: String(job._id),
            type: job.type,
            status: job.status,
            attempts: job.attempts,
            maxAttempts: job.maxAttempts,
            lastError: job.lastError,
            payload: job.payload,
            logs: logs.map((l) => ({ level: l.level, message: l.message, createdAt: l.createdAt })),
            createdAt: job.createdAt,
            startedAt: job.startedAt,
            finishedAt: job.finishedAt,
        });
    } catch (error) {
        next(error);
    }
});

// ── Dashboard routes ──────────────────────────────────────────────────────────

router.get('/dashboard/status', auth, (_req: Request, res: Response) => {
    res.json({ character: selectedCharacter, mongoConnected: mongoConnected() });
});

// Characters

router.get('/dashboard/characters', auth, (_req: Request, res: Response) => {
    try {
        const buildDir = path.join(process.cwd(), 'build', 'Agent', 'characters');
        const dir = fs.existsSync(buildDir) ? buildDir : charactersDir;
        const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')) : [];
        const characters = files.map((file) => {
            try {
                const data = JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) as Record<string, unknown>;
                const bio = (data.bio as string[] | undefined)?.[0] ?? '';
                const clients = (data.clients as string[] | undefined) ?? [];
                return { file, name: (data.name as string) || file, clients, bio };
            } catch {
                return { file, name: file, clients: [], bio: '' };
            }
        });
        res.json({ characters, selected: selectedCharacter });
    } catch (e) {
        res.status(500).json({ error: e instanceof Error ? e.message : 'Unknown error' });
    }
});

router.post('/dashboard/characters/select', auth, (req: Request, res: Response) => {
    const { file } = req.body as { file?: string };
    if (!file) { res.status(400).json({ error: 'file required' }); return; }
    selectedCharacter = file;
    res.json({ ok: true });
});

router.post('/dashboard/characters/create', auth, (req: Request, res: Response) => {
    const { name, bio, style, topics } = req.body as {
        name?: string; bio?: string; style?: string; topics?: string;
    };
    if (!name) { res.status(400).json({ error: 'name required' }); return; }
    const filename = name.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9-]/g, '') + '.character.json';
    const data = {
        name,
        clients: ['Instagram'],
        settings: { voice: { model: 'en_US-male-medium' } },
        bio: bio ? [bio] : [],
        lore: [],
        knowledge: [],
        messageExamples: [],
        postExamples: [],
        topics: topics ? topics.split(',').map((t) => t.trim()).filter(Boolean) : [],
        style: { all: style ? [style] : ['friendly', 'concise'], chat: [], post: [] },
        adjectives: [],
    };
    fs.mkdirSync(charactersDir, { recursive: true });
    fs.writeFileSync(path.join(charactersDir, filename), JSON.stringify(data, null, 2));
    res.json({ ok: true, file: filename });
});

// Config

router.get('/dashboard/config', auth, (_req: Request, res: Response) => {
    const env = readEnv();
    res.json({
        IGusername:                    env.IGusername ?? '',
        IGpassword:                    env.IGpassword ? '••••••••' : '',
        MONGODB_URI:                   env.MONGODB_URI ?? '',
        JWT_SECRET:                    env.JWT_SECRET ? '••••••••' : '',
        ADMIN_USERNAME:                env.ADMIN_USERNAME ?? '',
        ADMIN_PASSWORD:                env.ADMIN_PASSWORD ? '••••••••' : '',
        OPENROUTER_API_KEY:            env.OPENROUTER_API_KEY ? '••••••••' : '',
        OPENROUTER_FREE_MODELS:        env.OPENROUTER_FREE_MODELS ?? '',
        OPENROUTER_PAID_FALLBACK_MODELS: env.OPENROUTER_PAID_FALLBACK_MODELS ?? '',
        OPENROUTER_SITE_URL:           env.OPENROUTER_SITE_URL ?? '',
        OPENROUTER_APP_NAME:           env.OPENROUTER_APP_NAME ?? '',
        NODE_ENV:                      env.NODE_ENV ?? 'production',
    });
});

router.post('/dashboard/config', auth, (req: Request, res: Response) => {
    const body = req.body as Record<string, string | undefined>;
    const current = readEnv();
    const masked = (v: string | undefined) => v === undefined || v.includes('•');

    if (body.IGusername !== undefined) current.IGusername = body.IGusername;
    if (!masked(body.IGpassword)) current.IGpassword = body.IGpassword!;
    if (body.MONGODB_URI !== undefined) current.MONGODB_URI = body.MONGODB_URI;
    if (!masked(body.JWT_SECRET)) current.JWT_SECRET = body.JWT_SECRET!;
    if (body.ADMIN_USERNAME !== undefined) current.ADMIN_USERNAME = body.ADMIN_USERNAME;
    if (!masked(body.ADMIN_PASSWORD)) current.ADMIN_PASSWORD = body.ADMIN_PASSWORD!;
    if (!masked(body.OPENROUTER_API_KEY)) current.OPENROUTER_API_KEY = body.OPENROUTER_API_KEY!;
    if (body.OPENROUTER_FREE_MODELS !== undefined) current.OPENROUTER_FREE_MODELS = body.OPENROUTER_FREE_MODELS;
    if (body.OPENROUTER_PAID_FALLBACK_MODELS !== undefined) current.OPENROUTER_PAID_FALLBACK_MODELS = body.OPENROUTER_PAID_FALLBACK_MODELS;
    if (body.OPENROUTER_SITE_URL !== undefined) current.OPENROUTER_SITE_URL = body.OPENROUTER_SITE_URL;
    if (body.OPENROUTER_APP_NAME !== undefined) current.OPENROUTER_APP_NAME = body.OPENROUTER_APP_NAME;
    if (body.NODE_ENV !== undefined) current.NODE_ENV = body.NODE_ENV;

    writeEnv(current);
    res.json({ ok: true });
});

// Live log stream (SSE)

router.get('/dashboard/logs/stream', (req: Request, res: Response) => {
    // EventSource can't set headers, so also accept token via query param
    const header = req.headers.authorization;
    const qToken = typeof req.query.token === 'string' ? req.query.token : '';
    const rawToken = header?.startsWith('Bearer ') ? header.slice(7) : qToken;
    if (!rawToken || !verifyAccessToken(rawToken)) { res.status(401).end(); return; }
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    for (const entry of getLogs()) res.write(`data: ${JSON.stringify(entry)}\n\n`);

    const off = onLog((entry) => res.write(`data: ${JSON.stringify(entry)}\n\n`));
    req.on('close', off);
});

// Training

router.post('/train/youtube', auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { url } = req.body as { url?: string };
        if (!url) { res.status(400).json({ error: 'url required' }); return; }
        const { Train_Agent_with_Youtube_URL } = await import('../Agent/training/youtubeURL');
        const result = await Train_Agent_with_Youtube_URL(url);
        res.json({ ok: true, result });
    } catch (error) {
        next(error);
    }
});

router.post('/train/website', auth, async (req: Request, res: Response, next: NextFunction) => {
    try {
        const { url } = req.body as { url?: string };
        if (!url) { res.status(400).json({ error: 'url required' }); return; }
        res.json({ ok: true, message: 'Scraping started in background' });
        const puppeteer = await import('puppeteer');
        const browser = await puppeteer.default.launch({ headless: true });
        const page = await browser.newPage();
        await page.goto(url, { waitUntil: 'networkidle2', timeout: 30000 });
        await browser.close();
    } catch (error) {
        next(error);
    }
});

export default router;
