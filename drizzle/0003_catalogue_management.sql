CREATE TABLE "catalogue_audit" (
	"id" serial PRIMARY KEY NOT NULL,
	"actorId" text NOT NULL,
	"operation" text NOT NULL,
	"entityId" text NOT NULL,
	"before" jsonb,
	"after" jsonb NOT NULL,
	"occurredAt" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "catalogue_products" DROP CONSTRAINT "catalogue_products_images_nonempty";--> statement-breakpoint
ALTER TABLE "catalogue_categories" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalogue_products" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalogue_variants" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "catalogue_products" ADD CONSTRAINT "catalogue_products_gallery" CHECK (case when jsonb_typeof("catalogue_products"."images") = 'array' then not "catalogue_products"."published" or jsonb_array_length("catalogue_products"."images") > 0 else false end);--> statement-breakpoint
ALTER TABLE "catalogue_products" ADD CONSTRAINT "catalogue_products_archive" CHECK (not ("catalogue_products"."published" and "catalogue_products"."archived"));