import { Pool } from "pg";
import { createApp } from "./app.js";
import { config } from "./config.js";
import { ensureSchema } from "./db-init.js";
import { PgTrafficRepository } from "./pg-repository.js";

async function bootstrap() {
  const pool = new Pool({ connectionString: config.databaseUrl });
  await ensureSchema(pool);
  const repo = new PgTrafficRepository(pool);
  const app = createApp(repo, config.trustProxy, undefined, config.adminAuth);

  app.listen(config.port, () => {
    console.log(`TrafficMeter server listening on :${config.port}`);
  });
}

bootstrap().catch((error) => {
  console.error("Failed to start server", error);
  process.exit(1);
});
