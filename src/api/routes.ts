import mongoose from 'mongoose';
import { Router, type Request, type Response, type NextFunction, type RequestHandler } from 'express';
import { createAccessToken, verifyAccessToken } from '../shared/auth';
import { config, type JobType } from '../shared/config';
import { enqueueJob } from '../shared/queue';
import { JobModel } from '../models/job';
import { JobLogModel } from '../models/jobLog';

const router = Router();

router.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({ status: 'ok' });
});

router.post('/auth/login', (req: Request, res: Response) => {
  const username = String(req.body?.username ?? '');
  const password = String(req.body?.password ?? '');

  if (username !== config.adminUsername || password !== config.adminPassword) {
    res.status(401).json({ message: 'Invalid credentials' });
    return;
  }

  const accessToken = createAccessToken(username);
  res.status(200).json({ accessToken, tokenType: 'Bearer' });
});

const authMiddleware: RequestHandler = (req: Request, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token || !verifyAccessToken(token)) {
    res.status(401).json({ message: 'Unauthorized' });
    return;
  }

  next();
};

router.post('/jobs', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const allowedTypes: JobType[] = ['runHashtagEngagement', 'processPostUrl', 'loginAndSaveSession'];
    const type = req.body?.type as JobType | undefined;
    if (!type || !allowedTypes.includes(type)) {
      res.status(400).json({ message: 'Invalid job type' });
      return;
    }

    const payload = (req.body?.payload ?? {}) as Record<string, unknown>;
    const job = await enqueueJob({ type, payload });
    res.status(202).json({ id: job._id.toString(), status: job.status });
  } catch (error) {
    next(error);
  }
});

router.get('/jobs/:id', authMiddleware, async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      res.status(400).json({ message: 'Invalid job id' });
      return;
    }

    const job = (await JobModel.findById(id).lean()) as Record<string, unknown> | null;
    if (!job) {
      res.status(404).json({ message: 'Job not found' });
      return;
    }

    const logs = await JobLogModel.find({ jobId: job._id }).sort({ createdAt: 1 }).lean();
    res.status(200).json({
      id: String(job._id),
      type: job.type,
      status: job.status,
      attempts: job.attempts,
      maxAttempts: job.maxAttempts,
      lastError: job.lastError,
      payload: job.payload,
      logs: logs.map((log) => ({
        level: log.level,
        message: log.message,
        createdAt: log.createdAt,
      })),
      createdAt: job.createdAt,
      startedAt: job.startedAt,
      finishedAt: job.finishedAt,
    });
  } catch (error) {
    next(error);
  }
});

export default router;
