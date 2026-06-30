### Task 1: 셋업 / env / 공유 타입 / 데이터 모델 / Clerk / 랜딩

**Files:**
- Create: `package.json`(scaffold), `tsconfig.json`(scaffold), `next.config.ts`(scaffold), `.eslintrc`(scaffold)
- Create: `vitest.config.ts`, `playwright.config.ts`, `tests/setup.ts`, `tests/env.test.ts`, `e2e/landing.spec.ts`
- Create: `lib/types.ts`, `lib/env.ts`, `.env.example`
- Create: `db/schema.ts`, `db/index.ts`, `db/queries.ts`, `drizzle.config.ts`
- Create(통합계약 E/F): `middleware.ts`, `app/layout.tsx`, `app/page.tsx`
- Modify: create-next-app이 생성한 `app/layout.tsx`/`app/page.tsx`를 아래 내용으로 덮어씀

**Interfaces:**
- **Consumes:** 외부 패키지만 (`next`, `@clerk/nextjs`, `drizzle-orm`, `@neondatabase/serverless`, `drizzle-kit`, `zod`, `vitest`, `vite-tsconfig-paths`, `@playwright/test`, `dotenv`). 다른 Task 모듈 consume 없음(기반 Task).
- **Produces (정확 시그니처):**
  - `lib/types.ts`: `Plan`, `CardStatus`, `NsfwStatus`, `Visibility`, `SourceType`, `AssetKind`, `Actor`, `interface CardRow`
  - `lib/env.ts`: `export const env: { R2_PUBLIC_BASE_URL: string; CLAIM_TOKEN_SECRET: string; NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: string; CLERK_SECRET_KEY: string; … }` + `parseEnv(source?)`
  - `db/schema.ts`: `users, cards, assets, captureJobs, renderJobs, events, usageQuota, stripeEvents` (assets·capture_jobs·render_jobs·usage_quota unique 제약 포함)
  - `db/index.ts`: `export const db`
  - `db/queries.ts`: `export function upsertAsset(input: { cardId: string; kind: AssetKind; r2Key: string; width: number; height: number; bytes: number; contentType: string; watermarked: boolean }): Promise<void>`
  - `middleware.ts`(통합계약 E), `app/layout.tsx`(ClerkProvider), `app/page.tsx`(통합계약 F: "무료로 만들기"→`/create`)

---

- [ ] **Step 1: Next.js 15 프로젝트 스캐폴드**

프로젝트 루트(`before-after/`)에서 실행:

```bash
npx create-next-app@latest . \
  --typescript --app --eslint \
  --no-tailwind --no-src-dir \
  --import-alias "@/*" --use-npm --no-turbopack
```

확인:

```bash
npx next --version
# 예상: Next.js v15.x.x
cat tsconfig.json | grep '"@/\*"'
# 예상: "@/*": ["./*"]   (import alias 확인)
```

---

- [ ] **Step 2: 의존성 설치**

```bash
npm install @clerk/nextjs drizzle-orm @neondatabase/serverless zod
npm install -D drizzle-kit vitest vite-tsconfig-paths @playwright/test dotenv
npx playwright install chromium
```

확인:

```bash
node -e "require('@clerk/nextjs'); require('drizzle-orm'); require('zod'); console.log('deps ok')"
# 예상: deps ok
```

---

- [ ] **Step 3: Vitest 하니스 + 테스트 셋업 파일 (실패→통과)**

먼저 `vitest.config.ts` 생성:

```ts
import { defineConfig } from 'vitest/config';
import tsconfigPaths from 'vite-tsconfig-paths';

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    setupFiles: ['./tests/setup.ts'],
  },
});
```

`tests/setup.ts` 생성 (eager env 파싱이 테스트에서 깨지지 않도록 더미 필수 env 주입):

```ts
process.env.DATABASE_URL ??= 'postgres://user:pass@localhost:5432/db';
process.env.R2_PUBLIC_BASE_URL ??= 'https://cdn.example.com';
process.env.CLAIM_TOKEN_SECRET ??= 'test-secret-0123456789';
process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ??= 'pk_test_x';
process.env.CLERK_SECRET_KEY ??= 'sk_test_x';
```

