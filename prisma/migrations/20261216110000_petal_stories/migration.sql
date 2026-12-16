-- Keep the existing public schema and shared Better Auth tables intact.
-- Mirror future changes to studio tables in both schemas.
BEGIN;
CREATE SCHEMA petalstories;
CREATE TABLE petalstories."Quote" (LIKE public."Quote" INCLUDING ALL);
CREATE TABLE petalstories."QuoteEvent" (LIKE public."QuoteEvent" INCLUDING ALL);
CREATE TABLE petalstories."QuoteEventService" (LIKE public."QuoteEventService" INCLUDING ALL);
CREATE TABLE petalstories."QuoteAddOn" (LIKE public."QuoteAddOn" INCLUDING ALL);
CREATE TABLE petalstories."PortfolioImage" (LIKE public."PortfolioImage" INCLUDING ALL);
CREATE TABLE petalstories."Testimonial" (LIKE public."Testimonial" INCLUDING ALL);
CREATE TABLE petalstories."SiteContent" (LIKE public."SiteContent" INCLUDING ALL);
ALTER TABLE petalstories."QuoteEvent" ADD FOREIGN KEY ("quoteId") REFERENCES petalstories."Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE petalstories."QuoteEventService" ADD FOREIGN KEY ("eventId") REFERENCES petalstories."QuoteEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE petalstories."QuoteAddOn" ADD FOREIGN KEY ("quoteId") REFERENCES petalstories."Quote"("id") ON DELETE CASCADE ON UPDATE CASCADE;
COMMIT;
