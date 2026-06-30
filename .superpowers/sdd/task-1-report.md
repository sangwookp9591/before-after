# Task 1 Report: 셋업 + env + 데이터 모델 + Clerk + 랜딩

## Implementation Summary

Set up full Next.js 15 scaffold with TypeScript, Drizzle ORM, Clerk auth, Vitest unit tests, and Playwright E2E framework.

### Steps executed:
1. Created Next.js 15 (v15.5.19) app via `create-next-app@15` in a temp dir (due to existing files in project root), then copied files over.
2. Installed production deps: `@clerk/nextjs`, `drizzle-orm`, `@neondatabase/serverless`, `zod` (via `--legacy-peer-deps` due to Clerk peer dep conflict with react@19.1.0).
3. Installed dev deps: `drizzle-kit`, `vitest`, `vite-tsconfig-paths`, `@playwright/test`, `dotenv`, `@vitejs/plugin-react`. Installed Playwright Chromium.
4. Added scripts to `package.json`: `test`, `test:watch`, `test:e2e`, `db:generate`, `db:migrate`.
5. Created all required files (see list below).
6. Ran `drizzle-kit generate` — produced `drizzle/0000_stormy_dexter_bennett.sql` with 8 tables.

### Versions:
- Next.js: 15.5.19
- drizzle-orm: 0.45.2 (array constraint syntax used: `(t) => [...]`)
- drizzle-kit: 0.31.10
- zod: 4.4.3
- @clerk/nextjs: 7.5.10

## Test Results

### Vitest (unit tests) — GREEN

Command: `npm test` → `vitest run`

```
 Test Files  2 passed (2)
      Tests  5 passed (5)
   Start at  14:15:42
   Duration  256ms
```

Tests in:
- `tests/sanity.test.ts`: 1 test (harness check)
- `tests/env.test.ts`: 4 tests (parseEnv validation)

### TypeScript — CLEAN

Command: `npx tsc --noEmit` → no output (zero errors)

## Changed Files

### New files created:
- `vitest.config.ts`
- `tests/setup.ts`
- `tests/sanity.test.ts`
- `tests/env.test.ts`
- `lib/types.ts`
- `lib/env.ts`
- `db/schema.ts`
- `db/index.ts`
- `db/queries.ts`
- `drizzle.config.ts`
- `middleware.ts`
- `playwright.config.ts`
- `e2e/landing.spec.ts`
- `.env.example`
- `.env.local` (temp, for drizzle-kit generate — contains `postgres://user:pass@localhost/db`)
- `drizzle/0000_stormy_dexter_bennett.sql` (generated migration)

### Copied from create-next-app scaffold:
- `app/layout.tsx` (overwritten with ClerkProvider)
- `app/page.tsx` (overwritten with landing page)
- `app/globals.css`, `app/favicon.ico`, `app/page.module.css`
- `next.config.ts`, `next-env.d.ts`, `tsconfig.json`, `eslint.config.mjs`
- `package.json` (scripts added), `package-lock.json`
- `.gitignore`
- `public/` (SVG assets)

## Self-Review Findings

1. **Clerk peer dep conflict**: `@clerk/nextjs@7.5.10` has peer dep `react@"^18.0.0 || ~19.0.3 || ~19.1.4 || ..."`. We have `react@19.1.0` which doesn't satisfy `~19.1.4` (requires >=19.1.4). Used `--legacy-peer-deps` to work around. This is a known Clerk/React version skew issue and should be functional.

2. **`lib/env.ts` module-level `parseEnv()`**: Confirmed safe — `tests/setup.ts` runs as a setupFile before test modules are imported, so env vars are set before `lib/env.ts` is first imported in tests.

3. **Drizzle constraint syntax**: Used array form `(t) => [uniqueIndex(...).on(...)]` as required for drizzle-orm ≥ 0.30. Confirmed with drizzle-kit generate success (8 tables, 4 unique indexes).

4. **`db/index.ts` not imported in tests**: Neither `sanity.test.ts` nor `env.test.ts` import from `db/index.ts` or `db/queries.ts`, avoiding any Neon connection attempt during tests.

5. **`upsertAsset` not defined** in `db/queries.ts` as per Task 1 constraint.

## Issues / Concerns

- `.env.local` contains a dummy postgres URL (`postgres://user:pass@localhost/db`). For real dev use, this needs to be replaced with a real Neon DATABASE_URL.
- Playwright E2E tests are not expected to pass without live Clerk keys and a running app — this is acceptable per task requirements.
- The `app/page.module.css` file from the scaffold is still present but unused (page.tsx no longer imports it). This is harmless but could be cleaned up in a future task.
