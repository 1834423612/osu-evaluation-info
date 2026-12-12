-- References point to canonical source IDs. No catalog, RMP or personal profile snapshots.
CREATE TABLE IF NOT EXISTS osu_community.community_comment (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('course','section','instructor','rmp-profile','rmp-review','list','list-item')),
  target_id text NOT NULL CHECK (length(target_id) BETWEEN 1 AND 320),
  account_id text NOT NULL,
  nonce uuid NOT NULL,
  body text NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  tag text NOT NULL CHECK (tag IN ('note','recommend','caution')),
  created_at timestamptz NOT NULL DEFAULT now(),
  hidden boolean NOT NULL DEFAULT false,
  removed_at timestamptz,
  UNIQUE (account_id, nonce)
);
CREATE INDEX IF NOT EXISTS comment_thread ON osu_community.community_comment
  (kind, target_id, created_at DESC, id DESC) WHERE NOT hidden AND removed_at IS NULL;
CREATE INDEX IF NOT EXISTS comment_queue ON osu_community.community_comment
  (created_at DESC, id DESC) WHERE removed_at IS NULL;
CREATE INDEX IF NOT EXISTS comment_removed ON osu_community.community_comment
  (removed_at) WHERE removed_at IS NOT NULL;

-- NULL comment_id denotes the target itself. All three keys are per-target HMACs.
CREATE TABLE IF NOT EXISTS osu_community.community_vote (
  kind text NOT NULL CHECK (kind IN ('course','section','instructor','rmp-profile','rmp-review','list','list-item')),
  target_id text NOT NULL CHECK (length(target_id) BETWEEN 1 AND 320),
  comment_id uuid REFERENCES osu_community.community_comment(id) ON DELETE CASCADE,
  voter text NOT NULL,
  browser_key text NOT NULL,
  device_key text NOT NULL,
  guest boolean NOT NULL,
  value smallint NOT NULL CHECK (value IN (-1,1)),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE NULLS NOT DISTINCT (kind, target_id, comment_id, voter),
  UNIQUE NULLS NOT DISTINCT (kind, target_id, comment_id, browser_key),
  UNIQUE NULLS NOT DISTINCT (kind, target_id, comment_id, device_key)
);
CREATE INDEX IF NOT EXISTS vote_comment ON osu_community.community_vote (comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS vote_guest_expiry ON osu_community.community_vote (updated_at) WHERE guest;

CREATE TABLE IF NOT EXISTS osu_community.community_moderation (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  comment_id uuid NOT NULL REFERENCES osu_community.community_comment(id) ON DELETE CASCADE,
  actor text NOT NULL,
  hidden boolean NOT NULL,
  reason text NOT NULL CHECK (length(reason) BETWEEN 1 AND 500),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS moderation_history ON osu_community.community_moderation (comment_id, id DESC);
CREATE INDEX IF NOT EXISTS moderation_expiry ON osu_community.community_moderation (created_at);
