-- Keep review context with the existing 30-day revision log. Historic rows
-- predate action tracking, so never infer their authors or actions.
ALTER TABLE osu_identity.list_revision
 ADD COLUMN kind text NOT NULL DEFAULT 'snapshot' CHECK (kind IN
 ('snapshot','detach','create','fork','edit','propose','withdraw','decline','merge','sync','accepted','restore')),
 ADD COLUMN message text CHECK (length(message) <= 400);
ALTER TABLE osu_identity.course_list
 ADD COLUMN fork_mode text CHECK (fork_mode IN ('independent','contribution')),
 ADD COLUMN proposal_message text CHECK (length(proposal_message) <= 400);
-- Preserve the copy's provenance after the upstream FK is cleared.
UPDATE osu_identity.course_list l SET fork_mode='independent'
 WHERE parent_id IS NOT NULL OR EXISTS (
 SELECT FROM osu_identity.list_revision r WHERE r.list_id=l.id AND r.version=1 AND r.source_version IS NOT NULL);
CREATE INDEX list_discover ON osu_identity.course_list(updated_at DESC,id)
 WHERE visibility='public' AND parent_id IS NULL AND fork_mode IS NULL;
