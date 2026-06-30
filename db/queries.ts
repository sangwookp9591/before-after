import { eq } from 'drizzle-orm';
import { db } from './index';
import { cards, users } from './schema';
import type { CardStatus } from '@/lib/types';

export async function getCardBySlug(slug: string) {
  return db.query.cards.findFirst({ where: eq(cards.slug, slug) });
}

export async function getCardById(id: string) {
  return db.query.cards.findFirst({ where: eq(cards.id, id) });
}

export async function updateCardStatus(id: string, status: CardStatus, patch?: Record<string, unknown>) {
  await db.update(cards).set({ status, updatedAt: new Date(), ...patch }).where(eq(cards.id, id));
}

export async function getUserByClerkId(clerkId: string) {
  return db.query.users.findFirst({ where: eq(users.clerkId, clerkId) });
}
