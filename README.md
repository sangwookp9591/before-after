# before-after (비포애프터)

> 머지/배포하면, 너의 UI 개선이 드래그 가능한 **before/after 슬라이더 카드**가 되어 X·LinkedIn·Dribbble에 박힌다.

before/after 화면(이미지 업로드 우선 · URL 자동캡처 보조)을 받아 인터랙티브 슬라이더 카드 + AI 캡션 + 정적 OG 이미지를 자동 생성해 공유하게 하는 1인 창업용 웹 도구. 모든 무료 산출물의 워터마크가 클릭 유입 바이럴 루프(워터마크 → OG 임프레션 → 클릭 → 가입)를 만든다.

## 상태

v0 구현 중 (서브에이전트 주도, 16 Task). **현재: Task 1/16 완료** — 셋업 + 데이터 모델 + Clerk + 랜딩.

| 단계 | 산출물 |
|---|---|
| ✅ Task 1 | Next.js 15 스캐폴딩, Drizzle 8-테이블 스키마, env 검증, Clerk 미들웨어/Provider, 랜딩, 테스트 하니스 |
| ⬜ Task 2–9 | lib/storage(R2) · SSRF 가드 · 업로드 · 캡처 · 이벤트 · 큐/오케스트레이터 · AI 캡션 · OG |
| ⬜ Task 10–16 | 위저드 · 카드 페이지 · 인증/어뷰즈 · 결제 · 바이럴 루프 · 모더레이션 · 마무리 |

## 기술 스택

Next.js 15 (App Router) · Clerk · Neon + Drizzle · Cloudflare R2 + CDN · ScreenshotOne/Urlbox(캡처) · Claude `claude-sonnet-4-6`(비전 캡션) · @vercel/og · QStash(큐) · Upstash(레이트리밋) · Stripe · Turnstile · Sentry. [fast-follow] Fly.io ffmpeg 워커(MP4).

## 시작하기

```bash
pnpm install            # 또는 npm install --legacy-peer-deps (clerk@7 ↔ react@19)
cp .env.example .env.local   # 값 채우기
pnpm dev                # http://localhost:3000
pnpm test               # vitest 단위 테스트
pnpm db:generate        # Drizzle 마이그레이션 SQL 생성
```

필요한 환경변수는 [`.env.example`](.env.example) 참고 (DATABASE_URL, R2_*, R2_PUBLIC_BASE_URL, ANTHROPIC_API_KEY, Clerk, Stripe, QStash, Upstash, Turnstile, APP_URL).

## 문서

- 설계: [`docs/superpowers/specs/2026-06-30-before-after-design.md`](docs/superpowers/specs/2026-06-30-before-after-design.md)
- 구현 계획 (16 Task, TDD): [`docs/superpowers/plans/2026-06-30-before-after-v0.md`](docs/superpowers/plans/2026-06-30-before-after-v0.md)
