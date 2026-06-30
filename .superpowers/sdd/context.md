# 비포애프터 v0 Implementation Plan

> For agentic workers: 이 계획은 독립적으로 실행 가능한 16개 Task로 분해된다. 각 Task는 아래 [통합 계약]과 [인터페이스 계약]을 **글자 그대로** 구현한다. 시그니처·결선 지점·상수는 재해석/재구현 금지. 계약 항목번호 = Task번호.

## Goal

before/after 화면(업로드 우선 / URL 자동캡처 보조)을 받아 드래그 가능한 인터랙티브 슬라이더 카드 + AI 캡션 + 정적 OG 이미지를 자동 생성·공유하는 독립 웹 도구. 모든 무료 산출물의 워터마크가 클릭 유입 바이럴 루프(워터마크 → OG 임프레션 → 클릭 → 가입 → K-factor)를 만든다. 8주, 1인, Next.js/Vercel 기반 v0.

## Architecture

```
Client (위저드/카드/대시보드)
  │  ① 업로드: R2 presigned PUT 직행 (Vercel 대역폭 0)
  │  ② URL: Server Action createCard
  ▼
Next.js on Vercel (제어면)
  ├─ Server Actions (createCard / claimCard / updateCaption / takedown)
  ├─ API Routes (/api/upload/presign, /api/cards, /api/events,
  │              /api/jobs/process, /api/webhooks/stripe)
  └─ enqueue(card.id) ──▶ Job Queue (QStash/Inngest)
                              │
                              ▼  POST /api/jobs/process (러너 import로 레지스트리 활성)
            오케스트레이터: normalize → caption → nsfw → og → ready
              │ getRunner(name)(card) → StepResult{ next, patch }
              │ patch 머지 저장은 오케스트레이터 책임 (영속)
              ├─ 'caption' runner → lib/ai (Claude 비전, 콘텐츠해시 캐시)
              ├─ 'nsfw'    runner → lib/moderation (classifyNsfw)
              └─ 'og'      runner → lib/og (renderOg, @vercel/og)
  외부: ScreenshotOne/Urlbox(캡처) · R2+CDN(자산, egress 0) · Neon/Drizzle(메타)
        · Clerk(인증) · Stripe(결제) · Upstash(레이트리밋) · Turnstile · Sentry
```

핵심 불변식: 무거운 작업 인라인 금지(전부 큐), 비밀키 서버/워커 전용, 저장 산출물은 항상 래스터(원본 HTML/SVG 호스팅 금지), SSRF 앱 검증은 위탁 불가.

## Tech Stack

- **프레임워크:** Next.js 15 (App Router) on Vercel
- **인증:** Clerk (`@clerk/nextjs`, 익명 생성 허용 + claim)
- **DB:** Neon Postgres + Drizzle ORM
- **저장/CDN:** Cloudflare R2 (egress 0) + Cloudflare CDN — 단일 `R2_PUBLIC_BASE_URL`
- **캡처:** ScreenshotOne(주력) + Urlbox(폴백) 어댑터
- **AI 비전:** **claude-sonnet-4-6** (단일 모델, 캡션·변경점·트윗 초안 structured output)
- **OG:** `@vercel/og` (1200×630 슬라이더 프레임)
- **잡 큐:** QStash/Inngest (스텝 러너 레지스트리 + 오케스트레이터)
- **레이트리밋:** Upstash Redis (sliding-window)
- **결제:** Stripe (Checkout/Portal/Webhook, 멱등)
- **봇 방어:** Cloudflare Turnstile
- **관측:** Sentry
- **[fast-follow]** Fly.io ffmpeg 워커 (MP4 와이프, scale-to-zero, lazy)

## Global Constraints

> 아래 전역 제약은 모든 Task가 verbatim 준수한다.

- **claim 토큰 단일 모듈:** `lib/auth/claim-token.ts` (Task 7 생산). Task 12는 `import`만, 재구현 금지.
  - `signClaimToken(cid)` → `` `${payloadB64}.${sig}` `` (점 2분할). `payloadB64 = base64url(JSON.stringify({ cid, exp: Date.now() + 7*24*3600*1000 }))` (exp = epoch ms). `sig = base64url(HMAC_SHA256(env.CLAIM_TOKEN_SECRET, payloadB64))` (메시지 = payloadB64 문자열 그 자체).
  - `verifyClaimToken(token)` → 점 2분할, payloadB64 재서명 일치 + exp > Date.now() 면 `{cid}`, 아니면 `null`.
  - `createCard`와 `claimCard`는 반드시 이 두 함수만 사용.