sanity 테스트 `tests/sanity.test.ts` 생성:

```ts
import { describe, it, expect } from 'vitest';

describe('harness', () => {
  it('vitest 가 동작한다', () => {
    expect(1 + 1).toBe(2);
  });
});
```

`package.json` scripts에 추가 (test/test:e2e/db 스크립트):

```jsonc
// package.json "scripts" 블록에 병합
"test": "vitest run",
"test:watch": "vitest",
"test:e2e": "playwright test",
"db:generate": "drizzle-kit generate",
"db:migrate": "drizzle-kit migrate"
```

확인:

```bash
npm run test
# 예상: Test Files 1 passed (1) / Tests 1 passed (1)
```

---

- [ ] **Step 4: lib/types.ts (공유 타입, 계약 verbatim)**

`lib/types.ts` 생성:

```ts
export type Plan = 'free' | 'pro';
export type CardStatus = 'queued' | 'normalize' | 'caption' | 'nsfw' | 'og' | 'ready' | 'failed';
export type NsfwStatus = 'pending' | 'safe' | 'flagged';
export type Visibility = 'public' | 'private';
export type SourceType = 'url' | 'upload';
export type AssetKind = 'before' | 'after' | 'og' | 'mp4' | 'before_2x' | 'after_2x';
export type Actor = { kind: 'user'; userId: string; plan: Plan } | { kind: 'anon'; ip: string };

export interface CardRow {
  id: string; slug: string; userId: string | null; title: string | null;
  sourceType: SourceType; beforeSource: string | null; afterSource: string | null;
  beforeKey: string | null; afterKey: string | null; ogKey: string | null; mp4Key: string | null;
  beforeHash: string | null; afterHash: string | null;
  viewport: { w: number; h: number; dpr: number; device?: string } | null; handlePos: number | null;
  visibility: Visibility; planAtCreation: Plan; hasWatermark: boolean; privateToken: string | null;
  aiStatus: string | null; aiHeadline: string | null; aiChanges: string[] | null; aiTweet: string | null;
  nsfwStatus: NsfwStatus; status: CardStatus; errorCode: string | null;
  orgId: string | null; collectionId: string | null;
  createdAt: Date; updatedAt: Date;
}
```

확인:

```bash
npx tsc --noEmit
# 예상: 에러 없음 (종료코드 0)
```

---

- [ ] **Step 5: lib/env.ts 실패 테스트 작성 (TDD)**

`tests/env.test.ts` 생성:

```ts
import { describe, it, expect } from 'vitest';
import { parseEnv } from '@/lib/env';

const base = {
  DATABASE_URL: 'postgres://u:p@h:5432/d',
  R2_PUBLIC_BASE_URL: 'https://cdn.example.com',
  CLAIM_TOKEN_SECRET: 'a-very-long-secret-string',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test',
  CLERK_SECRET_KEY: 'sk_test',
};

describe('parseEnv', () => {
  it('필수 키가 모두 있으면 통과한다', () => {
    expect(parseEnv(base as any).R2_PUBLIC_BASE_URL).toBe('https://cdn.example.com');
  });
  it('R2_PUBLIC_BASE_URL 누락 시 throw', () => {
    const { R2_PUBLIC_BASE_URL, ...rest } = base;
    expect(() => parseEnv(rest as any)).toThrow();
  });
  it('CLAIM_TOKEN_SECRET 가 너무 짧으면 throw', () => {
    expect(() => parseEnv({ ...base, CLAIM_TOKEN_SECRET: 'short' } as any)).toThrow();
  });
});
```

실패 확인:

```bash
npm run test -- tests/env.test.ts
# 예상: FAIL — Cannot find module '@/lib/env' (아직 미작성)
```

---

- [ ] **Step 6: lib/env.ts 최소 구현 (통과) + .env.example**

`lib/env.ts` 생성 (필수 키는 strict, 다운스트림 Task 전용 키는 optional — 해당 Task가 사용 시점에 강제):

