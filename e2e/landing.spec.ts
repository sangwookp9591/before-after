import { test, expect } from '@playwright/test';

test('랜딩에 "무료로 만들기" CTA가 있고 /create 로 링크된다', async ({ page }) => {
  await page.goto('/');
  const cta = page.getByRole('link', { name: '무료로 만들기' });
  await expect(cta).toBeVisible();
  await expect(cta).toHaveAttribute('href', '/create');
});
