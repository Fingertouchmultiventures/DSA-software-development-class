import { createHmac, timingSafeEqual } from 'node:crypto';

function sign(value, secret) {
  return createHmac('sha256', secret).update(value).digest('base64url');
}

export function createTicketToken(reference, secret, issuedAt = Date.now()) {
  if (typeof secret !== 'string' || secret.length < 32) {
    throw new TypeError('Ticket token secret must contain at least 32 characters');
  }
  const payload = Buffer.from(JSON.stringify({ reference, issuedAt })).toString('base64url');
  const signature = sign(payload, secret);
  return `${payload}.${signature}`;
}

export function verifyTicketToken(token, secret) {
  if (typeof token !== 'string' || token.length > 512 || typeof secret !== 'string' || secret.length < 32) return undefined;
  const [payload, supplied, extra] = token.split('.');
  if (!payload || !supplied || extra !== undefined) return undefined;
  const expected = Buffer.from(sign(payload, secret));
  const actual = Buffer.from(supplied);
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return undefined;
  try {
    const value = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof value.reference !== 'string' || !Number.isSafeInteger(value.issuedAt)) return undefined;
    return value;
  } catch {
    return undefined;
  }
}
