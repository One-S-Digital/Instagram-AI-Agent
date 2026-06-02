import fs from 'fs/promises';
import path from 'path';
import { appendJobLog } from '../shared/queue';
import { config } from '../shared/config';
import type mongoose from 'mongoose';

const delay = async (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const ensureCookieDir = async () => {
  await fs.mkdir(config.cookieDir, { recursive: true });
};

const safeAccountName = (account: string): string => {
  const cleaned = account.trim().replace(/[^a-zA-Z0-9_-]/g, '_');
  if (!cleaned) {
    return 'default';
  }
  return cleaned;
};

export const runHashtagEngagement = async (jobId: mongoose.Types.ObjectId, payload: Record<string, unknown>) => {
  const hashtag = String(payload.hashtag ?? 'technology');
  const rawMaxPosts = Number(payload.maxPosts ?? 3);
  const maxPosts = Number.isFinite(rawMaxPosts) ? Math.min(Math.max(Math.floor(rawMaxPosts), 1), 50) : 3;
  await appendJobLog(jobId, `Starting hashtag engagement for #${hashtag}.`);

  for (let index = 1; index <= maxPosts; index += 1) {
    await delay(1000);
    await appendJobLog(jobId, `Processed simulated hashtag post ${index}/${maxPosts} for #${hashtag}.`);
  }

  await appendJobLog(jobId, `Completed hashtag engagement for #${hashtag}.`);
};

export const processPostUrl = async (jobId: mongoose.Types.ObjectId, payload: Record<string, unknown>) => {
  const postUrl = String(payload.postUrl ?? '');
  if (!postUrl) {
    throw new Error('payload.postUrl is required for processPostUrl');
  }

  await appendJobLog(jobId, `Starting processPostUrl for ${postUrl}.`);
  await delay(1200);
  await appendJobLog(jobId, `Generated comment draft for ${postUrl}.`);
  await delay(800);
  await appendJobLog(jobId, `Completed processPostUrl for ${postUrl}.`);
};

export const loginAndSaveSession = async (jobId: mongoose.Types.ObjectId, payload: Record<string, unknown>) => {
  await ensureCookieDir();
  const account = safeAccountName(String(payload.account ?? 'default'));
  const cookiePath = path.resolve(config.cookieDir, `${account}.json`);
  const cookieDirResolved = path.resolve(config.cookieDir);
  if (!cookiePath.startsWith(`${cookieDirResolved}${path.sep}`) && cookiePath !== path.join(cookieDirResolved, `${account}.json`)) {
    throw new Error('Invalid account name for cookie path');
  }

  await appendJobLog(jobId, `Refreshing session for account ${account}.`);

  const cookieData = {
    account,
    refreshedAt: new Date().toISOString(),
    note: 'V1 persisted session placeholder',
  };

  await fs.writeFile(cookiePath, JSON.stringify(cookieData, null, 2), 'utf8');
  await appendJobLog(jobId, `Session persisted to ${cookiePath}.`);
};
