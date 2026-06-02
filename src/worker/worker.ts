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
    } else {
      throw new Error(`Unsupported job type: ${String(job.type)}`);
    }

    await completeJob(job._id);
    await appendJobLog(job._id, `Job ${job._id.toString()} completed.`);
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : String(error);

    try {
      await appendJobLog(job._id, `Job failed: ${errorMessage}`, 'error');
    } catch (logError) {
      logger.error('Failed to append job error log', logError);
    }

    await failJob(job._id, errorMessage);
  }
};

const workerLoop = async (): Promise<void> => {
  while (true) {
    try {
      await poll();
    } catch (error) {
      logger.error('Worker polling error', error);
    }

    await new Promise((resolve) => setTimeout(resolve, config.workerPollMs));
  }
};

const startWorker = async () => {
  await connectMongo();
  logger.info('Worker started. Polling queue...');
  await workerLoop();
};

startWorker().catch((error) => {
  logger.error('Worker failed to start', error);
  process.exit(1);
});
