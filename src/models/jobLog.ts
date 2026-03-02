import mongoose from 'mongoose';

const jobLogSchema = new mongoose.Schema(
  {
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true,
      index: true,
    },
    level: {
      type: String,
      enum: ['info', 'error'],
      default: 'info',
    },
    message: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

export const JobLogModel = mongoose.models.JobLog ?? mongoose.model('JobLog', jobLogSchema);
