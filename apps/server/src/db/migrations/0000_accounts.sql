CREATE TABLE "accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"token_hash" text NOT NULL,
	"recovery_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"banned_at" timestamp with time zone,
	CONSTRAINT "accounts_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "accounts_recovery_hash_unique" UNIQUE("recovery_hash")
);
--> statement-breakpoint
CREATE TABLE "campers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"character_id" uuid NOT NULL,
	"zone_id" text NOT NULL,
	"status" text DEFAULT 'settled' NOT NULL,
	"paint" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"exterior" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"access" text DEFAULT 'solo' NOT NULL,
	"lease_owner" text,
	"lease_epoch" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "campers_character_id_unique" UNIQUE("character_id"),
	CONSTRAINT "campers_status" CHECK ("campers"."status" in ('settled', 'traveling')),
	CONSTRAINT "campers_access" CHECK ("campers"."access" in ('solo', 'party', 'anyone'))
);
--> statement-breakpoint
CREATE TABLE "characters" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"name" text NOT NULL,
	"look" jsonb NOT NULL,
	"zone_id" text NOT NULL,
	"x" real NOT NULL,
	"z" real NOT NULL,
	"status" text DEFAULT 'settled' NOT NULL,
	"lease_owner" text,
	"lease_epoch" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "characters_account_id_unique" UNIQUE("account_id"),
	CONSTRAINT "characters_status" CHECK ("characters"."status" in ('settled', 'traveling'))
);
--> statement-breakpoint
ALTER TABLE "campers" ADD CONSTRAINT "campers_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "characters" ADD CONSTRAINT "characters_account_id_accounts_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."accounts"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "characters_name_unique" ON "characters" USING btree (lower("name"));