- **스텝 러너 레지스트리:** `lib/queue` (Task 7 생산).
  - `type StepResult = { next: CardStatus; patch?: Partial<CardRow> }` — patch는 오케스트레이터가 cards에 머지 저장(영속은 오케스트레이터 책임).
  - `registerStepRunner(name, fn)` / `getRunner(name)` → runner 또는 throws `runner_not_registered`.
  - 도메인 모듈이 자기 러너를 파일 로드 side-effect로 등록: Task8 `'caption'`, Task9 `'og'`, Task15 `'nsfw'`. 러너는 card에서 키/해시를 읽어 도메인 함수 호출 후 결과를 patch로 반환.
  - `app/api/jobs/process/route.ts` 상단에 `import '@/lib/ai'; import '@/lib/og'; import '@/lib/moderation';` (러너 등록 트리거 — 주석 금지, 실제 활성).
  - **파이프라인 순서: normalize → caption → nsfw → og → ready.** nsfw 러너는 status:'og'가 아니라 분류 후 patch`{nsfw_status}`로 반환하고 `next='og'`. 재시도는 status로 완료 스텝 건너뛰되 nsfw_status로 NSFW 미스킵.
- **createCard 결선 순서 고정** (`actions/create-card.ts`, Task 7):
  1. `verifyTurnstile(token, ip)` 실패 → `{ ok:false, errorCode:'turnstile_failed' }`
  2. `checkQuota(actor)` 실패 → `{ ok:false, errorCode:'quota_exceeded' }` (checkQuota는 mutating=증가)
  3. cards row 생성: 로그인 시 `hasWatermark = user.plan!=='pro'`, `visibility = (Pro만 private 허용, 그 외 public)`, `planAtCreation = user.plan`; 익명 = free/public/watermark.
  4. `signClaimToken(card.id)` → token
  5. `enqueue(card.id)` → `{ ok:true, slug, token }`
  - `app/api/cards/route.ts`: `quota_exceeded`→HTTP 429, `turnstile_failed`→403 매핑.
  - `/create` 잔여 표시는 `peekQuota(actor)`(비증가, Task 12) 사용. **checkQuota를 페이지 렌더에서 호출 금지.**
- **이벤트 결선:** 카드 페이지(Task 11) mount 시 `page_view`, 드래그 시 `drag`를 POST `/api/events`. claimCard/가입 성공 시 `signup` 기록. `getCardStats`는 항상 **card.id**로 호출·집계(slug 아님). 갤러리(Task 14)도 card.id.
- **정합성 필수:** `R2_PUBLIC_BASE_URL` 단일 / 콘텐츠해시(`before_hash`, `after_hash`) 캐시 / 비전 모델 **claude-sonnet-4-6** 단일 / `assets`는 `upsertAsset`로 INSERT.

---

## File Structure

