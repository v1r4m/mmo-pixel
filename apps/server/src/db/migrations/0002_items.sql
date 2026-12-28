CREATE TABLE "item_ledger" (
	"op_id" uuid NOT NULL,
	"line" integer NOT NULL,
	"character_id" uuid NOT NULL,
	"owner_kind" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"delta" integer NOT NULL,
	"reason" text NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "item_ledger_op_id_line_pk" PRIMARY KEY("op_id","line"),
	CONSTRAINT "item_ledger_delta" CHECK ("item_ledger"."delta" <> 0)
);
--> statement-breakpoint
CREATE TABLE "item_stacks" (
	"owner_kind" text NOT NULL,
	"owner_id" uuid NOT NULL,
	"item_id" text NOT NULL,
	"qty" integer NOT NULL,
	CONSTRAINT "item_stacks_owner_kind_owner_id_item_id_pk" PRIMARY KEY("owner_kind","owner_id","item_id"),
	CONSTRAINT "item_stacks_owner_kind" CHECK ("item_stacks"."owner_kind" in ('bag', 'storage')),
	CONSTRAINT "item_stacks_qty" CHECK ("item_stacks"."qty" > 0)
);
--> statement-breakpoint
ALTER TABLE "item_ledger" ADD CONSTRAINT "item_ledger_character_id_characters_id_fk" FOREIGN KEY ("character_id") REFERENCES "public"."characters"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "item_ledger_owner" ON "item_ledger" USING btree ("owner_kind","owner_id","item_id");--> statement-breakpoint
CREATE INDEX "item_ledger_character" ON "item_ledger" USING btree ("character_id","at");