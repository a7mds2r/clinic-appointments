import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_SQL_FULL } from '../../db/schema.mjs';

export type Row = Record<string, unknown>;

export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
}

const globalStore = globalThis as unknown as { __clinicDb?: Promise<Db> };

async function connect(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (url) {
    const { Pool } = await import('pg');
    const pool = new Pool({
      connectionString: url,
      max: 3,
      ssl: /localhost|127\.0\.0\.1/.test(url) ? undefined : { rejectUnauthorized: false },
    });
    return {
      query: async <T,>(sql: string, params: unknown[] = []) => (await pool.query(sql, params as unknown[])).rows as T[],
      exec: async (sql: string) => {
        await pool.query(sql);
      },
    };
  }

  const { PGlite } = await import('@electric-sql/pglite');
  const dir = process.env.PGLITE_DIR || path.join(process.cwd(), '.data', 'pgdata');
  fs.mkdirSync(dir, { recursive: true });
  const client = new PGlite(dir);
  await client.waitReady;
  return {
    query: async <T,>(sql: string, params: unknown[] = []) =>
      (await client.query(sql, params as never[])).rows as T[],
    exec: async (sql: string) => {
      await client.exec(sql);
    },
  };
}

export function getDb(): Promise<Db> {
  if (!globalStore.__clinicDb) {
    globalStore.__clinicDb = (async () => {
      const db = await connect();
      await db.exec(SCHEMA_SQL_FULL);
      return db;
    })();
  }
  return globalStore.__clinicDb;
}

export async function q<T = Row>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = await getDb();
  return db.query<T>(sql, params);
}

export async function q1<T = Row>(sql: string, params: unknown[] = []): Promise<T | null> {
  const rows = await q<T>(sql, params);
  return rows[0] ?? null;
}