```ts
import { z } from 'zod';

export const envSchema = z.object({
  // 필수 (Task 1에서 즉시 사용)
  DATABASE_URL: z.string().url(),
  R2_PUBLIC_BASE_URL: z.string().url(),           // 정합성: 단일 R2_PUBLIC_BASE_URL
  CLAIM_TOKEN_SECRET: z.string().min(16),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
  CLERK_SECRET_KEY: z.string().min(1),

  // R2 (Task 2)
  R2_ACCOUNT_ID: z.string().optional(),
  R2_ACCESS_KEY_ID: z.string().optional(),
  R2_SECRET_ACCESS_KEY: z.string().optional(),
  R2_BUCKET: z.string().optional(),
  R2_ENDPOINT: z.string().optional(),

  // 캡처 (Task 5)
  SCREENSHOTONE_ACCESS_KEY: z.string().optional(),
  SCREENSHOTONE_SECRET_KEY: z.string().optional(),
  URLBOX_API_KEY: z.string().optional(),
  URLBOX_API_SECRET: z.string().optional(),

  // AI 비전 (Task 8) — 모델은 코드 상수 claude-sonnet-4-6 단일
  ANTHROPIC_API_KEY: z.string().optional(),

  // 결제 (Task 13)
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  STRIPE_PRICE_PRO: z.string().optional(),

  // 레이트리밋 (Task 12)
  UPSTASH_REDIS_REST_URL: z.string().optional(),
  UPSTASH_REDIS_REST_TOKEN: z.string().optional(),

  // 봇 방어 (Task 12)
  TURNSTILE_SECRET_KEY: z.string().optional(),
  NEXT_PUBLIC_TURNSTILE_SITE_KEY: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  return envSchema.parse(source);
}

export const env: Env = parseEnv();
```

`.env.example` 생성:

```bash
# --- 필수 ---
DATABASE_URL="postgres://USER:PASSWORD@HOST/db?sslmode=require"   # Neon
R2_PUBLIC_BASE_URL="https://cdn.example.com"                      # 단일 공개 베이스 URL
CLAIM_TOKEN_SECRET="change-me-min-16-chars"
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY="pk_test_xxx"
CLERK_SECRET_KEY="sk_test_xxx"

# --- R2 (Task 2) ---
R2_ACCOUNT_ID=""
R2_ACCESS_KEY_ID=""
R2_SECRET_ACCESS_KEY=""
R2_BUCKET=""
R2_ENDPOINT=""

# --- 캡처 (Task 5) ---
SCREENSHOTONE_ACCESS_KEY=""
SCREENSHOTONE_SECRET_KEY=""
URLBOX_API_KEY=""
URLBOX_API_SECRET=""

# --- AI (Task 8) ---
ANTHROPIC_API_KEY=""

# --- 결제 (Task 13) ---
STRIPE_SECRET_KEY=""
STRIPE_WEBHOOK_SECRET=""
STRIPE_PRICE_PRO=""

# --- 레이트리밋 (Task 12) ---
UPSTASH_REDIS_REST_URL=""
UPSTASH_REDIS_REST_TOKEN=""

# --- 봇 방어 (Task 12) ---
TURNSTILE_SECRET_KEY=""
NEXT_PUBLIC_TURNSTILE_SITE_KEY=""
```

통과 확인:

```bash
npm run test -- tests/env.test.ts
# 예상: Tests 3 passed (3)
```

---

- [ ] **Step 7: db/schema.ts (데이터 모델 전체)**

`db/schema.ts` 생성 (CardRow 필드 1:1 + assets/capture_jobs/render_jobs/usage_quota unique):

