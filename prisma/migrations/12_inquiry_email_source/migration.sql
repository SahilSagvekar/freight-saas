-- Migration 12: Inquiry email source
-- Adds EMAIL as a valid source value and stores the raw pasted email text for reference.
-- The source column is TEXT (not an enum), so adding a new value needs no schema change,
-- only a comment update and a new column.

-- Store the raw pasted email body for reference (max ~12 000 chars, matches AI_MAX_INPUT_CHARS default).
ALTER TABLE "inquiries" ADD COLUMN IF NOT EXISTS "source_text" TEXT;

-- No constraint change: source is a plain TEXT column; allowed values are enforced by the app.
-- Existing values FORM | STAFF remain valid; EMAIL is added by this feature.
