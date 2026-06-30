import { describe, it, expect } from 'vitest';
import { parseEnv } from '@/lib/env';

const base = {
  DATABASE_URL: 'postgres://u:p@h:5432/d',
  R2_PUBLIC_BASE_URL: 'https://cdn.example.com',
  CLAIM_TOKEN_SECRET: 'a-very-long-secret-string',
  NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY: 'pk_test',
  CLERK_SECRET_KEY: 'sk_test',
  APP_URL: 'http://localhost:3000',
};

describe('parseEnv', () => {
  it('필수 키가 모두 있으면 통과한다', () => {
    expect(parseEnv(base as any).R2_PUBLIC_BASE_URL).toBe('https://cdn.example.com');
  });
  it('APP_URL 이 파싱된다', () => {
    expect(parseEnv(base as any).APP_URL).toBe('http://localhost:3000');
  });
  it('R2_PUBLIC_BASE_URL 누락 시 throw', () => {
    const { R2_PUBLIC_BASE_URL, ...rest } = base;
    expect(() => parseEnv(rest as any)).toThrow();
  });
  it('CLAIM_TOKEN_SECRET 가 너무 짧으면 throw', () => {
    expect(() => parseEnv({ ...base, CLAIM_TOKEN_SECRET: 'short' } as any)).toThrow();
  });
});
