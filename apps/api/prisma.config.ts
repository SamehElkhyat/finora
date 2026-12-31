import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ path: ['.env', '../../.env'], quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // `prisma generate` runs without a database, for example in CI and Docker builds.
  datasource: { url: process.env.DATABASE_URL ?? 'postgresql://unset:unset@localhost:5432/unset' },
});
