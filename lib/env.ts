import { z } from 'zod';

export const envSchema = z.object({
  // 필수 (Task 1에서 즉시 사용)
  DATABASE_URL: z.string().url(),
  R2_PUBLIC_BASE_URL: z.string().url(),
  CLAIM_TOKEN_SECRET: z.string().min(16),
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: z.string().min(1),
  CLERK_SECRET_KEY: z.string().min(1),
  APP_URL: z.string().url(),                             // A3: Task 13 Stripe redirect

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
