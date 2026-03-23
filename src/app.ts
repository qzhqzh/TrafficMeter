import cors from "cors";
import express from "express";
import { createHmac, randomUUID, timingSafeEqual } from "crypto";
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

const ADMIN_SESSION_COOKIE = "tm_admin_session";
const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

function safeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }
  return timingSafeEqual(leftBuffer, rightBuffer);
}

function parseCookies(rawCookie: string | undefined): Record<string, string> {
  if (!rawCookie) {
    return {};
  }

  const pairs = rawCookie.split(";");
  const parsed: Record<string, string> = {};
  for (const pair of pairs) {
    const separatorIndex = pair.indexOf("=");
    if (separatorIndex <= 0) {
      continue;
    }

    const key = pair.slice(0, separatorIndex).trim();
    const value = pair.slice(separatorIndex + 1).trim();
    if (key.length > 0) {
      parsed[key] = decodeURIComponent(value);
    }
  }

  return parsed;
}

function createAdminSessionToken(adminAuth: AdminAuthConfig, expiresAt: number): string {
  const signature = createHmac("sha256", adminAuth.password)
    .update(`${adminAuth.username}:${expiresAt}`)
    .digest("hex");
  return `${expiresAt}.${signature}`;
}

function isAdminSessionValid(token: string, adminAuth: AdminAuthConfig): boolean {
  const separatorIndex = token.indexOf(".");
  if (separatorIndex <= 0) {
    return false;
  }

  const expiresAtRaw = token.slice(0, separatorIndex);
  const signature = token.slice(separatorIndex + 1);
  const expiresAt = Number(expiresAtRaw);
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) {
    return false;
  }

  const expectedSignature = createHmac("sha256", adminAuth.password)
    .update(`${adminAuth.username}:${expiresAt}`)
    .digest("hex");
  return safeEqual(signature, expectedSignature);
}

function sanitizeAdminNextPath(nextPath: unknown): string {
  const value = typeof nextPath === "string" ? nextPath : "";
  if (!value.startsWith("/") || value.startsWith("//")) {
    return "/admin";
  }

  const isAllowed = value === "/admin" || value.startsWith("/admin/") || value.startsWith("/api/admin/");
  if (!isAllowed || value.startsWith("/admin/login")) {
    return "/admin";
  }

  return value;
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
  app.use(express.urlencoded({ extended: false }));

  if (adminAuth) {
    app.use((req, res, next) => {
      const isAdminRoute = req.path === "/admin" || req.path.startsWith("/admin/") || req.path.startsWith("/api/admin/");
      const isAuthPageRoute = req.path === "/admin/login" || req.path === "/admin/logout";
      if (req.path === "/health" || !isAdminRoute || isAuthPageRoute) {
        return next();
      }

      const cookies = parseCookies(req.get("cookie") ?? undefined);
      const sessionToken = cookies[ADMIN_SESSION_COOKIE] ?? "";
      if (sessionToken && isAdminSessionValid(sessionToken, adminAuth)) {
        return next();
      }

      if (req.path.startsWith("/api/admin/")) {
        return res.status(401).json({ error: "Unauthorized", loginUrl: "/admin/login" });
      }

      const nextPath = encodeURIComponent(req.originalUrl || "/admin");
      return res.redirect(`/admin/login?next=${nextPath}`);
    });

    app.get("/admin/login", (req, res) => {
      const cookies = parseCookies(req.get("cookie") ?? undefined);
      const sessionToken = cookies[ADMIN_SESSION_COOKIE] ?? "";
      if (sessionToken && isAdminSessionValid(sessionToken, adminAuth)) {
        return res.redirect(sanitizeAdminNextPath(req.query.next));
      }

      return res.sendFile(path.resolve(__dirname, "../public/admin-login.html"));
    });

    app.post("/admin/login", (req, res) => {
      const username = String(req.body?.username ?? "");
      const password = String(req.body?.password ?? "");
      const nextPath = sanitizeAdminNextPath(req.body?.next);

      if (!safeEqual(username, adminAuth.username) || !safeEqual(password, adminAuth.password)) {
        const encodedNextPath = encodeURIComponent(nextPath);
        return res.redirect(`/admin/login?error=1&next=${encodedNextPath}`);
      }

      const expiresAt = Date.now() + ADMIN_SESSION_TTL_MS;
      const sessionToken = createAdminSessionToken(adminAuth, expiresAt);
      res.cookie(ADMIN_SESSION_COOKIE, sessionToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: req.secure,
        maxAge: ADMIN_SESSION_TTL_MS,
        path: "/"
      });

      return res.redirect(nextPath);
    });

    app.get("/admin/logout", (_req, res) => {
      res.clearCookie(ADMIN_SESSION_COOKIE, {
        path: "/"
      });

      return res.redirect("/admin/login");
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
