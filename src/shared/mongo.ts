import mongoose from 'mongoose';
import { config } from './config';
import logger from '../config/logger';

let isConnected = false;

export const connectMongo = async (): Promise<void> => {
  if (isConnected) {
    return;
  }

  await mongoose.connect(config.mongoUri);
  isConnected = true;
  logger.info('MongoDB connected for V1 runtime.');
};
