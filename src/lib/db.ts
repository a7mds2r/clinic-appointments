import fs from 'node:fs';
import path from 'node:path';
import { SCHEMA_SQL_PANEL } from '../../db/schema.mjs';

export type Row = Record<string, unknown>;

export interface Tx {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Db {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  exec(sql: string): Promise<void>;
  transaction<T>(work: (tx: Tx) => Promise<T>): Promise<T>;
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
      transaction: async <T,>(work: (tx: Tx) => Promise<T>) => {
        const client = await pool.connect();
        try {
          await client.query('begin');
          const result = await work({
            query: async <R,>(sql: string, params: unknown[] = []) =>
              (await client.query(sql, params as unknown[])).rows as R[],
          });
          await client.query('commit');
          return result;
        } catch (error) {
          await client.query('rollback').catch(() => undefined);
          throw error;
        } finally {
          client.release();
        }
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
    transaction: async <T,>(work: (tx: Tx) => Promise<T>) =>
      client.transaction(async (trx) =>
        work({
          query: async <R,>(sql: string, params: unknown[] = []) =>
            (await trx.query(sql, params as never[])).rows as R[],
        }),
      ),
  };
}

export function getDb(): Promise<Db> {
  if (!globalStore.__clinicDb) {
    globalStore.__clinicDb = (async () => {
      const db = await connect();
      await db.exec(SCHEMA_SQL_PANEL);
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

/** One atomic unit: either every statement lands or none of them does. */
export async function withTx<T>(work: (tx: Tx) => Promise<T>): Promise<T> {
  const db = await getDb();
  return db.transaction(work);
}
