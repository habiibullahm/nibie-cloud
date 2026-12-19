-- Run with psql -X -v ON_ERROR_STOP=1 using an authorised read-only role.
BEGIN READ ONLY;
SET LOCAL statement_timeout = '10s';
WITH period AS (
  SELECT now() - interval '720 hours' AS starts_at, now() AS ends_at
), changes AS (
  SELECT count(*) FILTER (WHERE action = 'POST /beta-invites') AS grants,
         count(*) FILTER (WHERE action = 'POST /beta-invites/:inviteId/revoke') AS revocations,
         count(*) FILTER (WHERE detail->>'via' = 'key') AS key_writes,
         count(*) FILTER (WHERE (detail->>'via') IS DISTINCT FROM 'key') AS other_writes
  FROM "AuditLog", period
  WHERE "createdAt" >= starts_at AND "createdAt" < ends_at
    AND "targetType" = 'beta_invite'
    AND action IN ('POST /beta-invites', 'POST /beta-invites/:inviteId/revoke')
)
SELECT period.*, (SELECT count(*) FROM "BetaInvite" WHERE "revokedAt" IS NULL) AS active_now,
       changes.*
FROM period, changes;
ROLLBACK;
