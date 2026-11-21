-- T09 catalog. Hand-edited after drizzle-kit generate (same final schema as the snapshot):
-- 1) slug is added nullable, back-filled for existing rows, then made NOT NULL;
-- 2) the (id, shop_id) unique key is created before the photo foreign key that needs it.
-- Existing haircuts stay "draft" (default), so nothing becomes public by this migration.
ALTER TABLE "haircuts" ADD COLUMN "slug" text;--> statement-breakpoint
UPDATE "haircuts" SET "slug" = 'corte-' || left(replace("id"::text, '-', ''), 12) WHERE "slug" IS NULL;--> statement-breakpoint
ALTER TABLE "haircuts" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "haircuts" ADD COLUMN "description" text;--> statement-breakpoint
ALTER TABLE "haircuts" ADD COLUMN "category_label" text;--> statement-breakpoint
ALTER TABLE "haircuts" ADD COLUMN "category_slug" text;--> statement-breakpoint
ALTER TABLE "haircuts" ADD COLUMN "status" text DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "haircuts" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "haircuts" ADD CONSTRAINT "haircuts_shop_slug_key" UNIQUE("shop_id","slug");--> statement-breakpoint
ALTER TABLE "haircuts" ADD CONSTRAINT "haircuts_id_shop_key" UNIQUE("id","shop_id");--> statement-breakpoint
ALTER TABLE "haircuts" ADD CONSTRAINT "haircuts_status_check" CHECK ("haircuts"."status" IN ('draft', 'published'));--> statement-breakpoint
ALTER TABLE "haircuts" ADD CONSTRAINT "haircuts_category_pair" CHECK (("haircuts"."category_label" IS NULL) = ("haircuts"."category_slug" IS NULL));--> statement-breakpoint
ALTER TABLE "haircuts" ADD CONSTRAINT "haircuts_position_range" CHECK ("haircuts"."position" BETWEEN 0 AND 9999);--> statement-breakpoint
CREATE INDEX "haircuts_public_idx" ON "haircuts" USING btree ("shop_id","status","position");--> statement-breakpoint
CREATE TABLE "haircut_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"haircut_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"asset" text NOT NULL,
	"alt" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "haircut_photos_kind_key" UNIQUE("haircut_id","kind"),
	CONSTRAINT "haircut_photos_kind_check" CHECK ("haircut_photos"."kind" IN ('cover', 'before', 'after')),
	CONSTRAINT "haircut_photos_demo_asset" CHECK ("haircut_photos"."asset" ~ '^demo:[a-z0-9-]{1,64}$')
);
--> statement-breakpoint
ALTER TABLE "haircut_photos" ADD CONSTRAINT "haircut_photos_haircut_id_shop_id_haircuts_id_shop_id_fk" FOREIGN KEY ("haircut_id","shop_id") REFERENCES "public"."haircuts"("id","shop_id") ON DELETE cascade ON UPDATE no action;
