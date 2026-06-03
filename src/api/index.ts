import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import path from 'path';
import { config } from '../shared/config';
import { connectMongo } from '../shared/mongo';
import { pushLog } from '../shared/logStream';
import routes from './routes';
import logger from '../config/logger';

const startApi = async () => {
    if (config.mongoUri) {
        await connectMongo();
    } else {
        logger.warn('MONGODB_URI not set — job queue features are disabled.');
    }

    // Patch Winston so every log line also streams to the dashboard SSE feed
    const origInfo  = logger.info.bind(logger) as (...a: unknown[]) => void;
    const origWarn  = logger.warn.bind(logger) as (...a: unknown[]) => void;
    const origError = logger.error.bind(logger) as (...a: unknown[]) => void;
    (logger as unknown as Record<string, unknown>).info  = (msg: unknown, ...r: unknown[]) => { origInfo(msg, ...r);  pushLog('info',  String(msg)); };
    (logger as unknown as Record<string, unknown>).warn  = (msg: unknown, ...r: unknown[]) => { origWarn(msg, ...r);  pushLog('warn',  String(msg)); };
    (logger as unknown as Record<string, unknown>).error = (msg: unknown, ...r: unknown[]) => { origError(msg, ...r); pushLog('error', String(msg)); };

    const app = express();

    app.use(helmet({ contentSecurityPolicy: false }));

    app.use((req, res, next) => {
        const origin = config.frontendOrigin;
        if (origin === '*') {
            res.setHeader('Access-Control-Allow-Origin', '*');
        } else if (req.headers.origin === origin) {
            res.setHeader('Access-Control-Allow-Origin', origin);
            res.setHeader('Vary', 'Origin');
        }
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
        if (req.method === 'OPTIONS') { res.status(204).end(); return; }
        next();
    });

    app.use(express.json({ limit: '5mb' }));
    app.use(express.urlencoded({ extended: false, limit: '5mb' }));
    app.use(cookieParser());

    // Serve the dashboard
    app.use(express.static(path.join(process.cwd(), 'public')));

    app.use('/', routes);

    // SPA fallback — serve the dashboard for any unmatched non-API route
    app.get('*', (_req, res) => {
        res.sendFile(path.join(process.cwd(), 'public', 'index.html'));
    });

    app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
        logger.error('Unhandled API error', err);
        res.status(500).json({ message: 'Internal server error' });
    });

    app.listen(config.port, () => {
        logger.info(`Riona dashboard running → http://localhost:${config.port}`);
    });
};

startApi().catch((error) => {
    logger.error('Failed to start API service', error);
    process.exit(1);
});
