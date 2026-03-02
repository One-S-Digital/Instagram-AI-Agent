import logger from '../config/logger';
import { connectMongo } from '../shared/mongo';
import { claimNextJob, completeJob, failJob, appendJobLog } from '../shared/queue';
import { config } from '../shared/config';
import { loginAndSaveSession, processPostUrl, runHashtagEngagement } from './instagram';

const poll = async (): Promise<void> => {
  const job = await claimNextJob();
  if (!job) {
    return;
  }

  try {
    await appendJobLog(job._id, `Job ${job._id.toString()} started as type ${job.type}.`);
    if (job.type === 'runHashtagEngagement') {
      await runHashtagEngagement(job._id, job.payload as Record<string, unknown>);
    } else if (job.type === 'processPostUrl') {
      await processPostUrl(job._id, job.payload as Record<string, unknown>);
    } else if (job.type === 'loginAndSaveSession') {
      await loginAndSaveSession(job._id, job.payload as Record<string, unknown>);
    }

    await completeJob(job._id);
    await appendJobLog(job._id, `Job ${job._id.toString()} completed.`);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);
    await appendJobLog(job._id, `Job failed: ${errorMessage}`, 'error');
    await failJob(job._id, errorMessage);
  }
};

const startWorker = async () => {
  await connectMongo();
  logger.info('Worker started. Polling queue...');

  setInterval(() => {
    poll().catch((error) => {
      logger.error('Worker polling error', error);
    });
  }, config.workerPollMs);
};

startWorker().catch((error) => {
  logger.error('Worker failed to start', error);
  process.exit(1);
});
