export interface IpGeoResult {
  country: string | null;
  region: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  source: string;
}

const PRIVATE_PATTERNS: RegExp[] = [
  /^127\./,
  /^10\./,
  /^192\.168\./,
  /^172\.(1[6-9]|2[0-9]|3[0-1])\./,
  /^::1$/,
  /^fc00:/i,
  /^fd00:/i,
  /^fe80:/i
];

const LOOKUP_TIMEOUT_MS = 3500;

async function lookupIpwho(normalizedIp: string): Promise<IpGeoResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

  const response = await fetch(`https://ipwho.is/${encodeURIComponent(normalizedIp)}`, {
    signal: controller.signal
  });
  clearTimeout(timeout);

  if (!response.ok) {
    throw new Error("ipwhois_http_error");
  }

  const data = (await response.json()) as {
    success?: boolean;
    country?: string;
    region?: string;
    city?: string;
    latitude?: number;
    longitude?: number;
  };

  if (!data.success) {
    throw new Error("ipwhois_lookup_failed");
  }

  return {
    country: data.country ?? null,
    region: data.region ?? null,
    city: data.city ?? null,
    lat: typeof data.latitude === "number" ? data.latitude : null,
    lng: typeof data.longitude === "number" ? data.longitude : null,
    source: "ipwhois"
  };
}

function normalizeIp(ip: string): string {
  if (!ip) {
    return "0.0.0.0";
  }
  if (ip.startsWith("::ffff:")) {
    return ip.slice(7);
  }
  return ip;
}

function isPrivateIp(ip: string): boolean {
  const normalized = normalizeIp(ip);
  return PRIVATE_PATTERNS.some((pattern) => pattern.test(normalized));
}

export async function resolveIpGeo(ip: string): Promise<IpGeoResult> {
  const normalized = normalizeIp(ip);

  if (isPrivateIp(normalized)) {
    return {
      country: "Local Network",
      region: null,
      city: null,
      lat: null,
      lng: null,
      source: "private"
    };
  }

  try {
    return await lookupIpwho(normalized);
  } catch {
    // Retry once for transient timeout/network jitter before trying fallback provider.
    try {
      return await lookupIpwho(normalized);
    } catch {
      // continue to fallback provider
    }

    // Fallback provider improves hit rate for city-level geo in restricted networks.
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), LOOKUP_TIMEOUT_MS);

      const response = await fetch(`https://ipapi.co/${encodeURIComponent(normalized)}/json/`, {
        signal: controller.signal
      });
      clearTimeout(timeout);

      if (!response.ok) {
        return {
          country: null,
          region: null,
          city: null,
          lat: null,
          lng: null,
          source: "fallback_http_error"
        };
      }

      const data = (await response.json()) as {
        error?: boolean;
        country_name?: string;
        region?: string;
        city?: string;
        latitude?: number;
        longitude?: number;
      };

      if (data.error) {
        return {
          country: null,
          region: null,
          city: null,
          lat: null,
          lng: null,
          source: "fallback_lookup_failed"
        };
      }

      return {
        country: data.country_name ?? null,
        region: data.region ?? null,
        city: data.city ?? null,
        lat: typeof data.latitude === "number" ? data.latitude : null,
        lng: typeof data.longitude === "number" ? data.longitude : null,
        source: "ipapi"
      };
    } catch {
      // Keep null geo and rely on timezone fallback in app.ts when available.
    }

    return {
      country: null,
      region: null,
      city: null,
      lat: null,
      lng: null,
      source: "exception"
    };
  }
}
