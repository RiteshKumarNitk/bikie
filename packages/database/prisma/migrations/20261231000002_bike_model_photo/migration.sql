-- ADR-120 (revised 2026-12-30) — one common photo per catalog model, uploaded once by an admin
-- and shown on every listing of that model that has no photo of its own. Hand-written, additive:
-- one nullable column, no data changed. Listings without a model photo keep showing the icon.
ALTER TABLE "BikeModel" ADD COLUMN "imageUrl" TEXT;
