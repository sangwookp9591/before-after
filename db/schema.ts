import { pgTable, text, integer, boolean, timestamp, jsonb, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import type { CardStatus, NsfwStatus, Plan, Visibility, SourceType, AssetKind } from '@/lib/types';

export const users = pgTable('users', {
  id: uuid('id').defaultRandom().primaryKey(),
  clerkId: text('clerk_id').unique(),
  email: text('email'),
  handle: text('handle').unique(),
  plan: text('plan').$type<Plan>().notNull().default('free'),
  referredBy: uuid('referred_by'),
  stripeCustomerId: text('stripe_customer_id'),
  stripeSubId: text('stripe_sub_id'),
  planStatus: text('plan_status'),
  currentPeriodEnd: timestamp('current_period_end'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const cards = pgTable('cards', {
  id: uuid('id').defaultRandom().primaryKey(),
  slug: text('slug').notNull().unique(),
  userId: uuid('user_id'),
  title: text('title'),
  sourceType: text('source_type').$type<SourceType>().notNull(),
  beforeSource: text('before_source'),
  afterSource: text('after_source'),
  beforeKey: text('before_key'),
  afterKey: text('after_key'),
  ogKey: text('og_key'),
  mp4Key: text('mp4_key'),
  beforeHash: text('before_hash'),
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
  orgId: uuid('org_id'),
  collectionId: uuid('collection_id'),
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
}, (t) => [
  uniqueIndex('assets_card_id_kind_unique').on(t.cardId, t.kind),
]);

export const captureJobs = pgTable('capture_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  target: text('target').notNull(),
  vendor: text('vendor'),
  status: text('status'),
  attempts: integer('attempts').notNull().default(0),
  errorCode: text('error_code'),
  screenshotUrl: text('screenshot_url'),
  finishedAt: timestamp('finished_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('capture_jobs_card_id_target_unique').on(t.cardId, t.target),
]);

export const renderJobs = pgTable('render_jobs', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  kind: text('kind').notNull(),
  status: text('status'),
  outputKey: text('output_key'),
  error: text('error'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
}, (t) => [
  uniqueIndex('render_jobs_card_id_kind_unique').on(t.cardId, t.kind),
]);

export const events = pgTable('events', {
  id: uuid('id').defaultRandom().primaryKey(),
  cardId: uuid('card_id').notNull(),
  kind: text('kind').notNull(),
  ref: text('ref'),
  src: text('src'),
  ua: text('ua'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const usageQuota = pgTable('usage_quota', {
  id: uuid('id').defaultRandom().primaryKey(),
  subject: text('subject').notNull(),
  period: text('period').notNull(),
  capturesUsed: integer('captures_used').notNull().default(0),
  rendersUsed: integer('renders_used').notNull().default(0),
  aiUsed: integer('ai_used').notNull().default(0),
}, (t) => [
  uniqueIndex('usage_quota_subject_period_unique').on(t.subject, t.period),
]);

export const stripeEvents = pgTable('stripe_events', {
  id: text('id').primaryKey(),
  processedAt: timestamp('processed_at').notNull().defaultNow(),
});
