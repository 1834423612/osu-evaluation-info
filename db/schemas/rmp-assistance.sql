BEGIN;
SET LOCAL lock_timeout='2s';
SET LOCAL statement_timeout='60s';
CREATE SCHEMA IF NOT EXISTS __RMP_ADMIN__;
CREATE TABLE IF NOT EXISTS __RMP_ADMIN__.assistance_job (
 id uuid PRIMARY KEY,
 created_by text NOT NULL,
 creator_user_id text,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 token_hash text CHECK(token_hash IS NULL OR token_hash ~ '^[a-f0-9]{64}$'),
 snapshot_fingerprint text NOT NULL CHECK(snapshot_fingerprint ~ '^[a-f0-9]{64}$'),
 evidence jsonb NOT NULL CHECK(jsonb_typeof(evidence)='array' AND jsonb_array_length(evidence) BETWEEN 1 AND 100),
 revoked_at timestamptz,
 revoked_by text
);
CREATE TABLE IF NOT EXISTS __RMP_ADMIN__.assistance_proposal (
 id uuid PRIMARY KEY,
 job_id uuid NOT NULL REFERENCES __RMP_ADMIN__.assistance_job(id),
 proposal_fingerprint text NOT NULL CHECK(proposal_fingerprint ~ '^[a-f0-9]{64}$'),
 data jsonb NOT NULL,
 source text NOT NULL CHECK(source IN ('machine','human-import')),
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','reviewed')),
 approved_keys jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(approved_keys)='array'),
 rejected_keys jsonb NOT NULL DEFAULT '[]'::jsonb CHECK(jsonb_typeof(rejected_keys)='array'),
 submitted_at timestamptz NOT NULL DEFAULT now(),
 reviewed_at timestamptz,
 reviewed_by text
);
ALTER TABLE __RMP_ADMIN__.assistance_proposal DROP CONSTRAINT IF EXISTS assistance_proposal_job_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS assistance_proposal_payload ON __RMP_ADMIN__.assistance_proposal(job_id,proposal_fingerprint);
CREATE TABLE IF NOT EXISTS __RMP_ADMIN__.assistance_proposal_record (
 job_id uuid NOT NULL REFERENCES __RMP_ADMIN__.assistance_job(id),
 record_key text NOT NULL,
 proposal_id uuid NOT NULL REFERENCES __RMP_ADMIN__.assistance_proposal(id),
 PRIMARY KEY(job_id,record_key)
);
ALTER TABLE __RMP_ADMIN__.assistance_proposal ADD COLUMN IF NOT EXISTS approved_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE __RMP_ADMIN__.assistance_proposal ADD COLUMN IF NOT EXISTS rejected_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE __RMP_ADMIN__.assistance_proposal DROP CONSTRAINT IF EXISTS assistance_proposal_status_check;
ALTER TABLE __RMP_ADMIN__.assistance_proposal ADD CONSTRAINT assistance_proposal_status_check CHECK(status IN ('pending','approved','rejected','reviewed'));
CREATE TABLE IF NOT EXISTS __RMP_ADMIN__.assistance_audit (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 job_id uuid NOT NULL,
 proposal_id uuid,
 action text NOT NULL,
 actor text NOT NULL,
 details jsonb NOT NULL DEFAULT '{}'::jsonb,
 recorded_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE __RMP_ADMIN__.assistance_proposal ADD COLUMN IF NOT EXISTS approved_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE __RMP_ADMIN__.assistance_proposal ADD COLUMN IF NOT EXISTS rejected_keys jsonb NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE __RMP_ADMIN__.assistance_proposal DROP CONSTRAINT IF EXISTS assistance_proposal_status_check;
ALTER TABLE __RMP_ADMIN__.assistance_proposal ADD CONSTRAINT assistance_proposal_status_check CHECK(status IN ('pending','approved','rejected','reviewed'));
ALTER TABLE __RMP_ADMIN__.assistance_audit ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE __RMP_ADMIN__.assistance_audit ADD COLUMN IF NOT EXISTS details jsonb NOT NULL DEFAULT '{}'::jsonb;
CREATE OR REPLACE FUNCTION __RMP_ADMIN__.retain_assistance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'AI assistance records must be retained'; END $$;
DROP TRIGGER IF EXISTS retain_assistance_audit ON __RMP_ADMIN__.assistance_audit;
CREATE TRIGGER retain_assistance_audit BEFORE UPDATE OR DELETE OR TRUNCATE ON __RMP_ADMIN__.assistance_audit FOR EACH STATEMENT EXECUTE FUNCTION __RMP_ADMIN__.retain_assistance();
DROP TRIGGER IF EXISTS retain_assistance_job ON __RMP_ADMIN__.assistance_job;
CREATE TRIGGER retain_assistance_job BEFORE DELETE OR TRUNCATE ON __RMP_ADMIN__.assistance_job FOR EACH STATEMENT EXECUTE FUNCTION __RMP_ADMIN__.retain_assistance();
DROP TRIGGER IF EXISTS retain_assistance_proposal ON __RMP_ADMIN__.assistance_proposal;
CREATE TRIGGER retain_assistance_proposal BEFORE DELETE OR TRUNCATE ON __RMP_ADMIN__.assistance_proposal FOR EACH STATEMENT EXECUTE FUNCTION __RMP_ADMIN__.retain_assistance();
DROP TRIGGER IF EXISTS retain_assistance_proposal_record ON __RMP_ADMIN__.assistance_proposal_record;
CREATE TRIGGER retain_assistance_proposal_record BEFORE UPDATE OR DELETE OR TRUNCATE ON __RMP_ADMIN__.assistance_proposal_record FOR EACH STATEMENT EXECUTE FUNCTION __RMP_ADMIN__.retain_assistance();
CREATE OR REPLACE FUNCTION __RMP_ADMIN__.protect_assistance_job() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-'revoked_at'-'revoked_by') IS DISTINCT FROM (to_jsonb(OLD)-'revoked_at'-'revoked_by') OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR length(coalesce(NEW.revoked_by,''))<3 THEN RAISE EXCEPTION 'Immutable AI job'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_assistance_job ON __RMP_ADMIN__.assistance_job;
CREATE TRIGGER protect_assistance_job BEFORE UPDATE ON __RMP_ADMIN__.assistance_job FOR EACH ROW EXECUTE FUNCTION __RMP_ADMIN__.protect_assistance_job();
CREATE OR REPLACE FUNCTION __RMP_ADMIN__.protect_assistance_proposal() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF (to_jsonb(NEW)-'status'-'reviewed_at'-'reviewed_by'-'approved_keys'-'rejected_keys') IS DISTINCT FROM (to_jsonb(OLD)-'status'-'reviewed_at'-'reviewed_by'-'approved_keys'-'rejected_keys') OR NOT (NEW.approved_keys @> OLD.approved_keys) OR NOT (NEW.rejected_keys @> OLD.rejected_keys) OR OLD.status<>'pending' OR NEW.status NOT IN ('pending','approved','rejected','reviewed') OR NEW.reviewed_at IS NULL OR length(coalesce(NEW.reviewed_by,''))<3 THEN RAISE EXCEPTION 'Immutable AI proposal'; END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_assistance_proposal ON __RMP_ADMIN__.assistance_proposal;
CREATE TRIGGER protect_assistance_proposal BEFORE UPDATE ON __RMP_ADMIN__.assistance_proposal FOR EACH ROW EXECUTE FUNCTION __RMP_ADMIN__.protect_assistance_proposal();
CREATE OR REPLACE FUNCTION __RMP_ADMIN__.audit_assistance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_TABLE_NAME='assistance_job' THEN
  INSERT INTO __RMP_ADMIN__.assistance_audit(job_id,action,actor) VALUES(NEW.id,CASE WHEN TG_OP='INSERT' THEN 'created' ELSE 'revoked' END,CASE WHEN TG_OP='INSERT' THEN NEW.created_by ELSE NEW.revoked_by END);
 ELSE
  INSERT INTO __RMP_ADMIN__.assistance_audit(job_id,proposal_id,action,actor,details) VALUES(NEW.job_id,NEW.id,CASE WHEN TG_OP='INSERT' THEN 'submitted' WHEN NEW.status='pending' THEN 'partial_review' ELSE NEW.status END,CASE WHEN TG_OP='INSERT' THEN NEW.source ELSE NEW.reviewed_by END,jsonb_build_object('approvedKeys',NEW.approved_keys,'rejectedKeys',NEW.rejected_keys));
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS audit_assistance_job ON __RMP_ADMIN__.assistance_job;
CREATE TRIGGER audit_assistance_job AFTER INSERT OR UPDATE ON __RMP_ADMIN__.assistance_job FOR EACH ROW EXECUTE FUNCTION __RMP_ADMIN__.audit_assistance();
DROP TRIGGER IF EXISTS audit_assistance_proposal ON __RMP_ADMIN__.assistance_proposal;
CREATE TRIGGER audit_assistance_proposal AFTER INSERT OR UPDATE ON __RMP_ADMIN__.assistance_proposal FOR EACH ROW EXECUTE FUNCTION __RMP_ADMIN__.audit_assistance();
-- Independent machine credentials delegate read or binding publication.
-- Retaining the immutable grant and its revocation links every ai:<uuid>
-- decision audit to its original issuer, scope and permission.
CREATE TABLE IF NOT EXISTS __RMP_ADMIN__.assistance_access (
 id uuid PRIMARY KEY,
 token_hash text CHECK(token_hash ~ '^[a-f0-9]{64}$'),
 created_by text NOT NULL,
 creator_user_id text,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 permission text NOT NULL CHECK(permission IN ('read','publish')),
 scope text NOT NULL CHECK(scope IN ('all','selected')),
 groups jsonb NOT NULL CHECK(jsonb_typeof(groups)='array' AND jsonb_array_length(groups)<=100 AND ((scope='selected')=(jsonb_array_length(groups)>0))),
 revoked_at timestamptz,
 revoked_by text
);
-- NULL ciphertext identifies a legacy hash-only credential. Never regenerate it during migration.
ALTER TABLE __RMP_ADMIN__.assistance_access
 ALTER COLUMN token_hash DROP NOT NULL,
 ADD COLUMN IF NOT EXISTS token_ciphertext text,
 ADD COLUMN IF NOT EXISTS rotated_at timestamptz,
 ADD COLUMN IF NOT EXISTS rotated_by text,
 ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
 ADD COLUMN IF NOT EXISTS deleted_by text;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='__RMP_ADMIN__.assistance_access'::regclass AND conname='assistance_access_credential_state') THEN
  ALTER TABLE __RMP_ADMIN__.assistance_access ADD CONSTRAINT assistance_access_credential_state CHECK (
    (token_hash IS NULL)=(deleted_at IS NOT NULL) AND (deleted_at IS NULL)=(deleted_by IS NULL)
    AND (rotated_at IS NULL)=(rotated_by IS NULL)
    AND ((deleted_at IS NULL AND revoked_at IS NULL) OR token_ciphertext IS NULL)
  );
 END IF;
