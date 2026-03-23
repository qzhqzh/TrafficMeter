import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import {
  AdminVisitRecord,
  AdminSiteSummary,
  CreateSiteInput,
  DailyStats,
  GeoBucket,
  OverviewStats,
  RecentVisit,
  TrafficRepository,
  VisitInput
} from "../src/repository.js";

class InMemoryRepo implements TrafficRepository {
  private readonly sites = new Map<string, { id: string; name: string; createdAt: string; historyBase: number }>();
  private readonly visits: VisitInput[] = [];

  async createSite(input: CreateSiteInput): Promise<void> {
    this.sites.set(input.siteId, {
      id: input.id,
      name: input.name,
      createdAt: "2026-03-18T00:00:00Z",
      historyBase: 0
    });
  }

  async hasSite(siteId: string): Promise<boolean> {
    return this.sites.has(siteId);
  }

  async listSites(): Promise<AdminSiteSummary[]> {
    return [...this.sites.entries()].map(([siteId, site]) => {
      const rows = this.visits.filter((visit) => visit.siteId === siteId);
      const uniq = new Set(rows.map((row) => row.ipHash));
      return {
        siteId,
        name: site.name,
        createdAt: site.createdAt,
        historyBase: site.historyBase,
        pv: rows.length + site.historyBase,
        uv: uniq.size + site.historyBase,
        lastVisitAt: rows.length ? "2026-03-18T00:00:00Z" : null
      };
    });
  }

  async updateSiteHistoryBase(siteId: string, historyBase: number): Promise<boolean> {
    const site = this.sites.get(siteId);
    if (!site) {
      return false;
    }
    this.sites.set(siteId, {
      ...site,
      historyBase
    });
    return true;
  }

  async deleteSite(siteId: string): Promise<boolean> {
    const existed = this.sites.delete(siteId);
    for (let index = this.visits.length - 1; index >= 0; index -= 1) {
      if (this.visits[index].siteId === siteId) {
        this.visits.splice(index, 1);
      }
    }
    return existed;
  }

  async getSiteSummary(siteId: string): Promise<AdminSiteSummary | null> {
    const site = this.sites.get(siteId);
    if (!site) {
      return null;
    }
    const rows = this.visits.filter((visit) => visit.siteId === siteId);
    const uniq = new Set(rows.map((row) => row.ipHash));
    return {
      siteId,
      name: site.name,
      createdAt: site.createdAt,
      historyBase: site.historyBase,
      pv: rows.length + site.historyBase,
      uv: uniq.size + site.historyBase,
      lastVisitAt: rows.length ? "2026-03-18T00:00:00Z" : null
    };
  }

  async countVisits(siteId: string): Promise<number> {
    return this.visits.filter((visit) => visit.siteId === siteId).length;
  }

  async getVisitDetails(siteId: string, limit: number, offset: number): Promise<AdminVisitRecord[]> {
    return this.visits
      .filter((visit) => visit.siteId === siteId)
      .slice(offset, offset + limit)
      .map((visit) => ({
        serverTs: "2026-03-18T00:00:00Z",
        clientTs: visit.clientTs,
        ip: visit.ipRaw,
        geoCountry: visit.geoCountry,
        geoRegion: visit.geoRegion,
        geoCity: visit.geoCity,
        geoLat: visit.geoLat,
        geoLng: visit.geoLng,
        geoSource: visit.geoSource,
        ipDiagSource: visit.ipDiagSource ?? null,
        ipDiagChain: visit.ipDiagChain ?? null,
        url: visit.url,
        referrer: visit.referrer,
        title: visit.title,
        userAgent: visit.userAgent,
        language: visit.language,
        screen: visit.screen,
        timezone: visit.timezone
      }));
  }

  async insertVisit(input: VisitInput): Promise<void> {
    this.visits.push(input);
  }

  async getOverview(siteId: string): Promise<OverviewStats> {
    const rows = this.visits.filter((visit) => visit.siteId === siteId);
    const uniq = new Set(rows.map((row) => row.ipHash));
    const topMap = new Map<string, number>();
    rows.forEach((row) => {
      topMap.set(row.url, (topMap.get(row.url) ?? 0) + 1);
    });

    const topPages = [...topMap.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([url, count]) => ({ url, count }));

    return {
      pv: rows.length + (this.sites.get(siteId)?.historyBase ?? 0),
      uv: uniq.size + (this.sites.get(siteId)?.historyBase ?? 0),
      topPages
    };
  }

