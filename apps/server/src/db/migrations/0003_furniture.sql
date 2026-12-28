CREATE TABLE "furniture" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "furniture_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"camper_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"at_column" integer NOT NULL,
	"at_row" integer NOT NULL,
	"turn" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "furniture_turn" CHECK ("furniture"."turn" between 0 and 3)
);
--> statement-breakpoint
ALTER TABLE "furniture" ADD CONSTRAINT "furniture_camper_id_campers_id_fk" FOREIGN KEY ("camper_id") REFERENCES "public"."campers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "furniture_camper" ON "furniture" USING btree ("camper_id");