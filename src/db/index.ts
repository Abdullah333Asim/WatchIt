import 'dotenv/config';
import { drizzle } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema';

const sqlConnectionString = process.env.DATABASE_URL || process.env.SQL_CONNECTION_STRING;
const sqlPortRaw = process.env.SQL_PORT;
const sqlPort = sqlPortRaw ? Number(sqlPortRaw) : undefined;
if (sqlPortRaw && (!Number.isInteger(sqlPort) || sqlPort <= 0)) {
  throw new Error("SQL_PORT must be a positive integer.");
}

const sqlSsl = process.env.SQL_SSL === 'true';
const sqlSslRejectUnauthorized = process.env.SQL_SSL_REJECT_UNAUTHORIZED === 'true';

const poolOptions: pg.PoolConfig = {
  ...(sqlSsl ? { ssl: { rejectUnauthorized: sqlSslRejectUnauthorized } } : {}),
  max: 10,
  connectionTimeoutMillis: 15000,
  idleTimeoutMillis: 20000,
  keepAlive: true,
  keepAliveInitialDelayMillis: 10000,
};

const pool = new pg.Pool(
  sqlConnectionString
    ? {
        connectionString: sqlConnectionString,
        ...poolOptions,
      }
    : {
        host: process.env.SQL_HOST,
        port: sqlPort,
        user: process.env.SQL_USER,
        password: process.env.SQL_PASSWORD,
        database: process.env.SQL_DB_NAME,
        ...poolOptions,
      }
);

pool.on('error', (err) => {
  console.error('Unexpected idle pg client error:', err.message);
});

export const db = drizzle(pool, { schema });
