import cors from "cors";
import express from "express";
import { randomUUID } from "crypto";
import path from "path";
import { fileURLToPath } from "url";
import { z } from "zod";
import { resolveTimezoneGeo } from "./geo.js";
import { IpGeoResult, resolveIpGeo } from "./ip-geo.js";
import { buildSdkScript } from "./sdk.js";
import { TrafficRepository } from "./repository.js";
import { buildWidgetHtml } from "./widget.js";
import { generateSiteId, getClientIp, hashIp, sanitizeText } from "./utils.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const createSiteSchema = z.object({
  name: z.string().trim().min(1).max(100)
});

const updateHistoryBaseSchema = z.object({
  historyBase: z.number().int().min(0).max(1_000_000_000)
});

const trackSchema = z.object({
  siteId: z.string().trim().regex(/^tm_[a-f0-9]{16}$/),
  url: z.string().url().max(2000),
  referrer: z.string().max(2000).optional().nullable(),
  title: z.string().max(300).optional().nullable(),
  timezone: z.string().max(100).optional().nullable(),
  screen: z.string().max(50).optional().nullable(),
  language: z.string().max(50).optional().nullable(),
  clientTs: z.string().datetime().optional().nullable()
});

const widgetThemeSchema = z.enum(["map", "globe"]);
const widgetVariantSchema = z.enum(["full", "compact"]);

type GeoResolver = (ip: string) => Promise<IpGeoResult>;

interface AdminAuthConfig {
  username: string;
  password: string;
}

