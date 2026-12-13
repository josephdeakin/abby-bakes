CREATE TABLE "basket_quotes" (
	"id" text PRIMARY KEY NOT NULL,
	"status" text NOT NULL,
	"lines" jsonb NOT NULL,
	"total_pence" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"confirmed_at" timestamp with time zone,
	CONSTRAINT "basket_quotes_status" CHECK ("basket_quotes"."status" in ('pending', 'confirmed')),
	CONSTRAINT "basket_quotes_total_nonnegative" CHECK ("basket_quotes"."total_pence" >= 0)
);
--> statement-breakpoint
CREATE INDEX "basket_quotes_expiry_idx" ON "basket_quotes" USING btree ("expires_at");