```
before-after/
├── middleware.ts                      # [Task 1] Clerk middleware. 공개 라우트: /, /c/*, /u/*, /r/*, /pricing, /report, /api/events, /api/jobs/process. 익명 auth() userId null 허용
├── drizzle.config.ts                  # [Task 1] Drizzle 설정 (Neon)
├── vitest.config.ts                   # [Task 1] 테스트 하니스
│
├── app/
│   ├── layout.tsx                     # [Task 1] ClerkProvider 루트 레이아웃
│   ├── page.tsx                       # [Task 1] 랜딩. "무료로 만들기" CTA → /create
│   ├── sign-in/[[...sign-in]]/page.tsx# [Task 12] Clerk 로그인 페이지
│   ├── create/page.tsx                # [Task 10] 생성 위저드 진입(peekQuota 잔여 표시)
│   ├── c/[slug]/
│   │   ├── page.tsx                   # [Task 11] 카드 페이지(슬라이더+share-bar+caption-editor). mount→page_view
│   │   ├── status/route.ts           # [Task 11] 잡 상태 SSE (부분 공개 상태머신)
│   │   └── og/route.tsx              # [Task 9] @vercel/og 렌더 엔드포인트(renderOg)
│   ├── u/[handle]/page.tsx            # [Task 14] 개인 갤러리 + 성과 배지. getCardStats(card.id)
│   ├── r/[id]/route.ts               # [Task 14] redirect 추적: cta_click INSERT 후 302
│   ├── dashboard/page.tsx            # [Task 13] 대시보드 + 미귀속 익명 카드 claim UI
│   ├── pricing/page.tsx              # [Task 13] 요금제(무료/Pro $15)
│   ├── report/page.tsx              # [Task 15] DMCA/takedown 신고 폼 + 권한 체크박스
│   └── api/
│       ├── upload/presign/route.ts   # [Task 4] R2 presigned PUT 발급
│       ├── jobs/process/route.ts     # [Task 7] 오케스트레이터 진입. 상단 러너 import 3종(활성)
│       ├── cards/route.ts            # [Task 7] createCard 래핑. quota→429 / turnstile→403
│       ├── events/route.ts           # [Task 6] 이벤트 수집 INSERT
│       └── webhooks/stripe/route.ts  # [Task 13] Stripe webhook(멱등, plan 동기화)
│
├── actions/
│   ├── create-card.ts                # [Task 7] createCard 결선 C (순서 고정)
│   ├── claim-card.ts                 # [Task 12] claimCard(verifyClaimToken import만)
│   ├── update-caption.ts             # [Task 11] 캡션 사용자 편집 저장
│   └── takedown.ts                   # [Task 15] 신고 접수 + 권한 체크
│
├── lib/
│   ├── env.ts                        # [Task 1] env 스키마 검증(단일 R2_PUBLIC_BASE_URL, CLAIM_TOKEN_SECRET, Clerk 키 등)
│   ├── types.ts                      # [Task 1] CardRow, CardStatus, NsfwStatus, Plan, Actor 등 공유 타입
│   ├── auth/
│   │   ├── claim-token.ts            # [Task 7] signClaimToken/verifyClaimToken (단일 모듈, 재구현 금지)
│   │   └── index.ts                  # [Task 12] getActor/현재 사용자 해석(익명 IP 허용)
│   ├── storage/index.ts              # [Task 2] R2 presigned 업/다운, publicUrl(key)=R2_PUBLIC_BASE_URL 결합
│   ├── ssrf/index.ts                 # [Task 3] validateUrl (순수, 외부호출 0, 단위 100%)
│   ├── upload/index.ts               # [Task 4] presign/normalize(매직바이트·sharp 재인코딩·EXIF·SVG거부·콘텐츠해시)
│   ├── capture/index.ts              # [Task 5] ScreenshotOne→Urlbox 폴백 어댑터(ScreenshotProvider)
│   ├── events/index.ts               # [Task 6] recordEvent / getCardStats(cardId)
│   ├── queue/index.ts                # [Task 7] StepResult/registerStepRunner/getRunner/enqueue/오케스트레이터
│   ├── ai/index.ts                   # [Task 8] caption() + registerStepRunner('caption') side-effect, 콘텐츠해시 캐시
│   ├── og/index.ts                   # [Task 9] renderOg(card,{watermark}) + registerStepRunner('og') side-effect
│   ├── turnstile/index.ts            # [Task 12] verifyTurnstile(token, ip)
│   ├── ratelimit/index.ts            # [Task 12] checkQuota/peekQuota(Upstash, 일일 캡 3/10)
│   ├── billing/index.ts              # [Task 13] gate(user,feature), Stripe sync, 멱등 처리
│   └── moderation/index.ts           # [Task 15] classifyNsfw() + registerStepRunner('nsfw') side-effect
│
├── db/
│   ├── schema.ts                     # [Task 1] users/cards/assets/capture_jobs/render_jobs/events/usage_quota/stripe_events
│   ├── index.ts                      # [Task 1] Drizzle 클라이언트
│   └── queries.ts                    # [Task 1] upsertAsset 등 공유 쿼리
│
├── components/
│   ├── before-after-slider.tsx       # [Task 11] 드래그 슬라이더 (drag 이벤트 발화)
│   ├── share-bar.tsx                 # [Task 11] X 인텐트/공유 버튼
│   ├── caption-editor.tsx            # [Task 11] 편집 가능 캡션 초안
│   ├── create-wizard.tsx             # [Task 10] 업로드 우선/URL 보조 위저드 + Turnstile
│   ├── claim-button.tsx              # [Task 13] 익명 카드 claim 버튼
│   └── perf-badge.tsx                # [Task 14] 성과 배지 (👁 · ↔)
│
└── tests/
    ├── ssrf.test.ts                  # [Task 3] 차단/통과 테이블 전수 (CI 게이트)
    ├── upload.test.ts                # [Task 4] 매직바이트/SVG거부/EXIF/픽셀상한
    ├── capture.test.ts               # [Task 5] 벤더 mock 폴백 분기
    ├── claim-token.test.ts           # [Task 7] sign/verify 라운드트립·만료·변조
    ├── queue.test.ts                 # [Task 7] 러너 레지스트리·파이프라인 순서·재시도 스킵
    ├── billing.test.ts              # [Task 13] webhook 멱등·gate 분기
    └── og.snapshot.test.ts           # [Task 9] OG ImageResponse 스냅샷
```