```ts
import { pgTable, text, integer, boolean, timestamp, jsonb, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { CardStatus, NsfwStatus, Plan, Visibility, SourceType, AssetKind } from '@/lib/types';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  clerkId: text('clerk_id').unique(),
  email: text('email'),
  handle: text('handle').unique(),                                  // /u/{handle} 갤러리 URL
  plan: text('plan').$type<Plan>().notNull().default('free'),
  referredBy: uuid('referred_by'),                                  // K-factor 추천 체인
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubId: text('stripe_sub_id'),
  planStatus: text('plan_status'),
  currentPeriodEnd: timestamp('current_period_end'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const cards = pgTable('cards', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  userId: uuid('user_id'),                                          // null = 익명
  title: text('title'),
  sourceType: text('source_type').$type<SourceType>().notNull(),
  beforeSource: text('before_source'),
  afterSource: text('after_source'),
  beforeKey: text('before_key'),
  afterKey: text('after_key'),
  ogKey: text('og_key'),
  mp4Key: text('mp4_key'),
  beforeHash: text('before_hash'),                                  // 콘텐츠해시 캐시 소스
  afterHash: text('after_hash'),
  viewport: jsonb('viewport').$type<{ w: number; h: number; dpr: number; device?: string }>(),
  handlePos: integer('handle_pos'),
  visibility: text('visibility').$type<Visibility>().notNull().default('public'),
  planAtCreation: text('plan_at_creation').$type<Plan>().notNull().default('free'),
  hasWatermark: boolean('has_watermark').notNull().default(true),
  privateToken: text('private_token'),
  aiStatus: text('ai_status'),
  aiHeadline: text('ai_headline'),
  aiChanges: jsonb('ai_changes').$type<string[]>(),
  aiTweet: text('ai_tweet'),
  nsfwStatus: text('nsfw_status').$type<NsfwStatus>().notNull().default('pending'),
  status: text('status').$type<CardStatus>().notNull().default('queued'),
  errorCode: text('error_code'),
  orgId: uuid('org_id'),                                            // Team seam
  collectionId: uuid('collection_id'),                             // 갤러리 seam
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const assets = pgTable('assets', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  kind: text('kind').$type<AssetKind>().notNull(),
  r2Key: text('r2_key').notNull(),
  width: integer('width').notNull(),
  height: integer('height').notNull(),
  bytes: integer('bytes').notNull(),
  contentType: text('content_type').notNull(),
  watermarked: boolean('watermarked').notNull().default(false),
  status: text('status'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  cardKindUnique: uniqueIndex('assets_card_id_kind_unique').on(t.cardId, t.kind),  // upsertAsset 충돌 키
}));

export const captureJobs = pgTable('capture_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  target: text('target').notNull(),                                // before|after
  vendor: text('vendor'),                                          // screenshotone|urlbox
  status: text('status'),
  attempts: integer('attempts').notNull().default(0),
  errorCode: text('error_code'),
  screenshotUrl: text('screenshot_url'),
  finishedAt: timestamp('finished_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  cardTargetUnique: uniqueIndex('capture_jobs_card_id_target_unique').on(t.cardId, t.target),
}));

export const renderJobs = pgTable('render_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  kind: text('kind').notNull(),                                    // mp4|og
  status: text('status'),
  outputKey: text('output_key'),
  error: text('error'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => ({
  cardKindUnique: uniqueIndex('render_jobs_card_id_kind_unique').on(t.cardId, t.kind),
}));

export const events = pgTable('events', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  kind: text('kind').notNull(),                                    // og_impression|page_view|drag|cta_click|download|signup
  ref: text('ref'),
  src: text('src'),                                                // og|mp4|watermark|page
  ua: text('ua'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const usageQuota = pgTable('usage_quota', {
  id: uuid('id').defaultRandom().primaryKey(),
  subject: text('subject').notNull(),                             // user_id 또는 anon_ip
  period: text('period').notNull(),                              // YYYY-MM-DD (일일 캡)
  capturesUsed: integer('captures_used').notNull().default(0),
  rendersUsed: integer('renders_used').notNull().default(0),
  aiUsed: integer('ai_used').notNull().default(0),
}, (t) => ({
  subjectPeriodUnique: uniqueIndex('usage_quota_subject_period_unique').on(t.subject, t.period),
}));

export const stripeEvents = pgTable('stripe_events', {
  id: text('id').primaryKey(),                                    // webhook 멱등 키
  processedAt: timestamp('processed_at').notNull().defaultNow(),
});
```

