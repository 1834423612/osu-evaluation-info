-- Stable course facts and annotations can be shared even across unrelated snapshots.
CREATE TABLE osu_identity.list_blob (
 digest text PRIMARY KEY, value jsonb NOT NULL
);
CREATE TABLE osu_identity.list_snapshot (
 digest text PRIMARY KEY, metadata jsonb NOT NULL, item_count integer NOT NULL CHECK (item_count BETWEEN 0 AND 300),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE osu_identity.list_entry (
 snapshot text NOT NULL REFERENCES osu_identity.list_snapshot(digest) ON DELETE CASCADE,
 group_id uuid NOT NULL, position smallint NOT NULL, item_id uuid NOT NULL,
 course text NOT NULL REFERENCES osu_identity.list_blob(digest),
 annotation text NOT NULL REFERENCES osu_identity.list_blob(digest),
 PRIMARY KEY(snapshot,item_id), UNIQUE(snapshot,group_id,position)
);
CREATE INDEX list_course_ref ON osu_identity.list_entry(course);
CREATE INDEX list_annotation_ref ON osu_identity.list_entry(annotation);
CREATE TABLE osu_identity.course_list (
 id uuid PRIMARY KEY, owner_id text, author text,
 visibility text NOT NULL CHECK(visibility IN ('public','private')),
 head text NOT NULL REFERENCES osu_identity.list_snapshot(digest),
 version integer NOT NULL DEFAULT 1,
 parent_id uuid REFERENCES osu_identity.course_list(id) ON DELETE SET NULL,
 base text REFERENCES osu_identity.list_snapshot(digest),
 proposed boolean NOT NULL DEFAULT false,
 updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK (owner_id IS NOT NULL OR visibility='private'),
 CHECK (NOT proposed OR visibility='public')
);
CREATE INDEX list_public ON osu_identity.course_list(updated_at DESC,id) WHERE visibility='public';
CREATE INDEX list_owner ON osu_identity.course_list(owner_id,updated_at DESC);
CREATE INDEX list_children ON osu_identity.course_list(parent_id,proposed) WHERE visibility='public';
CREATE INDEX list_head ON osu_identity.course_list(head);
CREATE INDEX list_base ON osu_identity.course_list(base);
-- When the last saved reference goes away the FK detaches surviving forks.
-- Their heads are independent and their previous merge base is no longer needed.
CREATE FUNCTION osu_identity.detach_list_parent() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.base := NULL;
  NEW.proposed := false;
  RETURN NEW;
END;
$$;
CREATE TRIGGER detach_list_parent BEFORE UPDATE OF parent_id ON osu_identity.course_list
  FOR EACH ROW WHEN (NEW.parent_id IS NULL)
  EXECUTE FUNCTION osu_identity.detach_list_parent();
CREATE TABLE osu_identity.list_follow (
 list_id uuid REFERENCES osu_identity.course_list(id) ON DELETE CASCADE,
 account_id text NOT NULL, PRIMARY KEY (list_id,account_id)
);
CREATE INDEX list_library ON osu_identity.list_follow(account_id);
CREATE TABLE osu_identity.list_revision (
 list_id uuid REFERENCES osu_identity.course_list(id) ON DELETE CASCADE, version integer NOT NULL,
 snapshot text NOT NULL REFERENCES osu_identity.list_snapshot(digest),
 source_version integer, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(list_id,version)
);
CREATE INDEX list_revision_ref ON osu_identity.list_revision(snapshot);
