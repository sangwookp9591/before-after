# 비포애프터(before-after) v0 — 설계 문서

- 작성일: 2026-06-30
- 상태: 승인됨 (설계 명확화 완료, 구현 계획 전 단계)
- 한 줄 정의: **"머지/배포하면, 너의 UI 개선이 드래그 가능한 before/after 슬라이더 카드가 되어 X·LinkedIn·Dribbble에 박힌다."** — before/after 화면을 받아 인터랙티브 슬라이더 카드 + AI 캡션을 자동 생성해 공유하게 하는 독립 웹 도구. 모든 산출물의 워터마크가 클릭 유입 바이럴 루프를 만든다.

## 0. 확정 결정 요약

| 항목 | 결정 |
|---|---|
| v0 형태 | 독립 웹 도구 (GitHub App PR 봇은 v2) |
| 입력 | 이미지 업로드 **우선** + URL 자동캡처 **보조** (둘 다 지원) |
| 출력 | 인터랙티브 슬라이더 공유 페이지(고유 URL) + 정적 OG 이미지. **MP4는 fast-follow** |
| AI | Claude 비전 → 변경점 캡션 + 트윗 초안 (편집 가능 초안, 자동게시 금지) |
| 인증 | 익명 생성 허용 + Turnstile (로그인 시 익명 카드 claim) |
| 무료 한도 | 익명 3 / 계정 10 (일일 카드 생성), 비용 알람 임계 동반 |
| Pro 프라이빗 | **업로드 전용** (프라이빗 화면을 외부 캡처 벤더로 보내지 않음) |
| 수익 | 무료(워터마크) → Pro $15/mo(워터마크 제거·고해상도·프라이빗) → Team/Agency $49~99(설계 seam만) |
| 제약 | 1인, MVP 8주, Next.js/Vercel 숙련 |

## 1. 아키텍처 개요 & 추천 스택

**선택: "Self-Worker(아키텍처 채점 1위) 골격을 목표 종착지로, v0는 외주 캡처로 부트스트랩"하는 하이브리드.**

채점 결과(3안): Self-Worker 25 / Edge-Hybrid 24 / Vercel-Native 22. 1위 Self-Worker안의 강점은 **SSRF 이중방어**(브라우저는 자체 DNS를 쓰므로 앱 검증만으론 rebinding을 못 막음 → Chromium을 필터링 프록시에 결박 + 망 egress 차단)와 **R2 egress-0 비용 모델**(바이럴이 터져도 대역폭비 0)이다. 이 둘이 이 제품의 두 진짜 공포(내부망 SSRF · 바이럴 대역폭 폭발)를 정확히 죽인다 → **목표 종착지로 채택**.

단, 1위안의 약점은 1인 제작성(3점): 자체 Chromium 워커 + 커스텀 필터링 프록시는 8주에 빠듯. 그래서 v0는 다른 안의 요소를 graft:

- **캡처 = ScreenshotOne(주력) + Urlbox(폴백) 외주** → 서버리스 Chromium 콜드스타트/바이너리 한계/SSRF 네트워크 방어선을 벤더로 전가. (자체 Fly Chromium 워커는 v1+ 마진 확보 후 내재화.)
- **MP4 = 순수 ffmpeg 와이프, lazy 렌더** (Remotion Lambda 대신) → 렌더당 ~$0.001, 다운로드/공유 클릭 시 1회 생성 후 R2 캐시. **단 MP4는 v0가 아니라 fast-follow.**
- **정적 OG = 광고**: 단순 좌우붙이기가 아니라 "슬라이더 한 프레임 + drag 어포던스 + 워터마크 CTA" 합성.
- **R2 + Cloudflare CDN**: 바이럴 조회 egress 0.

**스택 한 줄:** Next.js 15(App Router) on Vercel + Clerk(인증) + Neon/Drizzle(DB) + Cloudflare R2(자산·egress 0) + ScreenshotOne/Urlbox(캡처) + Claude 비전(캡션) + @vercel/og(정적 OG) + QStash/Inngest(잡 큐) + Upstash Redis(레이트리밋) + Stripe(결제) + Sentry. **[fast-follow] Fly.io ffmpeg 워커(MP4, scale-to-zero).**

## 2. 컴포넌트 & 경계

각 모듈은 단일 책임 + 벤더 어댑터 뒤 캡슐화(교체 가능) + 순수 함수 위주(테스트 가능).

