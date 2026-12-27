import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { Pool } from 'pg';
import { env } from '../config/env';
import { logger } from '../config/logger';

/**
 * Idempotent migration runner: applies every *.sql file under
 * api/migrations/ in filename order, tracking what's already been applied
 * in a schema_migrations table so re-running is always safe. Each
 * migration file runs in its own transaction — a failure partway through
 * one file rolls back just that file, not everything already applied.
 */
async function runMigrations(): Promise<void> {
  const pool = new Pool({ connectionString: env.DATABASE_URL });
  const client = await pool.connect();
  try {
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )`);

    const migrationsDir = path.join(__dirname, '../../migrations');
    const files = readdirSync(migrationsDir)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    for (const file of files) {
      const { rows } = await client.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
      if (rows.length > 0) {
        logger.info({ file }, 'migration already applied, skipping');
        continue;
      }

      const sql = readFileSync(path.join(migrationsDir, file), 'utf-8');
      logger.info({ file }, 'applying migration');
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
    }

    logger.info('all migrations applied');
  } finally {
    client.release();
    await pool.end();
  }
}

runMigrations().catch((err) => {
  logger.error({ err }, 'migration failed');
  process.exit(1);
});
