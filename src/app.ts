import express, { Application } from 'express';
import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import helmet from 'helmet';
import path from 'path';

import logger, { setupErrorHandlers } from './config/logger';
import { connectDB } from './config/db';
import dashboardRouter, { pushLog } from './routes/dashboard';

setupErrorHandlers();
dotenv.config();

const app: Application = express();

// Only connect to DB when a URI is configured
if (process.env.MONGODB_URI) connectDB();

// Patch logger so all log calls also stream to the dashboard
const origInfo  = logger.info.bind(logger);
const origWarn  = logger.warn.bind(logger);
const origError = logger.error.bind(logger);
(logger as any).info  = (msg: unknown, ...rest: unknown[]) => { (origInfo as (...a: unknown[]) => void)(msg, ...rest);  pushLog('info',  String(msg)); };
(logger as any).warn  = (msg: unknown, ...rest: unknown[]) => { (origWarn as (...a: unknown[]) => void)(msg, ...rest);  pushLog('warn',  String(msg)); };
(logger as any).error = (msg: unknown, ...rest: unknown[]) => { (origError as (...a: unknown[]) => void)(msg, ...rest); pushLog('error', String(msg)); };

// Security headers — allow SSE and dashboard assets
app.use(helmet({
    xssFilter: true,
    noSniff: true,
    contentSecurityPolicy: false, // relax for dashboard Google Fonts
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true, limit: '5mb' }));
app.use(cookieParser());

// Serve the dashboard static files
app.use(express.static(path.join(process.cwd(), 'public')));

// API routes
app.use('/api', dashboardRouter);

// Fallback: serve index.html for any non-API route
app.get('*', (_req, res) => {
    res.sendFile(path.join(process.cwd(), 'public', 'index.html'));
});

export default app;