END $$;
CREATE INDEX IF NOT EXISTS assistance_access_created ON __RMP_ADMIN__.assistance_access(created_at DESC,id DESC);
DROP TRIGGER IF EXISTS retain_assistance_access ON __RMP_ADMIN__.assistance_access;
CREATE TRIGGER retain_assistance_access BEFORE DELETE OR TRUNCATE ON __RMP_ADMIN__.assistance_access FOR EACH STATEMENT EXECUTE FUNCTION __RMP_ADMIN__.retain_assistance();
DROP TRIGGER IF EXISTS protect_assistance_access ON __RMP_ADMIN__.assistance_access;
CREATE OR REPLACE FUNCTION __RMP_ADMIN__.protect_assistance_access() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF OLD.deleted_at IS NULL THEN
  -- Only expired credential material may be erased. Retain all decision provenance.
  IF OLD.expires_at<=statement_timestamp() AND NEW.deleted_at IS NOT NULL AND length(coalesce(NEW.deleted_by,''))>=3
    AND NEW.token_hash IS NULL AND NEW.token_ciphertext IS NULL
    AND (to_jsonb(NEW)-ARRAY['deleted_at','deleted_by','token_hash','token_ciphertext'])
      = (to_jsonb(OLD)-ARRAY['deleted_at','deleted_by','token_hash','token_ciphertext']) THEN RETURN NEW; END IF;
  IF OLD.revoked_at IS NULL AND NEW.revoked_at IS NOT NULL AND length(coalesce(NEW.revoked_by,''))>=3
    AND (NEW.token_ciphertext IS NULL OR NEW.token_ciphertext IS NOT DISTINCT FROM OLD.token_ciphertext)
    AND (to_jsonb(NEW)-ARRAY['revoked_at','revoked_by','token_ciphertext'])
      = (to_jsonb(OLD)-ARRAY['revoked_at','revoked_by','token_ciphertext']) THEN
    -- A server on the previous version writes just the two revocation fields.
    NEW.token_ciphertext := NULL;
    RETURN NEW;
  END IF;
  -- A legacy grant can be rotated exactly once, by its issuer, without changing what it authorizes.
  IF OLD.revoked_at IS NULL AND OLD.expires_at>statement_timestamp() AND OLD.token_ciphertext IS NULL AND OLD.rotated_at IS NULL
    AND NEW.token_ciphertext IS NOT NULL AND NEW.token_hash IS NOT NULL AND NEW.token_hash<>OLD.token_hash
    AND NEW.rotated_at IS NOT NULL AND NEW.rotated_by=OLD.created_by
    AND (to_jsonb(NEW)-ARRAY['token_ciphertext','token_hash','rotated_at','rotated_by'])
      = (to_jsonb(OLD)-ARRAY['token_ciphertext','token_hash','rotated_at','rotated_by']) THEN RETURN NEW; END IF;
 END IF;
 RAISE EXCEPTION 'Immutable AI access grant';
END $$;
CREATE TRIGGER protect_assistance_access BEFORE UPDATE ON __RMP_ADMIN__.assistance_access FOR EACH ROW EXECUTE FUNCTION __RMP_ADMIN__.protect_assistance_access();
COMMIT;
