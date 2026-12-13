CREATE TABLE "fulfilment_allocations" (
	"id" text PRIMARY KEY NOT NULL,
	"reservation_key" text NOT NULL,
	"slot_id" text NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"released_at" timestamp with time zone,
	CONSTRAINT "fulfilment_allocations_reservation_key_unique" UNIQUE("reservation_key"),
	CONSTRAINT "fulfilment_allocations_status" CHECK ("fulfilment_allocations"."status" in ('active', 'released')),
	CONSTRAINT "fulfilment_allocations_release_time" CHECK (("fulfilment_allocations"."status" = 'active' and "fulfilment_allocations"."released_at" is null) or ("fulfilment_allocations"."status" = 'released' and "fulfilment_allocations"."released_at" is not null))
);
--> statement-breakpoint
CREATE TABLE "fulfilment_blackouts" (
	"method_id" text NOT NULL,
	"business_date" date NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fulfilment_blackouts_method_id_business_date_pk" PRIMARY KEY("method_id","business_date"),
	CONSTRAINT "fulfilment_blackout_reason" CHECK (length(btrim("fulfilment_blackouts"."reason")) > 0)
);
--> statement-breakpoint
CREATE TABLE "fulfilment_schedule_settings" (
	"method_id" text PRIMARY KEY NOT NULL,
	"minimum_notice_minutes" integer NOT NULL,
	"booking_cutoff_minutes" integer NOT NULL,
	"maximum_days_ahead" integer NOT NULL,
	"slot_capacity" integer NOT NULL,
	CONSTRAINT "fulfilment_schedule_notice_nonnegative" CHECK ("fulfilment_schedule_settings"."minimum_notice_minutes" >= 0),
	CONSTRAINT "fulfilment_schedule_cutoff_nonnegative" CHECK ("fulfilment_schedule_settings"."booking_cutoff_minutes" >= 0),
	CONSTRAINT "fulfilment_schedule_days_positive" CHECK ("fulfilment_schedule_settings"."maximum_days_ahead" between 1 and 365),
	CONSTRAINT "fulfilment_schedule_capacity_positive" CHECK ("fulfilment_schedule_settings"."slot_capacity" > 0)
);
--> statement-breakpoint
CREATE TABLE "fulfilment_slots" (
	"id" text PRIMARY KEY NOT NULL,
	"method_id" text NOT NULL,
	"business_date" date NOT NULL,
	"local_start" text NOT NULL,
	"local_end" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"capacity" integer NOT NULL,
	"reserved_count" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "fulfilment_slots_capacity_positive" CHECK ("fulfilment_slots"."capacity" > 0),
	CONSTRAINT "fulfilment_slots_reservations_bounded" CHECK ("fulfilment_slots"."reserved_count" between 0 and "fulfilment_slots"."capacity"),
	CONSTRAINT "fulfilment_slots_time_order" CHECK ("fulfilment_slots"."starts_at" < "fulfilment_slots"."ends_at"),
	CONSTRAINT "fulfilment_slots_local_order" CHECK ("fulfilment_slots"."local_start" < "fulfilment_slots"."local_end")
);
--> statement-breakpoint
ALTER TABLE "fulfilment_allocations" ADD CONSTRAINT "fulfilment_allocations_slot_id_fulfilment_slots_id_fk" FOREIGN KEY ("slot_id") REFERENCES "public"."fulfilment_slots"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fulfilment_blackouts" ADD CONSTRAINT "fulfilment_blackouts_method_id_fulfilment_methods_id_fk" FOREIGN KEY ("method_id") REFERENCES "public"."fulfilment_methods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fulfilment_schedule_settings" ADD CONSTRAINT "fulfilment_schedule_settings_method_id_fulfilment_methods_id_fk" FOREIGN KEY ("method_id") REFERENCES "public"."fulfilment_methods"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fulfilment_slots" ADD CONSTRAINT "fulfilment_slots_method_id_fulfilment_methods_id_fk" FOREIGN KEY ("method_id") REFERENCES "public"."fulfilment_methods"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
INSERT INTO "fulfilment_schedule_settings" ("method_id", "minimum_notice_minutes", "booking_cutoff_minutes", "maximum_days_ahead", "slot_capacity")
SELECT "id", 1440, 120, 60, 8 FROM "fulfilment_methods"
ON CONFLICT ("method_id") DO NOTHING;
