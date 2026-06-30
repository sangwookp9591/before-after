# 재개 가이드 (RESUME) — before-after v0

다음 세션에서 **바로 이어서 구현**하기 위한 자급식 핸드오프. 이 파일 하나로 재개 가능.

## 지금 상태 (2026-06-30 체크포인트)

- 브랜치: **`feat/v0-core`** (origin 푸시됨). main은 보호.
- 진행: **Task 1/16 완료** — 스캐폴딩 + Drizzle 8-테이블 스키마 + env + Clerk + 랜딩.
  - 검증: `tsc --noEmit` 0 errors, `vitest` 5/5.
  - 커밋: `5b0884d`(Task 1) → `17fc25c`(README+정리).
- 남은 범위(이번 목표): **Task 2–9** (lib/storage · SSRF · 업로드 · 캡처 · 이벤트 · 큐/오케스트레이터 · AI 캡션 · OG). 이후 Task 10–16.
- 실행 방식: **superpowers:subagent-driven-development** (Task별 구현자 → 리뷰어 → 수정 루프 → 원장 기록).

## 원본 문서

- 설계: `docs/superpowers/specs/2026-06-30-before-after-design.md`
- 구현 계획(16 Task, TDD): `docs/superpowers/plans/2026-06-30-before-after-v0.md`
- **부록 A (통합 정정)**: 위 계획 파일 맨 끝 `## 부록 A`. 본문과 충돌 시 **부록 A 우선**. (claim 토큰 단일모듈, 러너 레지스트리, createCard 결선, getActor 등 — 해당 Task 실행 시 반드시 적용)

## 재개 절차

```bash
# 0) 리포/브랜치
cd /Users/iron/Project/before-after
git checkout feat/v0-core && git pull
pnpm install            # 또는: npm install --legacy-peer-deps   (clerk@7 ↔ react@19)
pnpm test               # 5/5 green 확인

# 1) 경로
SDD=/Users/iron/.claude/plugins/cache/claude-plugins-official/superpowers/6.0.3/skills/subagent-driven-development
PLAN="docs/superpowers/plans/2026-06-30-before-after-v0.md"
mkdir -p .superpowers/sdd

# 2) 공유 컨텍스트 재생성 (전역제약 + 인터페이스 계약 + 부록 A)
python3 - "$PLAN" .superpowers/sdd/context.md <<'PY'
import sys, re
s = open(sys.argv[1], encoding="utf-8").read()
t1 = re.search(r"\n### Task 1\b", s); app = re.search(r"\n## 부록 A", s)
open(sys.argv[2], "w", encoding="utf-8").write(
    s[:t1.start()].rstrip() + "\n\n" + (s[app.start():].strip() if app else "") + "\n")
print("context.md 재생성 완료")
PY

# 3) Task N 브리프 추출 (명시적 출력경로 필수 — sdd-workspace는 git cwd 의존)
"$SDD/scripts/task-brief" "$PLAN" 2 .superpowers/sdd/task-2-brief.md
```

## SDD 루프 (Task N마다)

1. `task-brief`로 Task N 브리프 추출(위).
2. **구현자 디스패치** (Agent, `subagent_type: general-purpose`, `model: sonnet`): brief + context.md 경로 전달, 작업 디렉터리 = 리포, 커밋 메시지 끝줄 `Claude-Session: ...`, report는 `.superpowers/sdd/task-N-report.md`. 외부 키 없으니 **코드 + 키 불필요 단위테스트**까지(라이브 검증은 키 추가 후).
   - ⚠️ 지난 Task 1에서 구현자가 커밋/report를 누락하는 레이스가 있었음 → 완료 후 **컨트롤러가 `git log`/`tsc`/`vitest`로 직접 검증**할 것.
3. **리뷰**: `"$SDD/scripts/review-package" BASE HEAD` (BASE=구현 전 HEAD) → 출력 경로를 task-reviewer(`$SDD/task-reviewer-prompt.md`)에 전달. Critical/Important는 fix 서브에이전트로.
4. 통과 시 원장에 한 줄: `Task N: complete (commits <base7>..<head7>, review clean)`.
5. 다음 Task로. Task 2–9 끝나면 체크포인트(커밋·푸시) 후 보고.

## 원장 (durable)

`.superpowers/sdd/progress.md` (gitignore 스크래치). 컴팩션/재시작 후엔 이 원장 + `git log`를 신뢰. 없으면 `git log`로 복구.

## 외부 서비스 키 (라이브 검증/배포 시 필요)

`.env.example` 참고: `DATABASE_URL`(Neon) · `R2_*`/`R2_PUBLIC_BASE_URL`(Cloudflare R2) · `ANTHROPIC_API_KEY` · `SCREENSHOTONE_KEY`/`URLBOX_KEY` · Clerk · Stripe · QStash · Upstash · Turnstile · `APP_URL`. v0 단위테스트는 키 없이 통과하도록 작성.

## 다음 액션 한 줄

> Task 2 (`lib/storage` — R2 I/O + `upsertAsset`) 부터 SDD 루프 재개.
