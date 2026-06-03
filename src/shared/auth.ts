import crypto from 'crypto';
import { config } from './config';

interface TokenPayload {
  sub: string;
  exp: number;
}

const encode = (value: string) => Buffer.from(value).toString('base64url');
const decode = (value: string) => Buffer.from(value, 'base64url').toString('utf8');

export const createAccessToken = (subject: string): string => {
  const payload: TokenPayload = {
    sub: subject,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 8,
  };

  const payloadStr = JSON.stringify(payload);
  const signature = crypto.createHmac('sha256', config.apiTokenSecret).update(payloadStr).digest('base64url');
  return `${encode(payloadStr)}.${signature}`;
};

export const verifyAccessToken = (token: string): TokenPayload | null => {
  const [payloadEncoded, signature] = token.split('.');
  if (!payloadEncoded || !signature) {
    return null;
  }

  const payloadStr = decode(payloadEncoded);
  const expected = crypto.createHmac('sha256', config.apiTokenSecret).update(payloadStr).digest('base64url');

  const expectedBuffer = Buffer.from(expected);
  const signatureBuffer = Buffer.from(signature);
  if (expectedBuffer.length !== signatureBuffer.length || !crypto.timingSafeEqual(expectedBuffer, signatureBuffer)) {
    return null;
  }

  let payload: TokenPayload;
  try {
    payload = JSON.parse(payloadStr) as TokenPayload;
  } catch {
    return null;
  }

  if (payload.exp < Math.floor(Date.now() / 1000)) {
    return null;
  }

  return payload;
};
