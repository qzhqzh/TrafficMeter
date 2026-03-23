export interface CreateSiteInput {
  id: string;
  name: string;
  siteId: string;
}

export interface VisitInput {
  siteId: string;
  url: string;
  referrer: string | null;
  title: string | null;
  ipRaw: string;
  ipHash: string;
  userAgent: string | null;
  language: string | null;
  screen: string | null;
  timezone: string | null;
  clientTs: string | null;
  geoCountry: string | null;
  geoRegion: string | null;
  geoCity: string | null;
  geoLat: number | null;
  geoLng: number | null;
  geoSource: string | null;
  ipDiagSource?: string | null;
  ipDiagChain?: string | null;
}

export interface OverviewStats {
  pv: number;
  uv: number;
  topPages: Array<{ url: string; count: number }>;
}

export interface DailyStats {
  day: string;
  pv: number;
}

export interface RecentVisit {
  url: string;
  referrer: string | null;
  serverTs: string;
  ip: string;
  geoCountry: string | null;
  geoRegion: string | null;
  geoCity: string | null;
}

export interface GeoBucket {
  label: string;
  lat: number;
  lng: number;
  count: number;
}

export interface AdminSiteSummary {
  siteId: string;
  name: string;
  createdAt: string;
  historyBase: number;
  pv: number;
  uv: number;
  lastVisitAt: string | null;
}

export interface AdminVisitRecord {
  serverTs: string;
  clientTs: string | null;
  ip: string;
  geoCountry: string | null;
  geoRegion: string | null;
  geoCity: string | null;
  geoLat: number | null;
  geoLng: number | null;
  geoSource: string | null;
  ipDiagSource: string | null;
  ipDiagChain: string | null;
  url: string;
  referrer: string | null;
  title: string | null;
  userAgent: string | null;
  language: string | null;
  screen: string | null;
  timezone: string | null;
}

export interface TrafficRepository {
  createSite(input: CreateSiteInput): Promise<void>;
  hasSite(siteId: string): Promise<boolean>;
  listSites(): Promise<AdminSiteSummary[]>;
  getSiteSummary(siteId: string): Promise<AdminSiteSummary | null>;
  updateSiteHistoryBase(siteId: string, historyBase: number): Promise<boolean>;
  deleteSite(siteId: string): Promise<boolean>;
  countVisits(siteId: string): Promise<number>;
  getVisitDetails(siteId: string, limit: number, offset: number): Promise<AdminVisitRecord[]>;
  insertVisit(input: VisitInput): Promise<void>;
  getOverview(siteId: string): Promise<OverviewStats>;
  getDailyPv(siteId: string, days: number): Promise<DailyStats[]>;
  getRecent(siteId: string, limit: number): Promise<RecentVisit[]>;
  getGeoBuckets(siteId: string): Promise<GeoBucket[]>;
}
