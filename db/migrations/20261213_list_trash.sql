-- A deleted list is still an anonymous, read-only snapshot for prior followers.
-- Only its former owner can enumerate or recover this separate claim.
CREATE TABLE osu_identity.list_trash (
  list_id uuid PRIMARY KEY REFERENCES osu_identity.course_list(id) ON DELETE CASCADE,
  owner_id text NOT NULL,
  author text,
  visibility text NOT NULL CHECK (visibility IN ('private', 'public')),
  deleted_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX list_trash_owner ON osu_identity.list_trash(owner_id, deleted_at DESC, list_id);
CREATE INDEX list_trash_expiry ON osu_identity.list_trash(deleted_at);