---

## 인터페이스 계약

> 모든 export의 정확한 TS 시그니처. **항목번호 = Task번호.** 통합계약 A~G의 함수를 빠짐없이 포함.

### 1. 셋업 / 공유 타입 / 데이터 모델 / Clerk

```ts
// lib/types.ts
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

// db/queries.ts
export function upsertAsset(input: {
  cardId: string; kind: AssetKind; r2Key: string;
  width: number; height: number; bytes: number; contentType: string; watermarked: boolean;
}): Promise<void>;            // assets INSERT (정합성: assets는 upsertAsset로만 INSERT)

// lib/env.ts
export const env: {
  R2_PUBLIC_BASE_URL: string; CLAIM_TOKEN_SECRET: string;
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: string; CLERK_SECRET_KEY: string;
  /* DATABASE_URL, R2_*, SCREENSHOTONE_*, URLBOX_*, ANTHROPIC_API_KEY,
     STRIPE_*, UPSTASH_*, TURNSTILE_* … */
};
// middleware.ts          → Clerk authMiddleware(공개 라우트 화이트리스트, 익명 userId null 허용)
// app/layout.tsx         → <ClerkProvider>{children}</ClerkProvider>
// app/page.tsx           → 랜딩, "무료로 만들기" → /create
```

### 2. lib/storage

```ts
export function presignPut(key: string, contentType: string): Promise<{ url: string; key: string }>;
export function presignGet(key: string, expiresSec?: number): Promise<string>;
export function publicUrl(key: string): string;   // env.R2_PUBLIC_BASE_URL 단일 결합
export function putObject(key: string, body: Buffer, contentType: string): Promise<void>;
```

### 3. lib/ssrf (순수, 외부호출 0)

```ts
export class SsrfError extends Error { constructor(public reason: string); }
export function validateUrl(raw: string): Promise<URL>;  // 통과 시 URL, 실패 시 throw SsrfError
// 스킴 http/https · userinfo 거부 · 포트 80/443 · 호스트 차단목록 ·
// DNS→IP 대조(사설/루프백/링크로컬169.254/CGNAT/ULA/fe80/0.0.0.0/멀티캐스트, ipaddr.js) ·
// IPv4-mapped 정규화 · 진법 우회 파싱차단 · 리다이렉트 hop별 재검증(≤3)
```

### 4. lib/upload (콘텐츠해시)

```ts
// app/api/upload/presign/route.ts → POST { contentType } → { url, key }
export function normalize(key: string): Promise<{
  r2Key: string; width: number; height: number; hash: string;  // hash = 콘텐츠해시(before_hash/after_hash 소스)
}>; // 매직바이트/MIME 검증 + sharp 재인코딩(EXIF제거/SVG거부) + 동일 캔버스 정규화 + 픽셀/바이트 상한
```

### 5. lib/capture

```ts
export class CaptureError extends Error { constructor(public errorCode: string); }
export interface ScreenshotProvider {
  capture(input: { url: URL; viewport: { w: number; h: number; dpr: number } }): Promise<{ r2Key: string; w: number; h: number }>;
}
export function capture(input: { url: URL; viewport: { w: number; h: number; dpr: number } }): Promise<{ r2Key: string; w: number; h: number }>;
// ScreenshotOne 우선 → 실패 시 Urlbox 폴백 → 둘 다 실패 시 throw CaptureError(분류 errorCode)
```

### 6. lib/events

