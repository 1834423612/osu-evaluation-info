-- An annotation only. It must never participate in a thread, vote or author key.
-- Existing notes stay general. Section targets already encode the term.
ALTER TABLE osu_community.community_comment
  ADD COLUMN IF NOT EXISTS term_code text
  CHECK (term_code IS NULL OR (kind <> 'section' AND term_code ~ '^1[0-9]{2}[248]$'));
