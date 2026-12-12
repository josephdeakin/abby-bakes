CREATE TYPE "public"."catalogue_variant_availability" AS ENUM('available', 'sold-out');--> statement-breakpoint
CREATE TABLE "catalogue_categories" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "catalogue_products" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category_id" text NOT NULL,
	"description" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"images" jsonb NOT NULL,
	"featured_image_index" integer,
	CONSTRAINT "catalogue_products_images_nonempty" CHECK (case when jsonb_typeof("catalogue_products"."images") = 'array' then jsonb_array_length("catalogue_products"."images") > 0 else false end),
	CONSTRAINT "catalogue_products_featured_image_index" CHECK ("catalogue_products"."featured_image_index" >= 0 and "catalogue_products"."featured_image_index" < jsonb_array_length("catalogue_products"."images"))
);
--> statement-breakpoint
CREATE TABLE "catalogue_variants" (
	"product_slug" text NOT NULL,
	"id" text NOT NULL,
	"name" text NOT NULL,
	"price_pence" integer NOT NULL,
	"availability" "catalogue_variant_availability" NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "catalogue_variants_product_slug_id_pk" PRIMARY KEY("product_slug","id"),
	CONSTRAINT "catalogue_variants_price_nonnegative" CHECK ("catalogue_variants"."price_pence" >= 0)
);
--> statement-breakpoint
ALTER TABLE "catalogue_products" ADD CONSTRAINT "catalogue_products_category_id_catalogue_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."catalogue_categories"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "catalogue_variants" ADD CONSTRAINT "catalogue_variants_product_slug_catalogue_products_slug_fk" FOREIGN KEY ("product_slug") REFERENCES "public"."catalogue_products"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "catalogue_products_category_idx" ON "catalogue_products" USING btree ("category_id");