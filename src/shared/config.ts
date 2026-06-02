import dotenv from 'dotenv';

dotenv.config();

const required = (value: string | undefined, name: string): string => {
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
};

export const config = {
  nodeEnv: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  mongoUri: required(process.env.MONGODB_URI, 'MONGODB_URI'),
  queueName: process.env.QUEUE_NAME ?? 'instagram-jobs',
  apiTokenSecret: required(process.env.JWT_SECRET, 'JWT_SECRET'),
  adminUsername: process.env.ADMIN_USERNAME ?? 'admin',
  adminPassword: required(process.env.ADMIN_PASSWORD, 'ADMIN_PASSWORD'),
  cookieDir: process.env.COOKIE_DIR ?? '/data/cookies',
  workerPollMs: Number(process.env.WORKER_POLL_MS ?? 3000),
  staleJobThresholdMs: Number(process.env.STALE_JOB_THRESHOLD_MS ?? 10 * 60 * 1000),
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? '*',
};

export type JobType = 'runHashtagEngagement' | 'processPostUrl' | 'loginAndSaveSession';
