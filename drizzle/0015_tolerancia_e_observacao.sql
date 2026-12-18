ALTER TABLE "barber_profiles" ADD COLUMN "tolerance_minutes" integer DEFAULT 5 NOT NULL;--> statement-breakpoint
ALTER TABLE "bookings" ADD COLUMN "note" text;--> statement-breakpoint
ALTER TABLE "barber_profiles" ADD CONSTRAINT "barber_profiles_tolerance_range" CHECK ("barber_profiles"."tolerance_minutes" BETWEEN 0 AND 60);--> statement-breakpoint
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_note_length" CHECK ("bookings"."note" IS NULL OR char_length("bookings"."note") BETWEEN 1 AND 300);