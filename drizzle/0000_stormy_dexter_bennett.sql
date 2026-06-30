CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"r2_key" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"content_type" text NOT NULL,
	"watermarked" boolean DEFAULT false NOT NULL,
	"status" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "capture_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"target" text NOT NULL,
	"vendor" text,
	"status" text,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error_code" text,
	"screenshot_url" text,
	"finished_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "cards" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"user_id" uuid,
	"title" text,
	"source_type" text NOT NULL,
	"before_source" text,
	"after_source" text,
	"before_key" text,
	"after_key" text,
	"og_key" text,
	"mp4_key" text,
	"before_hash" text,
	"after_hash" text,
	"viewport" jsonb,
	"handle_pos" integer,
	"visibility" text DEFAULT 'public' NOT NULL,
	"plan_at_creation" text DEFAULT 'free' NOT NULL,
	"has_watermark" boolean DEFAULT true NOT NULL,
	"private_token" text,
	"ai_status" text,
	"ai_headline" text,
	"ai_changes" jsonb,
	"ai_tweet" text,
	"nsfw_status" text DEFAULT 'pending' NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"error_code" text,
	"org_id" uuid,
	"collection_id" uuid,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "cards_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"ref" text,
	"src" text,
	"ua" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "render_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"card_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"status" text,
	"output_key" text,
	"error" text,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stripe_events" (
	"id" text PRIMARY KEY NOT NULL,
	"processed_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_quota" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"subject" text NOT NULL,
	"period" text NOT NULL,
	"captures_used" integer DEFAULT 0 NOT NULL,
	"renders_used" integer DEFAULT 0 NOT NULL,
	"ai_used" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"clerk_id" text,
	"email" text,
	"handle" text,
	"plan" text DEFAULT 'free' NOT NULL,
	"referred_by" uuid,
	"stripe_customer_id" text,
	"stripe_sub_id" text,
	"plan_status" text,
	"current_period_end" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "users_clerk_id_unique" UNIQUE("clerk_id"),
	CONSTRAINT "users_handle_unique" UNIQUE("handle")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "assets_card_id_kind_unique" ON "assets" USING btree ("card_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "capture_jobs_card_id_target_unique" ON "capture_jobs" USING btree ("card_id","target");--> statement-breakpoint
CREATE UNIQUE INDEX "render_jobs_card_id_kind_unique" ON "render_jobs" USING btree ("card_id","kind");--> statement-breakpoint
CREATE UNIQUE INDEX "usage_quota_subject_period_unique" ON "usage_quota" USING btree ("subject","period");