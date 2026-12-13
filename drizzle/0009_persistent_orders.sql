CREATE TABLE "commerce_order_idempotency" (
	"key" text PRIMARY KEY NOT NULL,
	"payload_hash" text NOT NULL,
	"order_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_order_idempotency_hash" CHECK (length("commerce_order_idempotency"."payload_hash") = 64)
);
--> statement-breakpoint
CREATE TABLE "commerce_orders" (
	"id" text PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"quote_id" text NOT NULL,
	"allocation_id" text NOT NULL,
	"confirmation_token_hash" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"payment_status" text DEFAULT 'unpaid' NOT NULL,
	"snapshot" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_orders_reference_unique" UNIQUE("reference"),
	CONSTRAINT "commerce_orders_confirmation_token_hash_unique" UNIQUE("confirmation_token_hash"),
	CONSTRAINT "commerce_orders_quote_id_unique" UNIQUE("quote_id"),
	CONSTRAINT "commerce_orders_status" CHECK ("commerce_orders"."status" in ('pending')),
	CONSTRAINT "commerce_orders_payment_status" CHECK ("commerce_orders"."payment_status" in ('unpaid'))
);
--> statement-breakpoint
ALTER TABLE "commerce_order_idempotency" ADD CONSTRAINT "commerce_order_idempotency_order_id_commerce_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."commerce_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_quote_id_basket_quotes_id_fk" FOREIGN KEY ("quote_id") REFERENCES "public"."basket_quotes"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_allocation_id_fulfilment_allocations_id_fk" FOREIGN KEY ("allocation_id") REFERENCES "public"."fulfilment_allocations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "fulfilment_slots" ("id", "method_id", "business_date", "local_start", "local_end", "starts_at", "ends_at", "capacity", "reserved_count")
SELECT
	substring(md5(settings."method_id" || '-' || to_char(day, 'YYYYMMDD')) from 1 for 8) || '-' ||
	substring(md5(settings."method_id" || '-' || to_char(day, 'YYYYMMDD')) from 9 for 4) || '-4' ||
	substring(md5(settings."method_id" || '-' || to_char(day, 'YYYYMMDD')) from 14 for 3) || '-8' ||
	substring(md5(settings."method_id" || '-' || to_char(day, 'YYYYMMDD')) from 18 for 3) || '-' ||
	substring(md5(settings."method_id" || '-' || to_char(day, 'YYYYMMDD')) from 21 for 12),
	settings."method_id",
	day::date,
	'10:00',
	'12:00',
	(day::date + time '10:00') AT TIME ZONE 'Europe/London',
	(day::date + time '12:00') AT TIME ZONE 'Europe/London',
	settings."slot_capacity",
	0
FROM generate_series(
	(now() AT TIME ZONE 'Europe/London')::date + 1,
	(now() AT TIME ZONE 'Europe/London')::date + 30,
	interval '1 day'
) AS dates(day)
CROSS JOIN "fulfilment_schedule_settings" AS settings
ON CONFLICT ("id") DO NOTHING;
