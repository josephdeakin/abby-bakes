CREATE TABLE "production_capacity_allocations" (
	"order_id" text PRIMARY KEY NOT NULL,
	"business_date" date NOT NULL,
	"units" integer NOT NULL,
	"status" text DEFAULT 'reserved' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "production_capacity_allocation_units" CHECK ("production_capacity_allocations"."units" > 0),
	CONSTRAINT "production_capacity_allocation_status" CHECK ("production_capacity_allocations"."status" in ('reserved', 'confirmed', 'released'))
);
--> statement-breakpoint
CREATE TABLE "production_capacity_audit" (
	"id" text PRIMARY KEY NOT NULL,
	"actor_id" text NOT NULL,
	"business_date" date NOT NULL,
	"previous_limit" integer,
	"next_limit" integer NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "production_capacity_audit_next_limit" CHECK ("production_capacity_audit"."next_limit" between 1 and 10000),
	CONSTRAINT "production_capacity_audit_previous_limit" CHECK ("production_capacity_audit"."previous_limit" is null or "production_capacity_audit"."previous_limit" between 1 and 10000)
);
--> statement-breakpoint
CREATE TABLE "production_daily_capacity" (
	"business_date" date PRIMARY KEY NOT NULL,
	"daily_limit" integer DEFAULT 24 NOT NULL,
	"reserved_units" integer DEFAULT 0 NOT NULL,
	"confirmed_units" integer DEFAULT 0 NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "production_daily_capacity_limit" CHECK ("production_daily_capacity"."daily_limit" between 1 and 10000),
	CONSTRAINT "production_daily_capacity_reserved" CHECK ("production_daily_capacity"."reserved_units" >= 0),
	CONSTRAINT "production_daily_capacity_confirmed" CHECK ("production_daily_capacity"."confirmed_units" >= 0),
	CONSTRAINT "production_daily_capacity_bounded" CHECK ("production_daily_capacity"."reserved_units" + "production_daily_capacity"."confirmed_units" <= "production_daily_capacity"."daily_limit")
);
--> statement-breakpoint
WITH order_totals AS (
	SELECT
		orders.id AS order_id,
		(orders.snapshot->'fulfilment'->>'businessDate')::date AS business_date,
		SUM((line->>'quantity')::integer)::integer AS units,
		orders.status
	FROM commerce_orders AS orders
	CROSS JOIN LATERAL jsonb_array_elements(orders.snapshot->'lines') AS line
	WHERE orders.status IN ('pending', 'accepted', 'ready', 'completed')
	GROUP BY orders.id, business_date, orders.status
), day_totals AS (
	SELECT
		business_date,
		SUM(units)::integer AS total_units,
		COALESCE(SUM(units) FILTER (WHERE status = 'pending'), 0)::integer AS reserved_units,
		COALESCE(SUM(units) FILTER (WHERE status <> 'pending'), 0)::integer AS confirmed_units
	FROM order_totals
	GROUP BY business_date
)
INSERT INTO production_daily_capacity (business_date, daily_limit, reserved_units, confirmed_units)
SELECT business_date, GREATEST(24, total_units), reserved_units, confirmed_units
FROM day_totals;
--> statement-breakpoint
WITH order_totals AS (
	SELECT
		orders.id AS order_id,
		(orders.snapshot->'fulfilment'->>'businessDate')::date AS business_date,
		SUM((line->>'quantity')::integer)::integer AS units,
		orders.status
	FROM commerce_orders AS orders
	CROSS JOIN LATERAL jsonb_array_elements(orders.snapshot->'lines') AS line
	WHERE orders.status IN ('pending', 'accepted', 'ready', 'completed')
	GROUP BY orders.id, business_date, orders.status
)
INSERT INTO production_capacity_allocations (order_id, business_date, units, status)
SELECT order_id, business_date, units,
	CASE WHEN status = 'pending' THEN 'reserved' ELSE 'confirmed' END
FROM order_totals;
