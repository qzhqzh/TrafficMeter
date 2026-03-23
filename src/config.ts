import dotenv from "dotenv";

dotenv.config();

const adminUsername = process.env.ADMIN_USERNAME?.trim() ?? "";
const adminPassword = process.env.ADMIN_PASSWORD ?? "";

export const config = {
  port: Number(process.env.PORT ?? 3000),
  databaseUrl:
    process.env.DATABASE_URL ??
    "postgresql://trafficmeter:trafficmeter@localhost:5432/trafficmeter",
  trustProxy: (process.env.TRUST_PROXY ?? "false") === "true",
  adminAuth:
    adminUsername.length > 0 && adminPassword.length > 0
      ? {
          username: adminUsername,
          password: adminPassword
        }
      : null
};
