import dotenv from 'dotenv';

dotenv.config();

export const config = {
    nodeEnv: process.env.NODE_ENV ?? 'development',
    port: Number(process.env.PORT ?? 3000),
    mongoUri: process.env.MONGODB_URI ?? '',
    queueName: process.env.QUEUE_NAME ?? 'instagram-jobs',
    apiTokenSecret: process.env.JWT_SECRET ?? 'dev-secret-change-me-in-env',
    adminUsername: process.env.ADMIN_USERNAME ?? 'admin',
    adminPassword: process.env.ADMIN_PASSWORD ?? 'admin',
    cookieDir: process.env.COOKIE_DIR ?? '/data/cookies',
    workerPollMs: Number(process.env.WORKER_POLL_MS ?? 3000),
    staleJobThresholdMs: Number(process.env.STALE_JOB_THRESHOLD_MS ?? 10 * 60 * 1000),
    frontendOrigin: process.env.FRONTEND_ORIGIN ?? '*',
};

export type JobType = 'runHashtagEngagement' | 'processPostUrl' | 'loginAndSaveSession';
