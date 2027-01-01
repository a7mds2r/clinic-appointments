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

/**
 * Bump this whenever db/schema.mjs changes, so an existing database gets the new
 * statements on its next cold start. It exists so a boot does not have to re-run
 * the whole schema: on a database that has just resumed from scale-to-zero, every
 * statement is a round trip the first patient pays for.
 */
const SCHEMA_VERSION = 2;

const MARKER_SQL = `
create table if not exists schema_meta (
  id integer primary key default 1,
  version integer not null,
  applied_at timestamptz not null default now(),
  constraint schema_meta_single check (id = 1)
);
alter table schema_meta enable row level security;
`;

/**
 * Applies the schema only when this database has not seen this version yet.
 * The check is deliberately allowed to fail: a missing table, a missing
 * schema_meta, or any error at all falls through to applying the full schema,
 * which is idempotent. Assuming the schema is there is the one thing this must
 * never do.
 */
async function ensureSchema(db: Db): Promise<void> {
  try {
    const rows = await db.query<{ version: number }>('select version from schema_meta where id = 1');
    if (Number(rows[0]?.version) === SCHEMA_VERSION) return;
  } catch {
    // no marker table, or no database to read it from: apply everything below
  }
  await db.exec(SCHEMA_SQL_PANEL);
  await db.exec(MARKER_SQL);
  await db.query(
    `insert into schema_meta (id, version) values (1, $1)
     on conflict (id) do update set version = excluded.version, applied_at = now()`,
    [SCHEMA_VERSION],
  );
}

export function getDb(): Promise<Db> {
  if (!globalStore.__clinicDb) {
    globalStore.__clinicDb = (async () => {
      const db = await connect();
      await ensureSchema(db);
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
