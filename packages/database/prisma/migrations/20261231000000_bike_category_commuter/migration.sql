-- ADR-120 — a category for everyday motorcycles (Splendor, Shine, Pulsar 150…), which fit none of
-- the existing ones. On its own so the value is committed before the next migration uses it
-- (Postgres refuses a new enum value in the same transaction that added it).
ALTER TYPE "BikeCategory" ADD VALUE IF NOT EXISTS 'COMMUTER';