```ts
export type EventKind = 'og_impression' | 'page_view' | 'drag' | 'cta_click' | 'download' | 'signup';
export function recordEvent(input: { cardId: string; kind: EventKind; ref?: string; src?: string; ua?: string }): Promise<void>;
export function getCardStats(cardId: string): Promise<{ views: number; drags: number; ctaClicks: number; signups: number }>; // 항상 card.id
// app/api/events/route.ts → POST { cardId, kind, ref?, src? } → recordEvent
```

### 7. lib/queue + claim-token + createCard (결선 C)

```ts
// lib/auth/claim-token.ts  (단일 모듈, Task 12는 import만)
export function signClaimToken(cid: string): string;        // `${payloadB64}.${sig}`
export function verifyClaimToken(token: string): { cid: string } | null;

// lib/queue
export type StepResult = { next: CardStatus; patch?: Partial<CardRow> };
export type StepRunner = (card: CardRow) => Promise<StepResult>;
export function registerStepRunner(name: string, fn: StepRunner): void;
export function getRunner(name: string): StepRunner;        // 미등록 시 throw 'runner_not_registered'
export function enqueue(cardId: string): Promise<void>;
export function runPipeline(cardId: string): Promise<void>; // normalize→caption→nsfw→og→ready, patch 머지 저장 책임, 재시도 시 status로 완료스텝 스킵·nsfw_status로 NSFW 미스킵

// actions/create-card.ts  (순서 고정)
export type CreateCardResult = { ok: true; slug: string; token: string } | { ok: false; errorCode: 'turnstile_failed' | 'quota_exceeded' };
export function createCard(input: {
  actor: Actor; turnstileToken: string; ip: string;
  sourceType: SourceType; before: string; after: string;
  viewport?: { w: number; h: number; dpr: number }; visibility?: Visibility;
}): Promise<CreateCardResult>;
// app/api/cards/route.ts → createCard; quota_exceeded→429, turnstile_failed→403
// app/api/jobs/process/route.ts → import '@/lib/ai'; import '@/lib/og'; import '@/lib/moderation'; 후 runPipeline
```

### 8. lib/ai (러너 등록 side-effect)

```ts
export function caption(input: { beforeKey: string; afterKey: string; beforeHash: string; afterHash: string }): Promise<{
  headline: string; changes: string[]; tweet: string; confidence: 'high' | 'low';
}>; // claude-sonnet-4-6, 다운스케일, 콘텐츠해시(before_hash,after_hash) 캐시, 인젝션 방어, 폴백 일반문구
registerStepRunner('caption', /* card → caption() → patch{aiHeadline,aiChanges,aiTweet,aiStatus}, next:'nsfw' */);
```

### 9. lib/og (러너 등록 side-effect)

```ts
export function renderOg(card: CardRow, opts: { watermark: boolean }): Promise<{ r2Key: string; width: number; height: number }>;
// @vercel/og 1200×630 슬라이더 프레임 + drag 어포던스 (+워터마크 CTA when opts.watermark)
registerStepRunner('og', /* card → renderOg(card,{watermark:card.hasWatermark}) → upsertAsset + patch{ogKey}, next:'ready' */);
// app/c/[slug]/og/route.tsx 에서 서빙
```

### 10. 생성 위저드

```ts
// components/create-wizard.tsx → 업로드 우선/URL 보조 + Turnstile 위젯, presignPut 직행, createCard 호출
// app/create/page.tsx → peekQuota(actor) 잔여 표시 (checkQuota 호출 금지)
```

### 11. 카드 페이지

```ts
// actions/update-caption.ts
export function updateCaption(input: { cardId: string; headline: string; changes: string[]; tweet: string }): Promise<{ ok: boolean }>;
// components/before-after-slider.tsx → drag 시 POST /api/events {kind:'drag'}
// app/c/[slug]/page.tsx → mount 시 POST /api/events {kind:'page_view'}
// app/c/[slug]/status/route.ts → SSE 상태 스트림(부분 공개 status 배지)
```

### 12. 인증 / claim / 어뷰즈 방어

```ts
// lib/turnstile
export function verifyTurnstile(token: string, ip: string): Promise<boolean>;
// lib/ratelimit  (checkQuota 증가 / peekQuota 비증가, 일일 캡 익명3·계정10)
export function checkQuota(actor: Actor): Promise<boolean>;
export function peekQuota(actor: Actor): Promise<{ used: number; limit: number; remaining: number }>;
// actions/claim-card.ts
export function claimCard(token: string): Promise<{ ok: boolean; slug?: string }>; // verifyClaimToken import만, 성공 시 signup 기록
// app/sign-in/[[...sign-in]]/page.tsx → Clerk
```