- **(a) Web/제어면 (Next.js on Vercel)** — 랜딩, 생성 위저드(이미지 업로드 우선 / URL 보조), 카드 뷰 `/c/[slug]`, 대시보드/갤러리, 결제, OG 메타. I/O: 입력 → Server Action / 잡 상태 SSE·폴링. 원칙: 무거운 작업 인라인 금지, 비밀키 서버 전용.
- **(b) SSRF 가드 (`lib/ssrf/*`, 순수 모듈)** — URL 정규화·스킴/포트/userinfo 검증, DNS 해석 후 IP 대조, 리다이렉트 hop별 재검증. I/O: `validateUrl(raw) → URL | throw SsrfError`. 의존: `ipaddr.js`만. **외부 호출 0 → 단위 테스트 100%(보안 핵심).**
- **(c) Capture 어댑터 (`lib/capture/*`)** — SSRF 통과 URL을 ScreenshotOne에 제출(쿠키배너 차단·viewport 고정) → 실패 시 Urlbox 폴백 → PNG를 R2 저장. I/O: `capture({url,viewport}) → {r2Key,w,h} | CaptureError`. 벤더 추상 `ScreenshotProvider`.
- **(d) Upload 파이프라인 (`lib/upload/*`)** — R2 presigned PUT 클라이언트 직행, 서버에서 매직바이트/MIME 검증 + sharp 재인코딩(EXIF/폴리글랏 제거, SVG 거부) + 동일 캔버스 정규화. I/O: `presign()`, `normalize(key) → {r2Key,w,h}`.
- **(e) AI 캡션 (`lib/ai/*`)** — 정규화 before/after 2장(다운스케일) → Claude 비전 → structured output(캡션+변경점+트윗초안). 입력 해시 캐시. I/O: `caption({beforeKey,afterKey}) → {headline,changes[],tweet} | fallback`.
- **(f) OG 렌더러 (`app/c/[slug]/og`, @vercel/og)** — 생성 시 1회 슬라이더-프레임 OG(1200×630) → R2 → og:image 고정. 읽기전용·immutable.
- **(g) MP4 렌더러 (Fly.io ffmpeg 워커) [fast-follow]** — 잡 수신 → ffmpeg 와이프(crop t-표현식 + 핸들 + 워터마크 + 엔드카드) → H.264/yuv420p/faststart → R2. lazy. scale-to-zero, 동시성 캡.
- **(h) 저장/CDN 어댑터 (`lib/storage/*`)** — R2 presigned 업/다운로드, Cloudflare CDN. egress 비용 경계.
- **(i) 결제/플랜 게이트 (`lib/billing/*`)** — Stripe Checkout/Portal/Webhook → `users.plan` 동기화. webhook 멱등(`stripe_events`), `gate(user,feature) → bool`.
- **(j) 오케스트레이터 (QStash/Inngest)** — `정규화 → AI 캡션 → OG → (fast-follow)MP4` 스텝, 스텝별 재시도/타임아웃/부분 실패. `createCard` enqueue → `cards.status` 갱신.

## 3. 데이터 모델 & 저장

스토리지 분리: 메타 = Neon Postgres / 이미지·OG·MP4 = R2 + CDN. 비밀키는 서버/워커에만.

```
users(id, clerk_id, email, handle[고유, /u/{handle} 갤러리 URL], plan[free|pro],
      stripe_customer_id, stripe_sub_id, plan_status, current_period_end,
      referred_by[nullable user_id, K-factor 추천 체인], created_at)

cards(id, slug[nanoid 16+], user_id[nullable=익명], title,
      source_type[url|upload], before_source, after_source,
      before_key, after_key[정규화 PNG], og_key, mp4_key,
      viewport(jsonb: w/h/dpr/device), handle_pos,
      visibility[public|private], plan_at_creation, has_watermark, private_token,
      ai_status, ai_headline, ai_changes(jsonb), ai_tweet,
      status[queued|capturing|ai|ready|failed], error_code,
      org_id[nullable, Team seam], collection_id[nullable, 갤러리 seam],
      created_at, updated_at)

assets(id, card_id, kind[before|after|og|mp4|before_2x...], r2_key,
       width, height, bytes, content_type, watermarked, status, created_at)

capture_jobs(id, card_id, target[before|after], vendor[screenshotone|urlbox],
             status, attempts, error_code, screenshot_url, finished_at)
render_jobs(id, card_id, kind[mp4|og], status, output_key, error, created_at)

events(id, card_id, kind[og_impression|page_view|drag|cta_click|download|signup],
       ref, src[og|mp4|watermark|page], ua, created_at)   -- 바이럴/K-factor
usage_quota(user_id|anon_ip, period, captures_used, renders_used, ai_used)
stripe_events(id, processed_at)   -- webhook 멱등
```

