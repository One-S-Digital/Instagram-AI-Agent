import mongoose, { InferSchemaType } from 'mongoose';
import type { JobType } from '../shared/config';

const jobStatusValues = ['queued', 'running', 'completed', 'failed'] as const;

const jobSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      enum: ['runHashtagEngagement', 'processPostUrl', 'loginAndSaveSession'],
      required: true,
    },
    payload: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
    },
    status: {
      type: String,
      enum: jobStatusValues,
      default: 'queued',
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      default: 3,
    },
    startedAt: Date,
    finishedAt: Date,
    lastError: String,
  },
  { timestamps: true }
);

export type JobDoc = InferSchemaType<typeof jobSchema> & { _id: mongoose.Types.ObjectId; type: JobType };

export const JobModel = mongoose.models.Job ?? mongoose.model('Job', jobSchema);
