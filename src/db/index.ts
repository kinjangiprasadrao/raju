import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 5000,
      allowExitOnIdle: true,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err: Error & { code?: string }) => {
      const msg = err?.message || String(err);
      const isTransientIdleDrop =
        msg.includes('Connection terminated unexpectedly') ||
        msg.includes('terminating connection') ||
        err?.code === 'ECONNRESET' ||
        err?.code === 'EPIPE' ||
        err?.code === '57P01' ||
        err?.code === '57P03';

      if (isTransientIdleDrop) {
        // Cloud SQL scale-to-zero or proxy closed an idle connection; pg.Pool discards it and reconnects lazily.
        console.warn(`SQL pool idle client recycled: ${msg}`);
        return;
      }
      console.error(`SQL pool error: ${msg}`);
    });
  }
  return global._postgresPool;
};

const pool = createPool();
export const db = drizzle(pool, { schema });