- **멱등성:** `capture_jobs/render_jobs`에 `(card_id, kind/target)` unique. AI는 `(before_hash, after_hash)` 캐시.
- **익명 vs 계정:** 비로그인 카드 생성 허용(`user_id` null) + Turnstile + IP당 일일 3건 캡. 로그인 시 세션 토큰으로 익명 카드 `claim`. 대시보드/갤러리/Pro는 로그인 필요.
- **프라이빗(Pro):** unguessable slug + `private_token` 서명 URL + noindex + 접근 체크. **프라이빗은 업로드 전용**(외부 캡처 벤더 미전송).

## 4. 핵심 플로우

### (A) 이미지 업로드 (주력 경로)
1. 위저드에서 이미지 2장 선택 → 클라이언트가 R2 presigned PUT 직행(Vercel 대역폭 0).
2. 서버: 매직바이트/MIME 검증 + sharp 재인코딩 + EXIF 제거 + SVG 거부 + 픽셀/바이트 상한.
3. 동일 캔버스 정규화(크기 일치) → AI 캡션 → OG 렌더 → status=ready. **SSRF 무관 경로**이자 캡처 실패의 궁극 폴백.

### (B) URL 자동캡처 (보조 경로)
1. before/after URL + viewport 입력 → Server Action `createCard`.
2. **SSRF 가드**가 두 URL 검증(스킴/포트/userinfo/DNS-IP/리다이렉트). 실패 시 즉시 사유별 400.
3. `cards` row(queued) + 오케스트레이터 enqueue. UI 즉시 `/c/[slug]`로 이동, 낙관적 "생성 중".
4. ScreenshotOne 캡처(병렬) → 실패 시 Urlbox → 그래도 실패면 status=failed + **"이미지 업로드로 전환" CTA**.
5. 이후 정규화/캡션/OG는 (A)의 3과 동일.

### (C) 바이럴 루프 (워터마크 → 유입 → 가입)
1. 무료 카드의 OG/슬라이더에 워터마크 번인. OG = "drag 어포던스 + 캡션 + CTA"를 품은 광고.
2. SNS 피드에서 정적 OG 임프레션 → 클릭.
3. `/c/[slug]`에서 직접 드래그(`drag` 이벤트 = "멈칫" KPI 기록).
4. 하단 sticky CTA "이거 직접 만들기(무료) →" → `/r/{id}?src=...` redirect 라우트가 클릭 INSERT 후 302.
5. 가입 → `referred_by` 체인으로 K-factor 추적 → 가입자가 또 카드 생성 → 루프.
6. 재방문: 개인 갤러리 `/u/{handle}`(성과 배지 `👁1.2k · ↔340`). `/explore` 히트 피드는 [여유 시].

## 5. 캡처 엔진 & SSRF/보안

**핵심 명제:** 앱 레벨 URL/IP 검증은 *필요조건일 뿐*. v0는 캡처 외주로 네트워크 방어선을 벤더에 전가하되, 아래 앱 검증·어뷰즈 방어는 **위탁 불가**(전가하면 내 API 키로 내부망 찌르는 SSRF 프록시 대행이 됨).

**v0 필수 (전가 불가):**
1. 스킴 화이트리스트 http/https만 (file:/data:/blob:/gopher: 거부).
2. userinfo 거부 (`http://169.254.169.254@evil.com` 방지).
3. 포트 화이트리스트 80/443.
4. 호스트 차단 localhost/.internal/.local/metadata.google.internal.
5. **DNS 해석 후 IP 대조**(`ipaddr.js`, 문자열 매칭 금지): 사설(10/8,172.16/12,192.168/16), 루프백(127/8,::1), **링크로컬 169.254/16(=메타데이터)**, CGNAT(100.64/10), ULA(fc00::/7), fe80::/10, 0.0.0.0/8, 멀티캐스트/예약. IPv4-mapped IPv6(::ffff:169.254..) 정규화 후 검사, 진법 우회(2130706433, 0x7f000001, 0177.0.0.1) 파싱 차단.
6. 리다이렉트 hop별 재검증(최대 3 hop, 매 hop IP 재검사) — rebinding 부분 방어.
7. 벤더 옵션 강제: 사설IP 허용 옵션 OFF, timeout 15~30s, 응답 크기 상한, viewport 고정.
8. **어뷰즈 방어(캡처당 과금 = 내 청구서):** 익명/계정 IP·계정당 일일 캡(3/10), Turnstile, Upstash sliding-window 레이트리밋, 큐 + 동시성 캡(폭주 429), 비용 급증 알람.
9. AI 캡션 1회만(조회 시 호출 금지), 입력 해시 캐시.
10. 저장 산출물은 항상 래스터(PNG/JPEG/MP4), 원본 HTML/SVG 호스팅 금지. R2 `Content-Type` 강제 + `nosniff` + 무권한 도메인 서빙.