확인:

```bash
npx tsc --noEmit
# 예상: 에러 없음
```

---

- [ ] **Step 8: db/index.ts (Drizzle/Neon 클라이언트)**

`db/index.ts` 생성:

```ts
import { neon } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';
import { env } from '@/lib/env';
import * as schema from './schema';

const sql = neon(env.DATABASE_URL);
export const db = drizzle(sql, { schema });
```

확인:

```bash
npx tsc --noEmit
# 예상: 에러 없음
```

---

- [ ] **Step 9: db/queries.ts (upsertAsset, 정합성: assets는 upsertAsset로만 INSERT)**

`db/queries.ts` 생성:

```ts
import { db } from './index';
import { assets } from './schema';
import type { AssetKind } from '@/lib/types';

export async function upsertAsset(input: {
  cardId: string; kind: AssetKind; r2Key: string;
  width: number; height: number; bytes: number; contentType: string; watermarked: boolean;
}): Promise<void> {
  await db.insert(assets).values({
    cardId: input.cardId,
    kind: input.kind,
    r2Key: input.r2Key,
    width: input.width,
    height: input.height,
    bytes: input.bytes,
    contentType: input.contentType,
    watermarked: input.watermarked,
  }).onConflictDoUpdate({
    target: [assets.cardId, assets.kind],   // assets_card_id_kind_unique
    set: {
      r2Key: input.r2Key,
      width: input.width,
      height: input.height,
      bytes: input.bytes,
      contentType: input.contentType,
      watermarked: input.watermarked,
    },
  });
}
```

확인:

```bash
npx tsc --noEmit && npm run test
# 예상: tsc 에러 없음 / 모든 테스트 passed
```

---

- [ ] **Step 10: drizzle.config.ts + 마이그레이션 생성**

`drizzle.config.ts` 생성:

```ts
import { defineConfig } from 'drizzle-kit';
import { config } from 'dotenv';

config({ path: '.env.local' });

export default defineConfig({
  schema: './db/schema.ts',
  out: './drizzle',
  dialect: 'postgresql',
  dbCredentials: { url: process.env.DATABASE_URL! },
});
```

마이그레이션 SQL 생성(DB 연결 없이 schema로부터 SQL만 산출):

```bash
npm run db:generate
# 예상: drizzle/0000_*.sql 생성, "Your SQL migration file ➜ drizzle/0000_*.sql" 출력
ls drizzle/*.sql
# 예상: drizzle/0000_xxxx.sql
```

(.env.local 에 실제 Neon DATABASE_URL 채운 후) 적용:

```bash
npm run db:migrate
# 예상: 8개 테이블 생성 완료(에러 없음)
```

---

- [ ] **Step 11: middleware.ts (통합계약 E — 공개 라우트 화이트리스트, 익명 userId null 허용)**

`middleware.ts` 생성. 통합계약 E의 공개 라우트(`/`, `/c/*`, `/u/*`, `/r/*`, `/pricing`, `/report`, `/api/events`, `/api/jobs/process`)는 익명 허용이며, 익명 카드 생성 경로(`/create`, `/api/cards`, `/api/upload/presign`)도 익명 허용이라 보호하지 않는다. 로그인 필수는 대시보드 계열만 `auth.protect()` 한다:

```ts
import { clerkMiddleware, createRouteMatcher } from '@clerk/nextjs/server';

// 로그인 필수 라우트만 보호한다.
// 그 외 전부 익명 허용(auth() userId = null) — 통합계약 E 공개 라우트:
//   /, /c/*, /u/*, /r/*, /pricing, /report, /api/events, /api/jobs/process
//   (+ 익명 카드 생성 경로 /create, /api/cards, /api/upload/presign)
const isProtectedRoute = createRouteMatcher(['/dashboard(.*)']);

export default clerkMiddleware(async (auth, req) => {
  if (isProtectedRoute(req)) {
    await auth.protect();
  }
});

export const config = {
  matcher: [
    // _next 및 정적 파일 제외, 그 외 전 경로
    '/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)',
    // API/trpc 항상 통과
    '/(api|trpc)(.*)',
  ],
};
```

