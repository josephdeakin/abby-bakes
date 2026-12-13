CREATE TABLE "business_settings" (
	"id" text PRIMARY KEY DEFAULT 'storefront' NOT NULL,
	"contact_email" text,
	"contact_phone" text,
	"contact_address" text,
	"storefront_available" boolean DEFAULT true NOT NULL,
	"updated_by" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "business_settings_singleton" CHECK ("business_settings"."id" = 'storefront')
);
