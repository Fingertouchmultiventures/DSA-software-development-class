import { createHmac, timingSafeEqual } from 'node:crypto';

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}

function signature(input, secret) {
  return createHmac('sha256', secret).update(input).digest();
}

export function signToken(payload, secret, { expiresInSeconds = 3600, now = Date.now() } = {}) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('Auth token secret must contain at least 32 characters');
  }
  const header = encode({ alg: 'HS256', typ: 'JWT' });
  const body = encode({ ...payload, iat: Math.floor(now / 1000), exp: Math.floor(now / 1000) + expiresInSeconds });
  const signingInput = `${header}.${body}`;
  return `${signingInput}.${signature(signingInput, secret).toString('base64url')}`;
}

export function verifyToken(token, secret, { now = Date.now() } = {}) {
  if (typeof token !== 'string' || typeof secret !== 'string' || secret.length < 32) {
    throw new Error('Invalid token');
  }
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('Invalid token');
  try {
    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    if (header.alg !== 'HS256' || typeof payload.exp !== 'number' || payload.exp <= Math.floor(now / 1000)) {
      throw new Error('Invalid token');
    }
    const expected = signature(`${parts[0]}.${parts[1]}`, secret);
    const actual = Buffer.from(parts[2], 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) throw new Error('Invalid token');
    return payload;
  } catch {
    throw new Error('Invalid token');
  }
}