확인:

```bash
npx tsc --noEmit
# 예상: 에러 없음
```

---

- [ ] **Step 12: app/layout.tsx (ClerkProvider) + app/page.tsx (통합계약 F 랜딩)**

`app/layout.tsx` 덮어쓰기:

```tsx
import type { Metadata } from 'next';
import { ClerkProvider } from '@clerk/nextjs';
import './globals.css';

export const metadata: Metadata = {
  title: '비포애프터',
  description: '머지/배포하면 너의 UI 개선이 드래그 가능한 before/after 슬라이더 카드가 된다.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <ClerkProvider>
      <html lang="ko">
        <body>{children}</body>
      </html>
    </ClerkProvider>
  );
}
```

`app/page.tsx` 덮어쓰기 ("무료로 만들기" → `/create`):

```tsx
import Link from 'next/link';

export default function Home() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '96px 24px', textAlign: 'center' }}>
      <h1 style={{ fontSize: 44, fontWeight: 800, lineHeight: 1.15 }}>
        머지하면, 너의 UI 개선이 드래그 가능한 before/after 카드가 된다.
      </h1>
      <p style={{ marginTop: 16, fontSize: 18, color: '#555' }}>
        before/after 화면을 올리면 인터랙티브 슬라이더 + AI 캡션 + 공유용 OG 이미지를 자동 생성합니다.
      </p>
      <Link
        href="/create"
        style={{
          display: 'inline-block', marginTop: 32, padding: '14px 28px',
          background: '#111', color: '#fff', borderRadius: 10, fontWeight: 700, textDecoration: 'none',
        }}
      >
        무료로 만들기
      </Link>
    </main>
  );
}
```

확인:

```bash
npx tsc --noEmit
# 예상: 에러 없음
```

---

- [ ] **Step 13: Playwright 스모크 (랜딩 CTA → /create)**

`playwright.config.ts` 생성:

```ts
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  use: { baseURL: 'http://localhost:3000' },
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
```

`e2e/landing.spec.ts` 생성:

```ts
import { test, expect } from '@playwright/test';

test('랜딩에 "무료로 만들기" CTA가 있고 /create 로 링크된다', async ({ page }) => {
  await page.goto('/');
  const cta = page.getByRole('link', { name: '무료로 만들기' });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute('href', '/create');
});
```

확인 (`.env.local` 필수 키 채운 상태에서):

```bash
npm run test:e2e -- e2e/landing.spec.ts
# 예상: 1 passed
```

---

- [ ] **Step 14: lint + 전체 검증**

```bash
npm run lint
# 예상: No ESLint warnings or errors
npx tsc --noEmit && npm run test
# 예상: tsc 에러 없음 / Tests 4 passed (sanity 1 + env 3)
```

---

- [ ] **Step 15: 커밋**

```bash
git add -A
git commit -m "Task 1: 셋업 + env + 데이터 모델 + Clerk + 랜딩

- Next.js 15 App Router + TS + Vitest + Playwright + ESLint 스캐폴드
- lib/types.ts (CardRow 등 공유 타입 계약 verbatim)
- lib/env.ts (zod, R2_PUBLIC_BASE_URL/CLAIM_TOKEN_SECRET/Clerk 키) + .env.example
- db/schema.ts (users/cards/assets/capture_jobs/render_jobs/events/usage_quota/stripe_events,
  assets·capture_jobs·render_jobs·usage_quota unique) + drizzle 마이그레이션
- db/index.ts(Neon/Drizzle), db/queries.ts(upsertAsset onConflictDoUpdate)
- 통합계약 E: @clerk/nextjs + middleware.ts(공개 라우트, 익명 userId null) + layout ClerkProvider
- 통합계약 F: 랜딩 app/page.tsx (\"무료로 만들기\" → /create)

Claude-Session: https://claude.ai/code/session_01PbRjH7Scsvd4prbMCYEB8a"
```

---

