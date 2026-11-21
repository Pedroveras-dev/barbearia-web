CREATE TABLE "queue_settings" (
	"shop_id" uuid PRIMARY KEY NOT NULL,
	"config" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "queue_status" (
	"shop_id" uuid PRIMARY KEY NOT NULL,
	"wait_minutes" integer,
	"paused" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	CONSTRAINT "queue_status_wait_range" CHECK ("queue_status"."wait_minutes" IS NULL OR "queue_status"."wait_minutes" BETWEEN 0 AND 720),
	CONSTRAINT "queue_status_wait_or_pause" CHECK ("queue_status"."paused" OR "queue_status"."wait_minutes" IS NOT NULL)
);
--> statement-breakpoint
ALTER TABLE "queue_settings" ADD CONSTRAINT "queue_settings_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_status" ADD CONSTRAINT "queue_status_shop_id_shops_id_fk" FOREIGN KEY ("shop_id") REFERENCES "public"."shops"("id") ON DELETE cascade ON UPDATE no action;