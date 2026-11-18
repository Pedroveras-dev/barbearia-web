-- Hand-written: a shop never loses its last active owner, whatever the path
-- (panel, platform script or manual SQL). The shop row lock serializes concurrent
-- changes; the count then runs with a fresh snapshot (READ COMMITTED), so two
-- transactions deactivating two owners at the same time cannot both succeed.
CREATE FUNCTION "users_keep_active_owner"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.role = 'owner' AND OLD.active AND (TG_OP = 'DELETE' OR NEW.role <> 'owner' OR NOT NEW.active) THEN
    PERFORM 1 FROM shops WHERE id = OLD.shop_id FOR UPDATE;
    IF NOT EXISTS (
      SELECT 1 FROM users WHERE shop_id = OLD.shop_id AND role = 'owner' AND active AND id <> OLD.id
    ) THEN
      RAISE EXCEPTION 'last_active_owner';
    END IF;
  END IF;
  IF TG_OP = 'DELETE' THEN
    RETURN OLD;
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_keep_active_owner" BEFORE UPDATE OF "role", "active" OR DELETE ON "users" FOR EACH ROW EXECUTE FUNCTION "users_keep_active_owner"();