**v1+ 내재화 시(Self-Worker 골격):** Fly.io 격리 워커 + Playwright `--proxy-server` 필터링 forward proxy(서브리소스·리다이렉트까지 IP 재검사) + iptables egress DROP(rebinding당해도 사내망 패킷 차단) + IMDS hop-limit 0. 최종 안전은 망 레벨 차단.

**법적/모더레이션(출시 전 필수):** 타사 사이트 캡처·공개 호스팅의 저작권/ToS 리스크 → 캡처 권한 보유 체크박스 + DMCA/takedown 폼 + 워터마크에 출처/생성ID + 공개 카드 NSFW 분류 + 신고 큐. Pro 워터마크 없는 자산은 서명 URL·referrer 정책으로 재배포 제한.

## 6. AI 캡션 설계

- **입력:** 정규화 before/after 2장을 다운스케일(긴 변 768~1024px)해 토큰·비용 절감. 픽셀 diff 비채택(정렬 민감, 효용 낮음).
- **프롬프트:** 역할 고정("UI 변경점을 짧고 구체적으로, 과장·환각 금지, 확신 없으면 일반 문구"). **페이지 추출 텍스트는 '데이터'로 구분**(프롬프트 인젝션 방어). structured output:
  ```
  { headline: string(≤60자), changes: string[](각 ≤80자, 2~4개),
    tweet: string(≤240자, 퍼머링크 자리), confidence: "high"|"low" }
  ```
- **활용:** headline → og:title, changes → 페이지·OG 캡션, tweet → X 인텐트 프리필. **항상 사용자 편집 가능 초안(자동게시 금지).**
- **폴백:** API 오류/저신뢰 시 캡션 없이도 카드 완성(슬라이더 동작), "직접 입력" 필드. 일반 문구 fallback.
- **비용/속도:** 카드당 ≈ $0.01~0.03. 해시 캐시로 재생성 0. AI도 일일 캡 포함.

## 7. 에러 처리 & 엣지케이스

- **캡처 실패(인증벽/anti-bot/동적로딩/쿠키배너):** ScreenshotOne 옵션 재시도 → Urlbox 폴백 → `error_code` 분류 후 **"수동 업로드로 전환"** 제시. 인증벽 뒤 비공개 화면은 v0 비목표.
- **잘못된 URL:** SSRF 가드가 사유별 에러를 사용자 친화 메시지로(크레딧 낭비 전 차단).
- **거대 이미지/업로드:** 픽셀·바이트 상한, 재인코딩 실패 거부, before/after 크기 불일치는 동일 캔버스 강제 정규화.
- **캡션 실패:** §6 폴백 — 카드 ready, 캡션만 편집 유도.
- **부분 실패 UX:** 정규화→AI→OG 단계 부분 성공은 **부분 공개**(슬라이더 떴는데 캡션만 "준비 중"). SSE/폴링 + 스텝별 상태 배지. 잡 하드 타임아웃, 재시도 백오프, dead-letter.
- **플랜 전환:** Pro 업그레이드 시 워터마크 제거·고해상도 자산을 별 row로 재생성.

## 8. 테스트 전략 (1인 감당)

우선순위 = "틀리면 사고/돈" 순.
- **SSRF 가드(최우선, 순수함수 ROI 최고):** 테이블 단위 테스트 — 차단 케이스 전수(169.254.169.254, ::ffff:169.254.x, 2130706433, 0x7f000001, 0177.0.0.1, user:pass@, port 22, file:, localhost, .internal, fc00::/7, 100.64.x, 리다이렉트→사설IP, DNS 다중 A 중 사설) + 정상 통과 케이스. **CI 게이트.**
- **캡처 파이프라인:** 벤더 mock — 성공/타임아웃/빈화면 → Urlbox 폴백 → 업로드 유도 분기. 정규화 단위 테스트.
- **업로드:** 매직바이트(위조 확장자 거부), SVG 거부, EXIF 제거, 픽셀 상한.
- **카드/OG:** OG ImageResponse 스냅샷 1~2개, 슬라이더 드래그 E2E 1개(Playwright).
- **결제:** Stripe webhook 멱등(같은 event 2회→1회), plan 동기화, gate 분기(free→워터마크 on). Stripe CLI 로컬 검증.
- **제외(YAGNI):** 풀 E2E 회귀, 비주얼 회귀 전수, 부하 테스트 → Sentry + 스모크로 대체.

