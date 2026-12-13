CREATE TABLE "catalogue_food_information" (
	"productSlug" text PRIMARY KEY NOT NULL,
	"ingredients" text NOT NULL,
	"source" text NOT NULL,
	"allergens" jsonb NOT NULL,
	"revision" integer NOT NULL,
	"approvedBy" text,
	"approvedAt" timestamp with time zone,
	CONSTRAINT "catalogue_food_revision_positive" CHECK ("catalogue_food_information"."revision" > 0),
	CONSTRAINT "catalogue_food_approval_complete" CHECK (("catalogue_food_information"."approvedBy" is null and "catalogue_food_information"."approvedAt" is null)
        or ("catalogue_food_information"."approvedBy" is not null and "catalogue_food_information"."approvedAt" is not null
          and length(btrim("catalogue_food_information"."ingredients")) > 0 and length(btrim("catalogue_food_information"."source")) > 0)),
	CONSTRAINT "catalogue_food_allergen_array" CHECK (jsonb_typeof("catalogue_food_information"."allergens") = 'array')
);
--> statement-breakpoint
ALTER TABLE "catalogue_food_information" ADD CONSTRAINT "catalogue_food_information_productSlug_catalogue_products_slug_fk" FOREIGN KEY ("productSlug") REFERENCES "public"."catalogue_products"("slug") ON DELETE no action ON UPDATE no action;