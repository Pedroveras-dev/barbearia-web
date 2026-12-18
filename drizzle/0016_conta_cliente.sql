CREATE TABLE "customer_accounts" (
	"customer_id" uuid PRIMARY KEY NOT NULL,
	"shop_id" uuid NOT NULL,
	"password_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"password_changed_at" timestamp with time zone NOT NULL,
	"reset_code_hash" text,
	"reset_expires_at" timestamp with time zone,
	"reset_attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "customer_accounts_reset_pair" CHECK (("customer_accounts"."reset_code_hash" IS NULL) = ("customer_accounts"."reset_expires_at" IS NULL))
);
--> statement-breakpoint
CREATE TABLE "customer_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"shop_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"revoked_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "customer_accounts" ADD CONSTRAINT "customer_accounts_customer_id_shop_id_customers_id_shop_id_fk" FOREIGN KEY ("customer_id","shop_id") REFERENCES "public"."customers"("id","shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "customer_sessions" ADD CONSTRAINT "customer_sessions_customer_id_shop_id_customers_id_shop_id_fk" FOREIGN KEY ("customer_id","shop_id") REFERENCES "public"."customers"("id","shop_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "customer_sessions_token_key" ON "customer_sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "customer_sessions_customer_idx" ON "customer_sessions" USING btree ("shop_id","customer_id");--> statement-breakpoint
-- Row level security, as in 0011: visible and writable only while the transaction set
-- app.shop_id to the row's shop. A session token of another shop is simply not found.
DO $$
DECLARE t text;
BEGIN
	FOREACH t IN ARRAY ARRAY['customer_accounts', 'customer_sessions'] LOOP
		EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
		EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
		EXECUTE format(
			'CREATE POLICY %I ON %I USING (shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid) WITH CHECK (shop_id = NULLIF(current_setting(''app.shop_id'', true), '''')::uuid)',
			t || '_tenant_isolation', t
		);
	END LOOP;
END $$;