## 9. v0 범위 컷 & 8주 마일스톤

**포함(v0):** 이미지 업로드(주력) + URL 캡처(보조, 단일 데스크톱 viewport) + SSRF 가드 풀세트 + 캡처 폴백→업로드 유도 / 인터랙티브 슬라이더 `/c/[slug]`(공개) / 정적 OG(drag 어포던스·워터마크) / Claude 캡션+트윗 초안+X 인텐트 / Clerk 인증(익명 생성 허용+claim) + Stripe 무료/Pro $15(워터마크 제거·고해상도·프라이빗) / 개인 갤러리 + 성과 배지 + redirect 추적 / 일일 캡(3/10)·레이트리밋·Turnstile / takedown 폼·NSFW 분류.

**fast-follow(출시 직후):** 자동재생 MP4(ffmpeg 와이프, Fly 워커, lazy).

**명시적 제외(seam만):** 자체 Chromium 워커·필터링 프록시(v1+), Remotion 고급 MP4, 멀티뷰포트 동시 캡처(Pro UI 표시·viewport 필드만), Team/화이트라벨·누적 포트폴리오(org_id/collection_id seam), GitHub App PR 봇(v2), 인증벽 캡처, 영상 커스터마이징, 다국어, `/explore`·주간 다이제스트(여유 시), 모더레이션 자동화(수동 신고 큐로 시작).

**주차별(8주):**
- **W1:** 셋업(Next.js/Vercel/Clerk/Neon/Drizzle/R2), 데이터 모델, **SSRF 가드 + 테스트**(보안 먼저).
- **W2:** 업로드 경로(presign/sharp 정규화, 주력) + Capture 어댑터(ScreenshotOne+Urlbox 폴백).
- **W3:** 카드 생성 오케스트레이션(큐) + `/c/[slug]` 인터랙티브 슬라이더 + 낙관적 "생성 중" UX.
- **W4:** AI 캡션(structured, 편집 가능, 캐시) + 정적 OG(drag 어포던스·워터마크).
- **W5:** Clerk 익명 생성+claim + Stripe 무료/Pro 게이트(워터마크/고해상도/프라이빗) + 멱등 webhook.
- **W6:** 바이럴 루프(redirect 추적, X 인텐트, 개인 갤러리·배지, embed[여유 시]) + 어뷰즈 방어(캡·Turnstile·알람).
- **W7:** takedown/NSFW + 에러/부분 실패 UX + 테스트·Sentry.
- **W8:** 베타 출시 + 시드(인기 OSS PR로 데모 카드 30개 → Show HN/X 스레드).
- **fast-follow:** MP4 워커.

**일정 슬립 시 절단 순서(fast-follow로 강등):** ① 성과 배지 → ② embed → ③ `/explore` → ④ MP4(이미 fast-follow). 코어(업로드+슬라이더+OG+캡션+공유+결제+어뷰즈 방어)는 사수.
**오케스트레이션 메모:** W3 큐 설계 시 §7의 부분 공개 상태머신(`status[queued|capturing|ai|ready|failed]` + 스텝 배지)을 함께 확정해 W7 재작업을 최소화.

## 10. 결정 사항 (구 열린 질문, 확정)

1. 익명 생성 = **허용 + Turnstile**, 로그인 시 claim.
2. 입력 기본 = **업로드 우선 + URL 보조** (before는 보통 사라진 과거 화면).
3. MP4 = **fast-follow** (슬라이더+OG로 먼저 출시, OG만으로 바이럴 루프 성립).
4. 벤더 프라이버시 = Pro 프라이빗 캡처는 **업로드 전용**(외부 벤더 미전송).
5. 무료 일일 캡 = **익명 3 / 계정 10** + 비용 알람 임계.

### 추천 한 줄 요약
Self-Worker의 SSRF 이중방어·R2 egress-0 비용 골격을 *목표 종착지*로 삼되, v0는 캡처를 ScreenshotOne/Urlbox 외주 + 업로드 우선 + MP4 fast-follow로 일정 리스크를 죽이고, "정적 OG=광고 + drag KPI + 갤러리"로 바이럴 루프를 완성하는 — 8주 안에 실제 운영 가능한 1인 v0.

### 첫 검증 실험 (코드 전)
- 컨시어지: 폼으로 before/after 이미지를 받아 손으로 카드 10개 만들어 주고 "매번 받고 싶나? 얼마 낼래?" → 공유 욕구 검증.
- 캡처 성공률: 인기 OSS 50개 PR 프리뷰 URL로 "몇 %가 자랑할 만큼 예쁘게 렌더되나" 측정(70% 미만이면 업로드 중심으로 더 축소).