  async getDailyPv(siteId: string): Promise<DailyStats[]> {
    const rows = this.visits.filter((visit) => visit.siteId === siteId);
    const map = new Map<string, number>();
    rows.forEach(() => {
      const day = "2026-03-18";
      map.set(day, (map.get(day) ?? 0) + 1);
    });
    return [...map.entries()].map(([day, pv]) => ({ day, pv }));
  }

  async getRecent(siteId: string): Promise<RecentVisit[]> {
    return this.visits
      .filter((visit) => visit.siteId === siteId)
      .slice(-10)
      .reverse()
      .map((visit) => ({
        url: visit.url,
        referrer: visit.referrer,
        serverTs: "2026-03-18T00:00:00Z",
        ip: visit.ipRaw,
        geoCountry: visit.geoCountry,
        geoRegion: visit.geoRegion,
        geoCity: visit.geoCity
      }));
  }

  async getGeoBuckets(siteId: string): Promise<GeoBucket[]> {
    const rows = this.visits.filter((visit) => visit.siteId === siteId);
    const map = new Map<string, { lat: number; lng: number; count: number }>();
    rows.forEach((row) => {
      if (typeof row.geoLat !== "number" || typeof row.geoLng !== "number") {
        return;
      }
      const key = `${row.geoCountry ?? "Unknown"}-${row.geoRegion ?? ""}-${row.geoCity ?? ""}-${row.geoLat}-${row.geoLng}`;
      const current = map.get(key);
      if (current) {
        current.count += 1;
        return;
      }
      map.set(key, {
        lat: row.geoLat,
        lng: row.geoLng,
        count: 1
      });
    });
    return [...map.entries()].map(([key, value]) => ({
      label: key.split("-")[0] || "Unknown",
      lat: value.lat,
      lng: value.lng,
      count: value.count
    }));
  }
}

