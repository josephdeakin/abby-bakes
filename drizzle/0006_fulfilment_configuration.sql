CREATE TABLE "fulfilment_audit" (
	"id" serial PRIMARY KEY NOT NULL,
	"actorId" text NOT NULL,
	"methodId" text NOT NULL,
	"before" jsonb,
	"after" jsonb NOT NULL,
	"occurredAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fulfilment_methods" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"fee_pence" integer DEFAULT 0 NOT NULL,
	"minimum_subtotal_pence" integer DEFAULT 0 NOT NULL,
	"eligible_outward_codes" text[] DEFAULT '{}' NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "fulfilment_methods_id" CHECK ("fulfilment_methods"."id" in ('collection', 'local', 'postage')),
	CONSTRAINT "fulfilment_methods_fee_nonnegative" CHECK ("fulfilment_methods"."fee_pence" >= 0),
	CONSTRAINT "fulfilment_methods_minimum_nonnegative" CHECK ("fulfilment_methods"."minimum_subtotal_pence" >= 0),
	CONSTRAINT "fulfilment_methods_revision_positive" CHECK ("fulfilment_methods"."revision" > 0)
);
--> statement-breakpoint
ALTER TABLE "basket_quotes" ADD COLUMN "fulfilment" jsonb;
--> statement-breakpoint
ALTER TABLE "basket_quotes" ADD COLUMN "items_subtotal_pence" integer;
--> statement-breakpoint
UPDATE "basket_quotes"
SET "fulfilment" = '{"methodId":"collection","name":"Local collection","feePence":0}'::jsonb,
    "items_subtotal_pence" = "total_pence";
--> statement-breakpoint
ALTER TABLE "basket_quotes" ALTER COLUMN "fulfilment" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "basket_quotes" ALTER COLUMN "items_subtotal_pence" SET NOT NULL;
--> statement-breakpoint
INSERT INTO "fulfilment_methods" ("id", "name", "enabled", "fee_pence", "minimum_subtotal_pence", "eligible_outward_codes") VALUES
	('collection', 'Local collection', true, 0, 0, '{}'),
	('local', 'Local delivery', false, 350, 0, '{"SW1A"}'),
	('postage', 'UK postage', false, 495, 0, '{}');