### 13. 결제 / 게이트 / 대시보드

```ts
// lib/billing
export type Feature = 'watermark_free' | 'hi_res' | 'private';
export function gate(user: { plan: Plan }, feature: Feature): boolean;
export function handleStripeWebhook(event: unknown): Promise<void>; // stripe_events 멱등, users.plan 동기화
export function regenerateProAssets(cardId: string): Promise<void>;  // gate watermark_free→워터마크없는 OG, hi_res→before_2x/after_2x upsertAsset
// app/api/webhooks/stripe/route.ts · app/pricing/page.tsx · app/dashboard/page.tsx(claim UI) · components/claim-button.tsx
```

### 14. 바이럴

```ts
// app/r/[id]/route.ts → recordEvent {kind:'cta_click', src} 후 302
// app/u/[handle]/page.tsx → 갤러리, getCardStats(card.id)
// components/perf-badge.tsx → getCardStats(card.id) 기반 배지
```

### 15. 모더레이션 (러너 등록 side-effect)

```ts
// lib/moderation
export function classifyNsfw(input: { beforeKey: string; afterKey: string }): Promise<NsfwStatus>;
registerStepRunner('nsfw', /* card → classifyNsfw() → patch{nsfwStatus}, next:'og' (status:'og' 아님) */);
// actions/takedown.ts
export function takedown(input: { cardId: string; reason: string; hasRights: boolean }): Promise<{ ok: boolean }>;
// app/report/page.tsx → 신고 폼 + 캡처 권한 보유 체크박스
```

### 16. 마무리

에러/부분 실패 UX(부분 공개 상태머신 배지) · Sentry 계측 · 스모크 테스트 · 시딩(인기 OSS PR 데모 카드 30개). 신규 export 없음 — 기존 모듈 보강.

---

## 구현 Task 목록 (번호 고정)

1. 셋업 + env + 테스트 하니스 + Drizzle 데이터 모델 + Clerk 셋업(middleware/Provider) + 랜딩
2. lib/storage
3. SSRF
4. Upload + /api/upload/presign + 클라 PUT(콘텐츠해시)
5. Capture
6. events + /api/events
7. queue(러너 레지스트리) + 오케스트레이터 + lib/auth/claim-token + createCard(결선 C) + /api/jobs/process(러너 import) + /api/cards(429/403)
8. AI 캡션(러너 등록 · 콘텐츠해시 캐시)
9. OG(러너 등록 · renderOg{watermark})
10. 생성 위저드(create-wizard + Turnstile, peekQuota 표시)
11. 카드 페이지 + 슬라이더 + status SSE + share-bar + caption-editor + update-caption + 이벤트(page_view/drag)
12. 인증(claimCard + verifyClaimToken import) + sign-in 페이지 + 어뷰즈(verifyTurnstile + checkQuota/peekQuota + 일일 캡)
13. 결제(Stripe + gate) + pricing + dashboard(claim UI) + Pro 자산 재생성
14. 바이럴(r/[id] + u/[handle] + 배지 + getCardStats(id))
15. 모더레이션(classifyNsfw 러너 등록 + takedown + 권한 체크박스)
16. 마무리(에러·부분 실패 UX + Sentry + 스모크 + 시딩)

---

## 부록 A: 통합 정정(Errata) — 실행 전/중 적용 필수

> 3차 자기검토에서 잡힌 교차-Task 정합성 결함의 확정 해법. 본문 Task와 충돌하면 **이 부록이 우선**한다. 핵심 통합 결선(claim 토큰 단일모듈, 러너 레지스트리, createCard 결선 순서, Clerk, 이벤트, Pro 재생성)은 본문대로 견고하며, 아래는 빌드/노출 결선의 마지막 정정이다.

