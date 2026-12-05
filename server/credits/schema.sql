CREATE TABLE IF NOT EXISTS studio_schema (version integer PRIMARY KEY);
CREATE TABLE IF NOT EXISTS studio_users (
  id uuid PRIMARY KEY, issuer text NOT NULL, subject text NOT NULL, name text NOT NULL,
  disabled boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(issuer,subject)
);
CREATE TABLE IF NOT EXISTS studio_sessions (
  token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES studio_users(id), expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_projects (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES studio_users(id), name text NOT NULL,
  archive bytea NOT NULL CHECK(octet_length(archive)<=134217728), hash text NOT NULL,
  version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS studio_projects_owner ON studio_projects(user_id,updated_at DESC);
CREATE INDEX IF NOT EXISTS studio_session_expiry ON studio_sessions(expires_at);
CREATE TABLE IF NOT EXISTS studio_logins (
  state_hash text PRIMARY KEY, browser_hash text NOT NULL, verifier text NOT NULL, nonce text NOT NULL, expires_at timestamptz NOT NULL
);
CREATE TABLE IF NOT EXISTS studio_wallets (
  user_id uuid PRIMARY KEY REFERENCES studio_users(id), balance bigint NOT NULL DEFAULT 0,
  reserved bigint NOT NULL DEFAULT 0 CHECK(reserved>=0), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_prices (
  key text PRIMARY KEY, cost integer NOT NULL DEFAULT 0 CHECK(cost BETWEEN 0 AND 1000000000), version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS studio_packages (
  id uuid PRIMARY KEY, name text NOT NULL, credits integer NOT NULL CHECK(credits BETWEEN 1 AND 1000000000),
  amount integer NOT NULL CHECK(amount BETWEEN 50 AND 100000000), currency text NOT NULL CHECK(currency ~ '^[a-z]{3}$'),
  active boolean NOT NULL DEFAULT false, version integer NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS studio_quotes (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES studio_users(id), feature text NOT NULL REFERENCES studio_prices(key),
  input_hash text NOT NULL CHECK(input_hash ~ '^[a-f0-9]{64}$'), cost integer NOT NULL CHECK(cost>=0),
  expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_operations (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES studio_users(id), request_key text NOT NULL,
  quote_id uuid NOT NULL UNIQUE REFERENCES studio_quotes(id), feature text NOT NULL, input_hash text NOT NULL,
  cost integer NOT NULL CHECK(cost>=0), state text NOT NULL CHECK(state IN ('reserved','captured','released')),
  worker uuid NOT NULL, lease_until timestamptz NOT NULL, resource_id text,
  response bytea, response_type text, response_status integer, response_disposition text,
  created_at timestamptz NOT NULL DEFAULT now(), finished_at timestamptz, UNIQUE(user_id,request_key)
);
CREATE INDEX IF NOT EXISTS studio_operation_lease ON studio_operations(lease_until) WHERE state='reserved';
CREATE INDEX IF NOT EXISTS studio_operation_resource ON studio_operations(resource_id);
CREATE UNIQUE INDEX IF NOT EXISTS studio_operation_resource_unique ON studio_operations(resource_id) WHERE resource_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS studio_orders (
  id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES studio_users(id), request_key text NOT NULL,
  package_id uuid NOT NULL REFERENCES studio_packages(id), package_name text NOT NULL, credits integer NOT NULL CHECK(credits>0),
  amount integer NOT NULL CHECK(amount>0), currency text NOT NULL,
  checkout_id text UNIQUE, payment_intent text UNIQUE, checkout_url text,
  paid boolean NOT NULL DEFAULT false, refunded_amount integer NOT NULL DEFAULT 0 CHECK(refunded_amount>=0 AND refunded_amount<=amount),
  revoked_credits integer NOT NULL DEFAULT 0 CHECK(revoked_credits>=0 AND revoked_credits<=credits),
  closed boolean NOT NULL DEFAULT false, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(user_id,request_key)
);
ALTER TABLE studio_orders ADD COLUMN IF NOT EXISTS reconciled_at timestamptz;
CREATE TABLE IF NOT EXISTS studio_ledger (
  id bigserial PRIMARY KEY, user_id uuid NOT NULL REFERENCES studio_users(id),
  kind text NOT NULL CHECK(kind IN ('purchase','reserve','capture','release','refund')),
  delta bigint NOT NULL, reserved_delta bigint NOT NULL, balance bigint NOT NULL, reserved bigint NOT NULL,
  reference text NOT NULL, description text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(kind,reference)
);
CREATE INDEX IF NOT EXISTS studio_ledger_user ON studio_ledger(user_id,id DESC);
CREATE TABLE IF NOT EXISTS studio_audit (
  id bigserial PRIMARY KEY, actor text NOT NULL, action text NOT NULL, target text NOT NULL, details jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS studio_events (
  id text PRIMARY KEY, type text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(), processed_at timestamptz
);
CREATE TABLE IF NOT EXISTS studio_refund_requests (
  id uuid PRIMARY KEY, actor uuid NOT NULL REFERENCES studio_users(id), request_key text NOT NULL,
  order_id uuid NOT NULL REFERENCES studio_orders(id), amount integer NOT NULL CHECK(amount>0), reason text NOT NULL,
  stripe_id text UNIQUE, state text NOT NULL DEFAULT 'requested', created_at timestamptz NOT NULL DEFAULT now(), UNIQUE(actor,request_key)
);
CREATE OR REPLACE FUNCTION studio_immutable_row() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Studio financial history is append-only'; END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='studio_ledger_immutable' AND tgrelid='studio_ledger'::regclass) THEN
    CREATE TRIGGER studio_ledger_immutable BEFORE UPDATE OR DELETE ON studio_ledger FOR EACH ROW EXECUTE FUNCTION studio_immutable_row();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='studio_audit_immutable' AND tgrelid='studio_audit'::regclass) THEN
    CREATE TRIGGER studio_audit_immutable BEFORE UPDATE OR DELETE ON studio_audit FOR EACH ROW EXECUTE FUNCTION studio_immutable_row();
  END IF;
END $$;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='studio_ledger_no_truncate' AND tgrelid='studio_ledger'::regclass) THEN
    CREATE TRIGGER studio_ledger_no_truncate BEFORE TRUNCATE ON studio_ledger FOR EACH STATEMENT EXECUTE FUNCTION studio_immutable_row();
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_trigger WHERE tgname='studio_audit_no_truncate' AND tgrelid='studio_audit'::regclass) THEN
    CREATE TRIGGER studio_audit_no_truncate BEFORE TRUNCATE ON studio_audit FOR EACH STATEMENT EXECUTE FUNCTION studio_immutable_row();
  END IF;
END $$;
INSERT INTO studio_schema(version) VALUES(1) ON CONFLICT DO NOTHING;
