import mongoose from 'mongoose';
import { JobModel } from '../models/job';
import { JobLogModel } from '../models/jobLog';
import type { JobType } from './config';
import { config } from './config';

export interface CreateJobInput {
  type: JobType;
  payload: Record<string, unknown>;
  maxAttempts?: number;
}

export const enqueueJob = async (input: CreateJobInput) => {
  return JobModel.create({
    type: input.type,
    payload: input.payload,
    maxAttempts: input.maxAttempts ?? 3,
    status: 'queued',
  });
};

export const claimNextJob = async () => {
  const staleCutoff = new Date(Date.now() - config.staleJobThresholdMs);
  return JobModel.findOneAndUpdate(
    {
      $or: [
        { status: 'queued' },
        { status: 'running', startedAt: { $lt: staleCutoff } },
      ],
      $expr: { $lt: ['$attempts', '$maxAttempts'] },
    },
    {
      $set: { status: 'running', startedAt: new Date() },
      $inc: { attempts: 1 },
    },
    { sort: { createdAt: 1 }, new: true }
  );
};

export const completeJob = async (jobId: mongoose.Types.ObjectId) => {
  await JobModel.findByIdAndUpdate(jobId, { status: 'completed', finishedAt: new Date(), lastError: null });
};

export const failJob = async (jobId: mongoose.Types.ObjectId, error: string) => {
  const job = await JobModel.findById(jobId);
  if (!job) {
    return;
  }

  const willRetry = job.attempts < job.maxAttempts;
  await JobModel.findByIdAndUpdate(jobId, {
    status: willRetry ? 'queued' : 'failed',
    lastError: error,
    ...(willRetry ? {} : { finishedAt: new Date() }),
  });
};

export const appendJobLog = async (jobId: mongoose.Types.ObjectId, message: string, level: 'info' | 'error' = 'info') => {
  await JobLogModel.create({ jobId, message, level });
};
