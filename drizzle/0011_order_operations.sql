CREATE TABLE "commerce_order_events" (
	"id" text PRIMARY KEY NOT NULL,
	"order_id" text NOT NULL,
	"actor_id" text NOT NULL,
	"kind" text NOT NULL,
	"from_status" text,
	"to_status" text,
	"note" text,
	"occurred_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "commerce_order_events_kind" CHECK ("commerce_order_events"."kind" in ('status', 'note')),
	CONSTRAINT "commerce_order_events_shape" CHECK (("commerce_order_events"."kind" = 'status' and "commerce_order_events"."from_status" is not null and "commerce_order_events"."to_status" is not null and "commerce_order_events"."note" is null) or ("commerce_order_events"."kind" = 'note' and "commerce_order_events"."from_status" is null and "commerce_order_events"."to_status" is null and "commerce_order_events"."note" is not null))
);
--> statement-breakpoint
ALTER TABLE "commerce_orders" DROP CONSTRAINT "commerce_orders_status";--> statement-breakpoint
ALTER TABLE "commerce_order_events" ADD CONSTRAINT "commerce_order_events_order_id_commerce_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."commerce_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "commerce_order_events_order_time_idx" ON "commerce_order_events" USING btree ("order_id","occurred_at");--> statement-breakpoint
ALTER TABLE "commerce_orders" ADD CONSTRAINT "commerce_orders_status" CHECK ("commerce_orders"."status" in ('pending', 'accepted', 'ready', 'completed', 'cancelled'));