import { Pool } from "pg";
import {
  AdminVisitRecord,
  AdminSiteSummary,
  CreateSiteInput,
  DailyStats,
  OverviewStats,
  RecentVisit,
  TrafficRepository,
  VisitInput
} from "./repository.js";

export class PgTrafficRepository implements TrafficRepository {
  constructor(private readonly pool: Pool) {}

  async createSite(input: CreateSiteInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO sites (id, name, site_id, history_base) VALUES ($1, $2, $3, 0)`,
      [input.id, input.name, input.siteId]
    );
  }

  async hasSite(siteId: string): Promise<boolean> {
    const result = await this.pool.query(`SELECT 1 FROM sites WHERE site_id = $1`, [siteId]);
    return (result.rowCount ?? 0) > 0;
  }

  async listSites(): Promise<AdminSiteSummary[]> {
    const result = await this.pool.query<AdminSiteSummary>(
      `SELECT
         s.site_id AS "siteId",
         s.name,
         TO_CHAR(s.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt",
         s.history_base AS "historyBase",
         (COUNT(v.id)::int + s.history_base) AS pv,
         (COUNT(DISTINCT v.ip_hash)::int + s.history_base) AS uv,
         MAX(TO_CHAR(v.server_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) AS "lastVisitAt"
       FROM sites s
       LEFT JOIN visits v ON v.site_id = s.site_id
       GROUP BY s.site_id, s.name, s.created_at, s.history_base
       ORDER BY s.created_at DESC`
    );

    return result.rows;
  }

  async getSiteSummary(siteId: string): Promise<AdminSiteSummary | null> {
    const result = await this.pool.query<AdminSiteSummary>(
      `SELECT
         s.site_id AS "siteId",
         s.name,
         TO_CHAR(s.created_at, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "createdAt",
         s.history_base AS "historyBase",
         (COUNT(v.id)::int + s.history_base) AS pv,
         (COUNT(DISTINCT v.ip_hash)::int + s.history_base) AS uv,
         MAX(TO_CHAR(v.server_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')) AS "lastVisitAt"
       FROM sites s
       LEFT JOIN visits v ON v.site_id = s.site_id
       WHERE s.site_id = $1
       GROUP BY s.site_id, s.name, s.created_at, s.history_base`,
      [siteId]
    );

    return result.rows[0] ?? null;
  }

  async updateSiteHistoryBase(siteId: string, historyBase: number): Promise<boolean> {
    const result = await this.pool.query(
      `UPDATE sites SET history_base = $2 WHERE site_id = $1`,
      [siteId, historyBase]
    );
    return (result.rowCount ?? 0) > 0;
  }

  async deleteSite(siteId: string): Promise<boolean> {
    const deletedVisits = await this.pool.query(`DELETE FROM visits WHERE site_id = $1`, [siteId]);
    const deletedSite = await this.pool.query(`DELETE FROM sites WHERE site_id = $1`, [siteId]);
    return (deletedSite.rowCount ?? 0) > 0 || (deletedVisits.rowCount ?? 0) > 0;
  }

  async countVisits(siteId: string): Promise<number> {
    const result = await this.pool.query<{ total: number }>(
      `SELECT COUNT(*)::int AS total FROM visits WHERE site_id = $1`,
      [siteId]
    );
    return result.rows[0]?.total ?? 0;
  }

  async getVisitDetails(siteId: string, limit: number, offset: number): Promise<AdminVisitRecord[]> {
    const result = await this.pool.query<AdminVisitRecord>(
      `SELECT
         TO_CHAR(server_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "serverTs",
         CASE
           WHEN client_ts IS NULL THEN NULL
           ELSE TO_CHAR(client_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
         END AS "clientTs",
         ip_raw AS ip,
         geo_country AS "geoCountry",
         geo_region AS "geoRegion",
         geo_city AS "geoCity",
         geo_lat AS "geoLat",
         geo_lng AS "geoLng",
         geo_source AS "geoSource",
         ip_diag_source AS "ipDiagSource",
         ip_diag_chain AS "ipDiagChain",
         url,
         referrer,
         title,
         user_agent AS "userAgent",
         language,
         screen,
         timezone
       FROM visits
       WHERE site_id = $1
       ORDER BY server_ts DESC
       LIMIT $2 OFFSET $3`,
      [siteId, limit, offset]
    );

    return result.rows;
  }

  async insertVisit(input: VisitInput): Promise<void> {
    await this.pool.query(
      `INSERT INTO visits (
        site_id, url, referrer, title, ip_raw, ip_hash, user_agent, language, screen, timezone, client_ts,
        geo_country, geo_region, geo_city, geo_lat, geo_lng, geo_source, ip_diag_source, ip_diag_chain
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)`,
      [
        input.siteId,
        input.url,
        input.referrer,
        input.title,
        input.ipRaw,
        input.ipHash,
        input.userAgent,
        input.language,
        input.screen,
        input.timezone,
        input.clientTs,
        input.geoCountry,
        input.geoRegion,
        input.geoCity,
        input.geoLat,
        input.geoLng,
        input.geoSource,
        input.ipDiagSource ?? null,
        input.ipDiagChain ?? null
      ]
    );
  }

  async getOverview(siteId: string): Promise<OverviewStats> {
    const historyBaseResult = await this.pool.query<{ historyBase: number }>(
      `SELECT history_base::int AS "historyBase" FROM sites WHERE site_id = $1`,
      [siteId]
    );
    const historyBase = historyBaseResult.rows[0]?.historyBase ?? 0;

    const pvResult = await this.pool.query<{ pv: number }>(
      `SELECT COUNT(*)::int AS pv FROM visits WHERE site_id = $1`,
      [siteId]
    );
    const uvResult = await this.pool.query<{ uv: number }>(
      `SELECT COUNT(DISTINCT ip_hash)::int AS uv FROM visits WHERE site_id = $1`,
      [siteId]
    );
    const topPagesResult = await this.pool.query<{ url: string; count: number }>(
      `SELECT url, COUNT(*)::int AS count
       FROM visits
       WHERE site_id = $1
       GROUP BY url
       ORDER BY count DESC
       LIMIT 5`,
      [siteId]
    );

    return {
      pv: (pvResult.rows[0]?.pv ?? 0) + historyBase,
      uv: (uvResult.rows[0]?.uv ?? 0) + historyBase,
      topPages: topPagesResult.rows.map((row: { url: string; count: number }) => ({
        url: row.url,
        count: row.count
      }))
    };
  }

  async getDailyPv(siteId: string, days: number): Promise<DailyStats[]> {
    const result = await this.pool.query(
      `SELECT TO_CHAR(date_trunc('day', server_ts), 'YYYY-MM-DD') AS day, COUNT(*)::int AS pv
       FROM visits
       WHERE site_id = $1 AND server_ts >= NOW() - ($2::text || ' days')::interval
       GROUP BY day
       ORDER BY day ASC`,
      [siteId, days]
    );

    return result.rows;
  }

  async getRecent(siteId: string, limit: number): Promise<RecentVisit[]> {
    const result = await this.pool.query(
      `SELECT
         url,
         referrer,
         ip_raw AS ip,
         geo_country AS "geoCountry",
         geo_region AS "geoRegion",
         geo_city AS "geoCity",
         TO_CHAR(server_ts, 'YYYY-MM-DD"T"HH24:MI:SS"Z"') AS "serverTs"
       FROM visits
       WHERE site_id = $1
       ORDER BY server_ts DESC
       LIMIT $2`,
      [siteId, limit]
    );

    return result.rows;
  }

  async getGeoBuckets(siteId: string): Promise<Array<{ label: string; lat: number; lng: number; count: number }>> {
    const result = await this.pool.query<{ label: string; lat: number; lng: number; count: number }>(
      `SELECT
         COALESCE(NULLIF(geo_city, ''), NULLIF(geo_region, ''), NULLIF(geo_country, ''), 'Unknown') AS label,
         ROUND(geo_lat::numeric, 3)::float8 AS lat,
         ROUND(geo_lng::numeric, 3)::float8 AS lng,
         COUNT(*)::int AS count
       FROM visits
       WHERE site_id = $1 AND geo_lat IS NOT NULL AND geo_lng IS NOT NULL
       GROUP BY label, lat, lng
       ORDER BY count DESC
       LIMIT 50`,
      [siteId]
    );

    return result.rows;
  }
}
