import { Pool } from "pg";

export async function ensureSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS sites (
      id UUID PRIMARY KEY,
      name TEXT NOT NULL,
      site_id VARCHAR(32) UNIQUE NOT NULL,
      history_base INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS visits (
      id BIGSERIAL PRIMARY KEY,
      site_id VARCHAR(32) NOT NULL,
      url TEXT NOT NULL,
      referrer TEXT,
      title TEXT,
      ip_raw VARCHAR(64),
      ip_hash VARCHAR(64) NOT NULL,
      user_agent TEXT,
      language VARCHAR(64),
      screen VARCHAR(32),
      timezone VARCHAR(64),
      client_ts TIMESTAMPTZ,
      server_ts TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      geo_country VARCHAR(128),
      geo_region VARCHAR(128),
      geo_city VARCHAR(128),
      geo_lat DOUBLE PRECISION,
      geo_lng DOUBLE PRECISION,
      geo_source VARCHAR(32),
      ip_diag_source VARCHAR(64),
      ip_diag_chain TEXT
    )
  `);

  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS ip_raw VARCHAR(64)`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS geo_country VARCHAR(128)`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS geo_region VARCHAR(128)`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS geo_city VARCHAR(128)`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS geo_lat DOUBLE PRECISION`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS geo_lng DOUBLE PRECISION`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS geo_source VARCHAR(32)`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS ip_diag_source VARCHAR(64)`);
  await pool.query(`ALTER TABLE visits ADD COLUMN IF NOT EXISTS ip_diag_chain TEXT`);
  await pool.query(`ALTER TABLE sites ADD COLUMN IF NOT EXISTS history_base INTEGER NOT NULL DEFAULT 0`);

  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_visits_site_id_server_ts ON visits(site_id, server_ts DESC)`
  );
  await pool.query(
    `CREATE INDEX IF NOT EXISTS idx_visits_site_id_ip_hash ON visits(site_id, ip_hash)`
  );
}
