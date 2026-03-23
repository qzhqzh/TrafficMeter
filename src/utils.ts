import crypto from "crypto";

export function generateSiteId(): string {
  return `tm_${crypto.randomBytes(8).toString("hex")}`;
}

export function hashIp(ip: string): string {
  return crypto.createHash("sha256").update(ip).digest("hex");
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

function normalizeIpCandidate(value: string | undefined): string | null {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "unknown") {
    return null;
  }

  let ip = trimmed;
  if (ip.startsWith("[")) {
    const end = ip.indexOf("]");
    if (end > 1) {
      ip = ip.slice(1, end);
    }
  }

  // IPv4:port => IPv4
  if (/^\d+\.\d+\.\d+\.\d+:\d+$/.test(ip)) {
    ip = ip.split(":")[0] ?? ip;
  }

  if (ip.startsWith("::ffff:")) {
    ip = ip.slice(7);
  }

  return ip || null;
}

function isPrivateIp(ip: string): boolean {
  return PRIVATE_PATTERNS.some((pattern) => pattern.test(ip));
}

export interface ClientIpResolution {
  ip: string;
  source: string;
  chain: string;
}

export function getClientIp(headers: {
  cfConnectingIp?: string;
  xRealIp?: string;
  xForwardedFor?: string;
  reqIp?: string;
  socketIp?: string;
}): ClientIpResolution {
  const candidates: Array<{ source: string; ip: string }> = [];

  const cfIp = normalizeIpCandidate(headers.cfConnectingIp);
  if (cfIp) {
    candidates.push({ source: "cf-connecting-ip", ip: cfIp });
  }

  const xRealIp = normalizeIpCandidate(headers.xRealIp);
  if (xRealIp) {
    candidates.push({ source: "x-real-ip", ip: xRealIp });
  }

  if (headers.xForwardedFor) {
    headers.xForwardedFor
      .split(",")
      .map((part) => normalizeIpCandidate(part))
      .filter((ip): ip is string => Boolean(ip))
      .forEach((ip) => candidates.push({ source: "x-forwarded-for", ip }));
  }

  const reqIp = normalizeIpCandidate(headers.reqIp);
  if (reqIp) {
    candidates.push({ source: "req.ip", ip: reqIp });
  }

  const socketIp = normalizeIpCandidate(headers.socketIp);
  if (socketIp) {
    candidates.push({ source: "socket.remoteAddress", ip: socketIp });
  }

  const chain = candidates.map((item) => `${item.source}:${item.ip}`).join(", ");

  const firstPublic = candidates.find((item) => !isPrivateIp(item.ip));
  if (firstPublic) {
    return {
      ip: firstPublic.ip,
      source: firstPublic.source,
      chain
    };
  }

  const first = candidates[0];
  if (first) {
    return {
      ip: first.ip,
      source: `${first.source}_private`,
      chain
    };
  }

  return {
    ip: "0.0.0.0",
    source: "none",
    chain: "none"
  };
}

export function sanitizeText(value: unknown, max = 500): string | null {
  if (typeof value !== "string") {
    return null;
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  return trimmed.slice(0, max);
}