export function createApp(
  repo: TrafficRepository,
  trustProxy: boolean,
  geoResolver: GeoResolver = resolveIpGeo,
  adminAuth: AdminAuthConfig | null = null
) {
  const app = express();

  if (trustProxy) {
    app.set("trust proxy", true);
  }

  app.use(cors());
  app.use(express.json({ limit: "64kb" }));

  if (adminAuth) {
    app.use((req, res, next) => {
      const isAdminRoute = req.path === "/admin" || req.path.startsWith("/admin/") || req.path.startsWith("/api/admin/");
      if (req.path === "/health" || !isAdminRoute) {
        return next();
      }

      const authorization = req.get("authorization") ?? "";
      if (!authorization.startsWith("Basic ")) {
        res.setHeader("WWW-Authenticate", 'Basic realm="TrafficMeter", charset="UTF-8"');
        return res.status(401).send("Authentication required");
      }

      const encoded = authorization.slice(6).trim();
      let decoded = "";
      try {
        decoded = Buffer.from(encoded, "base64").toString("utf8");
      } catch {
        res.setHeader("WWW-Authenticate", 'Basic realm="TrafficMeter", charset="UTF-8"');
        return res.status(401).send("Authentication required");
      }

      const separatorIndex = decoded.indexOf(":");
      if (separatorIndex <= 0) {
        res.setHeader("WWW-Authenticate", 'Basic realm="TrafficMeter", charset="UTF-8"');
        return res.status(401).send("Authentication required");
      }

      const username = decoded.slice(0, separatorIndex);
      const password = decoded.slice(separatorIndex + 1);
      if (username !== adminAuth.username || password !== adminAuth.password) {
        res.setHeader("WWW-Authenticate", 'Basic realm="TrafficMeter", charset="UTF-8"');
        return res.status(401).send("Authentication required");
      }

      return next();
    });
  }

  app.use("/demo", express.static(path.resolve(__dirname, "../public")));

  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/admin", (_req, res) => {
    res.sendFile(path.resolve(__dirname, "../public/admin.html"));
  });

  app.get("/admin/site/:siteId", (_req, res) => {
    res.sendFile(path.resolve(__dirname, "../public/admin-site.html"));
  });

  app.get("/api/admin/sites", async (_req, res) => {
    const sites = await repo.listSites();
    return res.json({ sites });
  });

  app.delete("/api/admin/sites/:siteId", async (req, res) => {
    const siteId = String(req.params.siteId ?? "");
    if (!/^tm_[a-f0-9]{16}$/.test(siteId)) {
      return res.status(400).json({ error: "Invalid siteId" });
    }

    const deleted = await repo.deleteSite(siteId);
    if (!deleted) {
      return res.status(404).json({ error: "Site not found" });
    }

    return res.json({ ok: true, siteId });
  });

  app.put("/api/admin/sites/:siteId/history-base", async (req, res) => {
    const siteId = String(req.params.siteId ?? "");
    if (!/^tm_[a-f0-9]{16}$/.test(siteId)) {
      return res.status(400).json({ error: "Invalid siteId" });
    }

    const parsed = updateHistoryBaseSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid historyBase" });
    }

    const updated = await repo.updateSiteHistoryBase(siteId, parsed.data.historyBase);
    if (!updated) {
      return res.status(404).json({ error: "Site not found" });
    }

    const summary = await repo.getSiteSummary(siteId);
    return res.json({ ok: true, site: summary });
  });

  app.get("/api/admin/sites/:siteId/detail", async (req, res) => {
    const siteId = String(req.params.siteId ?? "");
    if (!/^tm_[a-f0-9]{16}$/.test(siteId)) {
      return res.status(400).json({ error: "Invalid siteId" });
    }

    const page = Math.max(Number(req.query.page ?? 1), 1);
    const pageSize = Math.min(Math.max(Number(req.query.pageSize ?? 20), 1), 100);
    const offset = (page - 1) * pageSize;

    const summary = await repo.getSiteSummary(siteId);
    if (!summary) {
      return res.status(404).json({ error: "Site not found" });
    }

    const [overview, records, total] = await Promise.all([
      repo.getOverview(siteId),
      repo.getVisitDetails(siteId, pageSize, offset),
      repo.countVisits(siteId)
    ]);

    return res.json({
      site: summary,
      overview,
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.max(Math.ceil(total / pageSize), 1)
      },
      records
    });
  });

  app.post("/api/sites", async (req, res) => {
    const parsed = createSiteSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid site creation payload" });
    }

    const siteId = generateSiteId();
    await repo.createSite({
      id: randomUUID(),
      name: parsed.data.name,
      siteId
    });

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    return res.status(201).json({
      siteId,
      embedScript: `${baseUrl}/sdk.js?id=${siteId}`,
      widgetUrl: `${baseUrl}/widget/${siteId}`,
      widgetThemes: {
        map: `${baseUrl}/widget/${siteId}?theme=map`,
        globe: `${baseUrl}/widget/${siteId}?theme=globe`
      },
      widgetCompact: {
        map: `${baseUrl}/widget/${siteId}?theme=map&variant=compact`,
        globe: `${baseUrl}/widget/${siteId}?theme=globe&variant=compact`
      }
    });
  });

  app.post("/api/track/pageview", express.text({ type: "*/*", limit: "64kb" }), async (req, res) => {
    let payload: unknown;

    if (typeof req.body === "string") {
      try {
        payload = JSON.parse(req.body);
      } catch {
        return res.status(400).json({ error: "Invalid JSON payload" });
      }
    } else {
      payload = req.body;
    }

    const parsed = trackSchema.safeParse(payload);
    if (!parsed.success) {
      return res.status(400).json({ error: "Invalid tracking payload" });
    }

    const exists = await repo.hasSite(parsed.data.siteId);
    if (!exists) {
      return res.status(404).json({ error: "Site not found" });
    }

    const ipResolved = getClientIp({
      cfConnectingIp: req.get("cf-connecting-ip") ?? undefined,
      xRealIp: req.get("x-real-ip") ?? undefined,
      xForwardedFor: req.get("x-forwarded-for") ?? undefined,
      reqIp: req.ip,
      socketIp: req.socket.remoteAddress
    });
    const ip = ipResolved.ip;
    const geo = await geoResolver(ip);
    const timezoneFallback =
      geo.lat === null || geo.lng === null
        ? resolveTimezoneGeo(parsed.data.timezone ?? null)
        : null;
    await repo.insertVisit({
      siteId: parsed.data.siteId,
      url: parsed.data.url,
      referrer: sanitizeText(parsed.data.referrer, 2000),
      title: sanitizeText(parsed.data.title, 300),
      ipRaw: ip,
      ipHash: hashIp(ip),
      userAgent: sanitizeText(req.get("user-agent"), 500),
      language: sanitizeText(parsed.data.language, 50),
      screen: sanitizeText(parsed.data.screen, 50),
      timezone: sanitizeText(parsed.data.timezone, 100),
      clientTs: parsed.data.clientTs ?? null,
      geoCountry: geo.country ?? timezoneFallback?.label ?? null,
      geoRegion: geo.region,
      geoCity: geo.city,
      geoLat: geo.lat ?? timezoneFallback?.lat ?? null,
      geoLng: geo.lng ?? timezoneFallback?.lng ?? null,
      geoSource: geo.lat === null || geo.lng === null ? "timezone_fallback" : geo.source,
      ipDiagSource: ipResolved.source,
      ipDiagChain: ipResolved.chain
    });

    return res.status(202).json({ ok: true });
  });

  app.get("/api/sites/:siteId/stats", async (req, res) => {
    const siteId = String(req.params.siteId ?? "");
    if (!/^tm_[a-f0-9]{16}$/.test(siteId)) {
      return res.status(400).json({ error: "Invalid siteId" });
    }

    const exists = await repo.hasSite(siteId);
    if (!exists) {
      return res.status(404).json({ error: "Site not found" });
    }

    const days = Math.min(Math.max(Number(req.query.days ?? 7), 1), 30);
    const [overview, daily, recent, geoBuckets] = await Promise.all([
      repo.getOverview(siteId),
      repo.getDailyPv(siteId, days),
      repo.getRecent(siteId, 10),
      repo.getGeoBuckets(siteId)
    ]);

    return res.json({ overview, daily, recent, geoPoints: geoBuckets });
  });

  app.get("/sdk.js", async (req, res) => {
    const siteId = String(req.query.id ?? "");
    const themeResult = widgetThemeSchema.safeParse(req.query.theme ?? "map");
    const variantResult = widgetVariantSchema.safeParse(req.query.variant ?? "full");
    if (!/^tm_[a-f0-9]{16}$/.test(siteId)) {
      return res.status(400).type("application/javascript").send("throw new Error('Invalid site id');");
    }
    if (!themeResult.success) {
      return res.status(400).type("application/javascript").send("throw new Error('Invalid theme');");
    }
    if (!variantResult.success) {
      return res.status(400).type("application/javascript").send("throw new Error('Invalid variant');");
    }

    const exists = await repo.hasSite(siteId);
    if (!exists) {
      return res.status(404).type("application/javascript").send("throw new Error('Site not found');");
    }

    const baseUrl = `${req.protocol}://${req.get("host")}`;
    res.setHeader("Content-Type", "application/javascript; charset=utf-8");
    res.setHeader("Cache-Control", "public, max-age=60");
    return res.send(buildSdkScript(baseUrl, siteId, themeResult.data, variantResult.data));
  });

  app.get("/widget/:siteId", async (req, res) => {
    const siteId = String(req.params.siteId ?? "");
    const themeResult = widgetThemeSchema.safeParse(req.query.theme ?? "map");
    const variantResult = widgetVariantSchema.safeParse(req.query.variant ?? "full");
    if (!/^tm_[a-f0-9]{16}$/.test(siteId)) {
      return res.status(400).send("Invalid siteId");
    }
    if (!themeResult.success) {
      return res.status(400).send("Invalid theme");
    }
    if (!variantResult.success) {
      return res.status(400).send("Invalid variant");
    }

    const exists = await repo.hasSite(siteId);
    if (!exists) {
      return res.status(404).send("Site not found");
    }

    res.setHeader("Content-Type", "text/html; charset=utf-8");
    return res.send(buildWidgetHtml(siteId, themeResult.data, variantResult.data));
  });

  return app;
}
