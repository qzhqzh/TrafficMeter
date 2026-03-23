export interface GeoPoint {
  label: string;
  lat: number;
  lng: number;
  count: number;
}

const timezoneCenterMap: Record<string, { label: string; lat: number; lng: number }> = {
  "Asia/Shanghai": { label: "China", lat: 31.2304, lng: 121.4737 },
  "Asia/Tokyo": { label: "Japan", lat: 35.6762, lng: 139.6503 },
  "Asia/Seoul": { label: "Korea", lat: 37.5665, lng: 126.978 },
  "Asia/Singapore": { label: "Singapore", lat: 1.3521, lng: 103.8198 },
  "Asia/Kolkata": { label: "India", lat: 19.076, lng: 72.8777 },
  "Asia/Dubai": { label: "UAE", lat: 25.2048, lng: 55.2708 },
  "Europe/London": { label: "UK", lat: 51.5072, lng: -0.1276 },
  "Europe/Paris": { label: "France", lat: 48.8566, lng: 2.3522 },
  "Europe/Berlin": { label: "Germany", lat: 52.52, lng: 13.405 },
  "Europe/Moscow": { label: "Russia", lat: 55.7558, lng: 37.6173 },
  "America/New_York": { label: "USA East", lat: 40.7128, lng: -74.006 },
  "America/Chicago": { label: "USA Central", lat: 41.8781, lng: -87.6298 },
  "America/Denver": { label: "USA Mountain", lat: 39.7392, lng: -104.9903 },
  "America/Los_Angeles": { label: "USA West", lat: 34.0522, lng: -118.2437 },
  "America/Sao_Paulo": { label: "Brazil", lat: -23.5505, lng: -46.6333 },
  "Africa/Johannesburg": { label: "South Africa", lat: -26.2041, lng: 28.0473 },
  "Australia/Sydney": { label: "Australia", lat: -33.8688, lng: 151.2093 }
};

function findByRegionPrefix(timezone: string): { label: string; lat: number; lng: number } {
  if (timezone.startsWith("Asia/")) {
    return { label: "Asia", lat: 22.3193, lng: 114.1694 };
  }
  if (timezone.startsWith("Europe/")) {
    return { label: "Europe", lat: 50.1109, lng: 8.6821 };
  }
  if (timezone.startsWith("America/")) {
    return { label: "America", lat: 39.8283, lng: -98.5795 };
  }
  if (timezone.startsWith("Africa/")) {
    return { label: "Africa", lat: 9.082, lng: 8.6753 };
  }
  if (timezone.startsWith("Australia/")) {
    return { label: "Australia", lat: -25.2744, lng: 133.7751 };
  }

  return { label: "Unknown", lat: 0, lng: 0 };
}

export function resolveTimezoneGeo(
  timezone: string | null | undefined
): { label: string; lat: number; lng: number } | null {
  if (!timezone) {
    return null;
  }
  const tz = timezone.trim();
  if (!tz) {
    return null;
  }
  const exact = timezoneCenterMap[tz];
  const center = exact ?? findByRegionPrefix(tz);
  if (!Number.isFinite(center.lat) || !Number.isFinite(center.lng)) {
    return null;
  }
  return {
    label: center.label,
    lat: center.lat,
    lng: center.lng
  };
}

export function mapTimezoneBucketsToGeo(
  buckets: Array<{ timezone: string | null; count: number }>
): GeoPoint[] {
  return buckets
    .filter((bucket) => Boolean(bucket.timezone))
    .map((bucket) => {
      const tz = bucket.timezone as string;
      const exact = timezoneCenterMap[tz];
      const center = exact ?? findByRegionPrefix(tz);
      return {
        label: exact ? `${center.label} (${tz})` : `${center.label} (${tz})`,
        lat: center.lat,
        lng: center.lng,
        count: bucket.count
      };
    })
    .filter((point) => Number.isFinite(point.lat) && Number.isFinite(point.lng));
}
