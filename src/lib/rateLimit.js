export function createRateLimiter({ limit, windowMs, now = () => Date.now() }) {
  const clients = new Map();
  return function isAllowed(key) {
    const time = now();
    for (const [client, state] of clients) {
      if (state.resetAt <= time) clients.delete(client);
    }
    const current = clients.get(key);
    if (!current || current.resetAt <= time) {
      clients.set(key, { count: 1, resetAt: time + windowMs });
      return true;
    }
    if (current.count >= limit) return false;
    current.count += 1;
    return true;
  };
}
