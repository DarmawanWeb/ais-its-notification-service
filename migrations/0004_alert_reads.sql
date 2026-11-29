-- 0004_alert_reads — alerts marked read one by one (POST /alerts/read with
-- `ids`, docs/PLATFORM_SPEC.md §13.9): the bell marks exactly the alerts it
-- shows, without moving the read mark over alerts it did not show.
--
-- Runs inside schema "notify" (search_path=notify,public) as notify_svc, in one
-- transaction. Forward-only: never edit once applied, add 0005_<change>.sql.

-- An alert counts as read for a user in an organization when it was not
-- stored or changed after the user's read mark (alert_read_marks) or after the
-- user marked it read here (read_at >= alerts.updated_at): a later merge or
-- reopen makes it unread again. Rows the read mark has passed are pruned by
-- the housekeeping pass, so the table stays small.
CREATE TABLE IF NOT EXISTS alert_reads (
  user_id  uuid NOT NULL,
  org_id   uuid,
  alert_id uuid NOT NULL,
  read_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT alert_reads_key UNIQUE NULLS NOT DISTINCT (user_id, org_id, alert_id)
);

CREATE INDEX IF NOT EXISTS alert_reads_read_at_idx ON alert_reads (read_at);

COMMENT ON TABLE alert_reads IS
  'Alerts a user marked read one by one in an organization (org_id NULL: none); read while read_at >= alerts.updated_at';