describe("TrafficMeter app", () => {
  const mockGeoResolver = async () => ({
    country: "China",
    region: "Shanghai",
    city: "Shanghai",
    lat: 31.2304,
    lng: 121.4737,
    source: "mock"
  });

  it("should create a site and return embeddable links", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app).post("/api/sites").send({ name: "My Blog" });

    expect(response.status).toBe(201);
    expect(response.body.siteId).toMatch(/^tm_[a-f0-9]{16}$/);
    expect(response.body.embedScript).toContain("/sdk.js?id=");
    expect(response.body.widgetUrl).toContain("/widget/");
  });

  it("should require auth when admin credentials are configured", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false, mockGeoResolver, { username: "admin", password: "secret" });
    const agent = request.agent(app);

    const unauthorizedAdmin = await request(app).get("/admin");
    expect(unauthorizedAdmin.status).toBe(302);
    expect(unauthorizedAdmin.headers.location).toContain("/admin/login");

    const unauthorizedApi = await request(app).get("/api/admin/sites");
    expect(unauthorizedApi.status).toBe(401);
    expect(unauthorizedApi.body.error).toBe("Unauthorized");

    const failedLogin = await agent
      .post("/admin/login")
      .type("form")
      .send({ username: "admin", password: "wrong", next: "/admin" });
    expect(failedLogin.status).toBe(302);
    expect(failedLogin.headers.location).toContain("/admin/login?error=1");

    const login = await agent
      .post("/admin/login")
      .type("form")
      .send({ username: "admin", password: "secret", next: "/admin" });
    expect(login.status).toBe(302);
    expect(login.headers.location).toBe("/admin");
    expect(String(login.headers["set-cookie"] ?? "")).toContain("tm_admin_session=");

    const authorizedAdmin = await agent.get("/admin");
    expect(authorizedAdmin.status).toBe(200);
  });

  it("should keep public tracking and sdk endpoints accessible when admin auth is configured", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "Public Site", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false, mockGeoResolver, { username: "admin", password: "secret" });

    const trackResponse = await request(app)
      .post("/api/track/pageview")
      .set("Content-Type", "application/json")
      .set("User-Agent", "vitest")
      .send({
        siteId: "tm_0123456789abcdef",
        url: "https://example.com/public",
        referrer: "",
        title: "Public Page",
        timezone: "Asia/Shanghai",
        screen: "1920x1080",
        language: "zh-CN",
        clientTs: "2026-03-18T00:00:00.000Z"
      });
    expect(trackResponse.status).toBe(202);

    const sdkResponse = await request(app).get("/sdk.js?id=tm_0123456789abcdef&theme=map");
    expect(sdkResponse.status).toBe(200);
  });

  it("should list sites for admin", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "Admin Blog", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).get("/api/admin/sites");

    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.sites)).toBe(true);
    expect(response.body.sites[0].siteId).toBe("tm_0123456789abcdef");
    expect(response.body.sites[0].name).toBe("Admin Blog");
  });

  it("should delete site for admin", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "Admin Blog", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).delete("/api/admin/sites/tm_0123456789abcdef");

    expect(response.status).toBe(200);
    expect(response.body.ok).toBe(true);
  });

  it("should return admin site detail records", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "Admin Blog", siteId: "tm_0123456789abcdef" });
    await repo.insertVisit({
      siteId: "tm_0123456789abcdef",
      url: "https://example.com/article",
      referrer: "https://google.com",
      title: "Article",
      ipRaw: "1.2.3.4",
      ipHash: "hash-1",
      userAgent: "vitest",
      language: "zh-CN",
      screen: "1920x1080",
      timezone: "Asia/Shanghai",
      clientTs: "2026-03-18T00:00:00.000Z",
      geoCountry: "China",
      geoRegion: "Shanghai",
      geoCity: "Shanghai",
      geoLat: 31.2304,
      geoLng: 121.4737,
      geoSource: "mock"
    });
    const app = createApp(repo, false);

    const response = await request(app).get("/api/admin/sites/tm_0123456789abcdef/detail?page=1&pageSize=20");

    expect(response.status).toBe(200);
    expect(response.body.site.siteId).toBe("tm_0123456789abcdef");
    expect(response.body.site.historyBase).toBe(0);
    expect(response.body.overview.pv).toBe(1);
    expect(response.body.pagination.total).toBe(1);
    expect(response.body.records[0].ip).toBe("1.2.3.4");
    expect(response.body.records[0].geoCountry).toBe("China");
  });

  it("should reject invalid tracking payload", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app)
      .post("/api/track/pageview")
      .set("Content-Type", "application/json")
      .send({ siteId: "invalid", url: "not-a-url" });

    expect(response.status).toBe(400);
  });

  it("should accept tracking payload for existing site", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "x", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false, mockGeoResolver);

    const response = await request(app)
      .post("/api/track/pageview")
      .set("Content-Type", "application/json")
      .set("User-Agent", "vitest")
      .send({
        siteId: "tm_0123456789abcdef",
        url: "https://example.com/post/1",
        referrer: "",
        title: "Post 1",
        timezone: "Asia/Shanghai",
        screen: "1920x1080",
        language: "zh-CN",
        clientTs: "2026-03-18T00:00:00.000Z"
      });

    expect(response.status).toBe(202);

    const stats = await request(app).get("/api/sites/tm_0123456789abcdef/stats?days=7");
    expect(stats.status).toBe(200);
    expect(stats.body.overview.pv).toBe(1);
    expect(stats.body.overview.uv).toBe(1);
    expect(Array.isArray(stats.body.geoPoints)).toBe(true);
    expect(stats.body.geoPoints.length).toBe(1);
    expect(stats.body.geoPoints[0].lat).toBeCloseTo(31.2304);
    expect(stats.body.recent[0].ip).toBeTruthy();
    expect(stats.body.recent[0].geoCountry).toBe("China");
  });

  it("should update site history base and apply it to uv/pv", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "base", siteId: "tm_0123456789abcdef" });
    await repo.insertVisit({
      siteId: "tm_0123456789abcdef",
      url: "https://example.com/a",
      referrer: null,
      title: null,
      ipRaw: "1.2.3.4",
      ipHash: "hash-1",
      userAgent: null,
      language: null,
      screen: null,
      timezone: null,
      clientTs: null,
      geoCountry: null,
      geoRegion: null,
      geoCity: null,
      geoLat: null,
      geoLng: null,
      geoSource: null
    });
    const app = createApp(repo, false);

    const update = await request(app)
      .put("/api/admin/sites/tm_0123456789abcdef/history-base")
      .send({ historyBase: 100 });

    expect(update.status).toBe(200);
    expect(update.body.site.historyBase).toBe(100);

    const list = await request(app).get("/api/admin/sites");
    expect(list.status).toBe(200);
    expect(list.body.sites[0].pv).toBe(101);
    expect(list.body.sites[0].uv).toBe(101);

    const stats = await request(app).get("/api/sites/tm_0123456789abcdef/stats?days=7");
    expect(stats.status).toBe(200);
    expect(stats.body.overview.pv).toBe(101);
    expect(stats.body.overview.uv).toBe(101);
  });

  it("should return 404 for unknown site tracking", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app)
      .post("/api/track/pageview")
      .set("Content-Type", "application/json")
      .send({
        siteId: "tm_0123456789abcdef",
        url: "https://example.com",
        clientTs: "2026-03-18T00:00:00.000Z"
      });

    expect(response.status).toBe(404);
  });

  it("should render widget html for existing site", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "x", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).get("/widget/tm_0123456789abcdef?theme=map");

    expect(response.status).toBe(200);
    expect(response.text).toContain("TrafficMeter 访问统计");
    expect(response.text).toContain("全球访问地图");
    expect(response.text).toContain("真实经纬度纹理底图");
    expect(response.text).toContain("世界访问分布地图");
  });

  it("should render globe theme widget html", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "x", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).get("/widget/tm_0123456789abcdef?theme=globe");

    expect(response.status).toBe(200);
    expect(response.text).toContain("3D Globe");
    expect(response.text).toContain("globe.gl 亮色主题");
    expect(response.text).toContain("全球访问地球");
  });

  it("should render compact widget variant", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "x", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).get("/widget/tm_0123456789abcdef?theme=globe&variant=compact");

    expect(response.status).toBe(200);
    expect(response.text).toContain("pv-compact");
    expect(response.text).toContain("compact-globe");
    expect(response.text).toContain("compact-overlay");
    expect(response.text).not.toContain("Site ID:");
  });

  it("should emit themed sdk iframe source", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "x", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).get("/sdk.js?id=tm_0123456789abcdef&theme=globe");

    expect(response.status).toBe(200);
    expect(response.text).toContain('var THEME = "globe"');
    expect(response.text).toContain("'?theme=' + encodeURIComponent(THEME)");
  });

  it("should emit compact sdk variant", async () => {
    const repo = new InMemoryRepo();
    await repo.createSite({ id: "x", name: "x", siteId: "tm_0123456789abcdef" });
    const app = createApp(repo, false);

    const response = await request(app).get("/sdk.js?id=tm_0123456789abcdef&theme=globe&variant=compact");

    expect(response.status).toBe(200);
    expect(response.text).toContain('var VARIANT = "compact"');
    expect(response.text).toContain("'&variant=' + encodeURIComponent(VARIANT)");
  });

  it("should serve target demo page", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app).get("/demo/target-demo.html");

    expect(response.status).toBe(200);
    expect(response.text).toContain("目标站点效果预览");
    expect(response.text).toContain("3D Globe");
  });

  it("should serve onboarding page", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app).get("/demo/onboarding.html");

    expect(response.status).toBe(200);
    expect(response.text).toContain("用户接入页");
    expect(response.text).toContain("创建并生成");
    expect(response.text).toContain("复制 Globe 代码");
    expect(response.text).toContain("复制精简脚本代码");
  });

  it("should serve admin page", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app).get("/admin");

    expect(response.status).toBe(200);
    expect(response.text).toContain("TrafficMeter 管理台");
    expect(response.text).toContain("/api/admin/sites");
  });

  it("should serve admin detail page", async () => {
    const repo = new InMemoryRepo();
    const app = createApp(repo, false);

    const response = await request(app).get("/admin/site/tm_0123456789abcdef");

    expect(response.status).toBe(200);
    expect(response.text).toContain("TrafficMeter 站点详情");
    expect(response.text).toContain("/api/admin/sites/");
  });
});
