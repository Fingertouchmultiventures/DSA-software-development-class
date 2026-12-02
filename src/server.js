import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATABASE_PATH, getPort } from './config.js';
import { createHttpServer } from './http/app.js';
import { createSqliteRepository } from './repositories/sqlite.js';
import { createWaitlistService } from './services/waitlistService.js';
import { runMaintenance } from './jobs/maintenance.js';

export function startServer(port = getPort(), {
  databasePath = DATABASE_PATH,
  authSecret = process.env.AUTH_TOKEN_SECRET,
  ticketSecret = process.env.TICKET_TOKEN_SECRET,
} = {}) {
  if (typeof authSecret !== 'string' || authSecret.length < 32) {
    throw new Error('Set AUTH_TOKEN_SECRET to a random value of at least 32 characters');
  }
  if (typeof ticketSecret !== 'string' || ticketSecret.length < 32) {
    throw new Error('Set TICKET_TOKEN_SECRET to a different random value of at least 32 characters');
  }
  if (authSecret === ticketSecret) {
    throw new Error('AUTH_TOKEN_SECRET and TICKET_TOKEN_SECRET must be different values');
  }
  const repository = createSqliteRepository({ path: databasePath });
  const server = createHttpServer({ repository, authSecret, ticketSecret });
  const waitlistService = createWaitlistService({ repository });
  const maintenanceTimer = setInterval(() => {
    runMaintenance({ repository, waitlistService }).catch((error) => {
      console.error('Maintenance job failed:', error);
    });
  }, 60_000);
  maintenanceTimer.unref();
  server.once('close', () => {
    clearInterval(maintenanceTimer);
    repository.close();
  });
  server.listen(port, () => {
    console.log(`Event Ticketing server listening on port ${server.address().port}`);
  });
  return server;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  startServer();
}