import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { config } from '../shared/config';
import { connectMongo } from '../shared/mongo';
import routes from './routes';
import logger from '../config/logger';

const startApi = async () => {
  await connectMongo();

  const app = express();
  app.use(helmet());
  app.use((req, res, next) => {
    const origin = config.frontendOrigin;
    if (origin === '*') {
      res.setHeader('Access-Control-Allow-Origin', '*');
    } else if (req.headers.origin === origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }

    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  });
  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: false }));
  app.use(cookieParser());

  app.use('/', routes);

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    logger.error('Unhandled API error', err);
    res.status(500).json({ message: 'Internal server error' });
  });

  app.listen(config.port, () => {
    logger.info(`API listening on port ${config.port}`);
  });
};

startApi().catch((error) => {
  logger.error('Failed to start API service', error);
  process.exit(1);
});
