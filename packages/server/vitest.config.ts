import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin"
import { defineConfig } from "vitest/config"

export default defineConfig({
  plugins: [
    cloudflareTest(async () => ({
      remoteBindings: false,
      miniflare: {
        compatibilityDate: "2026-11-17",
        compatibilityFlags: ["nodejs_compat"],
        d1Databases: ["DB"],
        r2Buckets: ["PHOTOS"],
        bindings: {
          STAGE: "test",
          BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-0123",
          GOOGLE_CLIENT_ID: "test-google-client-id",
          GOOGLE_CLIENT_SECRET: "test-google-client-secret",
          AUTH_ALLOWED_HOSTS: "localhost",
          TEST_SIGNIN_SECRET: "test-signin-secret",
          // Tests play R2's S3 endpoint themselves (see test/photos.ts).
          PHOTOS_S3: JSON.stringify({
            endpoint: "https://test-account.r2.cloudflarestorage.com",
            bucketName: "photos",
            region: "auto",
            accessKeyId: "test-access-key",
            secretAccessKey: "test-secret-key",
          }),
          TEST_MIGRATIONS: await readD1Migrations({
            projectPath: import.meta.dirname,
            migrationsDir: "drizzle",
            migrationsPattern: "drizzle/*/migration.sql",
          }),
        },
      },
    })),
  ],
  test: {
    name: "server",
    include: ["test/**/*.test.ts"],
    setupFiles: ["./test/apply-migrations.ts"],
    isolate: false,
    maxWorkers: 4,
  },
})