### A1. `getActor` 시그니처 통일 (Task 7 ↔ Task 12)
정본은 **무인자 + ip 포함 반환**:
```ts
// lib/auth/index.ts
export type Actor =
  | { kind: 'user'; userId: string; ip: string }   // userId = 로컬 users.id(uuid)
  | { kind: 'anon'; ip: string };
export async function getActor(): Promise<Actor>;    // 내부에서 next/headers로 ip, Clerk auth()로 clerkId 해석
```
- `app/api/cards/route.ts`(Task 7)는 `const actor = await getActor()` (인자 제거).
- `createCard`는 `verifyTurnstile(token, actor.ip)`, `checkQuota(actor)`에 `actor.ip`/`actor` 사용.

### A2. `BeforeAfterSlider` prop 통일 (Task 11 ↔ Task 16)
정본 시그니처(Task 11): `<BeforeAfterSlider cardId slug beforeUrl afterUrl initialStatus initialHandlePos />`.
- **Task 16 Step 3의 `app/c/[slug]/page.tsx` 수정(`card={card}` 전달)은 무효.** 카드 페이지는 Task 11 형태를 그대로 두고, Task 16은 슬라이더 prop을 건드리지 않는다(에러/부분실패 UX는 `status/route.ts` + 상태 배지로만).

### A3. `env.APP_URL` 추가 (Task 1)
`lib/env.ts` zod 스키마에 `APP_URL: z.string().url()` 추가, `.env.example`에 `APP_URL=http://localhost:3000`. Task 13 billing의 Checkout/Portal redirect가 사용.

### A4. `upsertAsset` 중복 정의 제거
`upsertAsset`는 **Task 2(lib/storage·db/queries)만** 생산(status 포함 버전). Task 1 Step 9의 `upsertAsset` 정의는 삭제 — Task 1은 스키마/마이그레이션/기본 쿼리까지만.

### A5. `getActor` userId = 로컬 uuid (FK 안전)
clerkId를 그대로 `cards.user_id`로 쓰지 않는다. `getActor`는 첫 사용 시 `users`를 clerk_id로 조회, 없으면 INSERT(`handle=null, plan='free'`)하여 **`users.id`(uuid)** 를 `userId`로 반환. (A9의 referred_by 기록도 이 INSERT 지점에서.)

### A6. `renderOg` 비파괴 (무료 vs Pro)
`AssetKind`에 `'og_clean'` 추가. 무료 OG = kind `'og'`(워터마크), Pro 재생성 = kind `'og_clean'`(워터마크 없음). `renderOg(card, { watermark:false })`는 `og_clean` 키/asset에 기록 → 무료 `'og'` row 비파괴. `og:image`는 `gate(user,'watermark_free')` 결과로 선택.

### A7. flagged/private 카드 노출 차단 (Task 11 카드페이지, Task 14 갤러리)
조회 가드 헬퍼 추가 — `lib/auth/index.ts`:
```ts
export function assertViewable(card: CardRow, viewer: Actor, token?: string): void;
// nsfw_status === 'flagged' → notFound() (공개 차단, 신고 처리중)
// visibility === 'private' → viewer.userId === card.user_id 또는 유효 private_token 일치 시만, 아니면 notFound()
```
- 카드 페이지(Task 11)는 조회 직후 `assertViewable` 호출 + private면 `robots: noindex`.
- 갤러리/explore 쿼리(Task 14): `visibility='public' AND status='ready' AND nsfw_status <> 'flagged'`.

### A8. private 접근 제어 (Task 13 Pro)
private 카드 공유 URL = `/c/{slug}?t={private_token}`. `private_token`은 생성 시 발급(nanoid, cards 컬럼). `assertViewable`이 `t` 검증. private 카드 metadata는 `robots: noindex`.

### A9. K-factor 결선 (Task 14 → Task 5/12)
`/r/[id]`가 심는 `ba_ref` 쿠키(추천인 = 카드 소유자 `user_id`)를 **A5의 user 최초 INSERT 시점**과 **claimCard**에서 소비: `users.referred_by`가 null이고 `ba_ref` 쿠키가 있으면 `referred_by = ba_ref`로 1회 기록. K-factor = `signup` 이벤트 중 `referred_by` 보유 비율.

### A10. `nosniff` (경미)
R2/CDN 서빙 응답에 `X-Content-Type-Options: nosniff`. `storage.putObject`는 Content-Type 강제, 서빙 경로는 nosniff 헤더.

### 적용 우선순위
- **빌드 차단(실행 전 필수):** A1, A2, A3, A4, A5.
- **노출/보안 갭(해당 Task 실행 시 필수):** A7, A8, A9.
- **품질(권장):** A6, A10.
