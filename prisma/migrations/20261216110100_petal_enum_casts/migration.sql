-- Prisma qualifies enum casts with the active schema. Domains keep the
-- underlying enum and its allowed values shared with the parent studio.
BEGIN;
CREATE DOMAIN petalstories."QuoteStatus" AS public."QuoteStatus";
CREATE DOMAIN petalstories."EventProductionStage" AS public."EventProductionStage";
COMMIT;
