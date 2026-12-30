-- ADR-120 — the shared list of two-wheeler makes and models every Service Provider picks from.
-- Hand-written, additive: one new table, one nullable column on "Bike", seed rows. No photos:
-- listings show their category's icon. Specs (cc, fuel, gears) are the usual Indian-market
-- versions and can be corrected by an admin; a provider whose model is missing types it in.

-- One category row per type, as `patch-bike-categories.ts` does, so every catalog model maps to
-- a category on any database. Existing rows (and any category an admin renamed) are left alone.
INSERT INTO "Category" ("id", "name", "slug", "type", "imageUrl", "sortOrder")
VALUES
  ('cat_' || substr(md5('SCOOTER'), 1, 20), 'Scooter', 'scooter', 'SCOOTER', '', 0),
  ('cat_' || substr(md5('CRUISER'), 1, 20), 'Cruiser', 'cruiser', 'CRUISER', '', 1),
  ('cat_' || substr(md5('ROYAL_ENFIELD'), 1, 20), 'Royal Enfield', 'royal-enfield', 'ROYAL_ENFIELD', '', 2),
  ('cat_' || substr(md5('ADVENTURE'), 1, 20), 'Adventure', 'adventure', 'ADVENTURE', '', 3),
  ('cat_' || substr(md5('TOURING'), 1, 20), 'Touring', 'touring', 'TOURING', '', 4),
  ('cat_' || substr(md5('SPORTS'), 1, 20), 'Sports', 'sports', 'SPORTS', '', 5),
  ('cat_' || substr(md5('OFF_ROAD'), 1, 20), 'Off-road', 'off-road', 'OFF_ROAD', '', 6),
  ('cat_' || substr(md5('ELECTRIC'), 1, 20), 'Electric', 'electric', 'ELECTRIC', '', 7),
  ('cat_' || substr(md5('LUXURY'), 1, 20), 'Luxury', 'luxury', 'LUXURY', '', 8),
  ('cat_' || substr(md5('COMMUTER'), 1, 20), 'Commuter', 'commuter', 'COMMUTER', '', 9)
ON CONFLICT DO NOTHING;

-- CreateTable
CREATE TABLE "BikeModel" (
    "id" TEXT NOT NULL,
    "brand" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" "BikeCategory" NOT NULL,
    "engineCc" INTEGER,
    "fuelType" TEXT,
    "transmission" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BikeModel_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BikeModel_brand_name_key" ON "BikeModel"("brand", "name");
CREATE INDEX "BikeModel_isActive_idx" ON "BikeModel"("isActive");

-- AlterTable
ALTER TABLE "Bike" ADD COLUMN "modelId" TEXT;
ALTER TABLE "Bike" ADD CONSTRAINT "Bike_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "BikeModel"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Seed: 114 models. Ids are derived from brand + name, so they're the same on every database.
INSERT INTO "BikeModel" ("id", "brand", "name", "category", "engineCc", "fuelType", "transmission", "sortOrder")
SELECT 'bm_' || substr(md5(v.brand || '|' || v.name), 1, 22), v.brand, v.name, v.category::"BikeCategory", v.cc, v.fuel, v.tr, v.ord
FROM (VALUES
  ('Honda', 'Activa 6G', 'SCOOTER', 110, 'PETROL', 'GEARLESS', 1),
  ('Honda', 'Activa 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 2),
  ('Honda', 'Dio', 'SCOOTER', 110, 'PETROL', 'GEARLESS', 3),
  ('Honda', 'Dio 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 4),
  ('Honda', 'Activa e:', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 5),
  ('Honda', 'Shine 100', 'COMMUTER', 100, 'PETROL', 'GEARED', 6),
  ('Honda', 'Shine 125', 'COMMUTER', 125, 'PETROL', 'GEARED', 7),
  ('Honda', 'SP 125', 'COMMUTER', 125, 'PETROL', 'GEARED', 8),
  ('Honda', 'Unicorn', 'COMMUTER', 160, 'PETROL', 'GEARED', 9),
  ('Honda', 'Hornet 2.0', 'SPORTS', 185, 'PETROL', 'GEARED', 10),
  ('Honda', 'CB200X', 'ADVENTURE', 185, 'PETROL', 'GEARED', 11),
  ('Honda', 'H''ness CB350', 'CRUISER', 350, 'PETROL', 'GEARED', 12),
  ('Honda', 'CB350', 'CRUISER', 350, 'PETROL', 'GEARED', 13),
  ('Honda', 'CB350RS', 'CRUISER', 350, 'PETROL', 'GEARED', 14),
  ('Hero', 'Splendor Plus', 'COMMUTER', 100, 'PETROL', 'GEARED', 15),
  ('Hero', 'Super Splendor', 'COMMUTER', 125, 'PETROL', 'GEARED', 16),
  ('Hero', 'HF Deluxe', 'COMMUTER', 100, 'PETROL', 'GEARED', 17),
  ('Hero', 'Passion Plus', 'COMMUTER', 100, 'PETROL', 'GEARED', 18),
  ('Hero', 'Glamour', 'COMMUTER', 125, 'PETROL', 'GEARED', 19),
  ('Hero', 'Xtreme 125R', 'SPORTS', 125, 'PETROL', 'GEARED', 20),
  ('Hero', 'Xtreme 160R 4V', 'SPORTS', 160, 'PETROL', 'GEARED', 21),
  ('Hero', 'Xpulse 200 4V', 'OFF_ROAD', 200, 'PETROL', 'GEARED', 22),
  ('Hero', 'Mavrick 440', 'CRUISER', 440, 'PETROL', 'GEARED', 23),
  ('Hero', 'Pleasure Plus', 'SCOOTER', 110, 'PETROL', 'GEARLESS', 24),
  ('Hero', 'Destini 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 25),
  ('Hero', 'Xoom 110', 'SCOOTER', 110, 'PETROL', 'GEARLESS', 26),
  ('TVS', 'Jupiter', 'SCOOTER', 110, 'PETROL', 'GEARLESS', 27),
  ('TVS', 'Jupiter 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 28),
  ('TVS', 'Ntorq 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 29),
  ('TVS', 'Scooty Pep Plus', 'SCOOTER', 90, 'PETROL', 'GEARLESS', 30),
  ('TVS', 'Scooty Zest 110', 'SCOOTER', 110, 'PETROL', 'GEARLESS', 31),
  ('TVS', 'iQube', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 32),
  ('TVS', 'XL100', 'COMMUTER', 100, 'PETROL', 'GEARED', 33),
  ('TVS', 'Sport', 'COMMUTER', 110, 'PETROL', 'GEARED', 34),
  ('TVS', 'Radeon', 'COMMUTER', 110, 'PETROL', 'GEARED', 35),
  ('TVS', 'Star City Plus', 'COMMUTER', 110, 'PETROL', 'GEARED', 36),
  ('TVS', 'Raider 125', 'COMMUTER', 125, 'PETROL', 'GEARED', 37),
  ('TVS', 'Apache RTR 160', 'SPORTS', 160, 'PETROL', 'GEARED', 38),
  ('TVS', 'Apache RTR 160 4V', 'SPORTS', 160, 'PETROL', 'GEARED', 39),
  ('TVS', 'Apache RTR 200 4V', 'SPORTS', 200, 'PETROL', 'GEARED', 40),
  ('TVS', 'Apache RR 310', 'SPORTS', 310, 'PETROL', 'GEARED', 41),
  ('TVS', 'Ronin', 'CRUISER', 225, 'PETROL', 'GEARED', 42),
  ('Bajaj', 'Pulsar 125', 'COMMUTER', 125, 'PETROL', 'GEARED', 43),
  ('Bajaj', 'Pulsar 150', 'COMMUTER', 150, 'PETROL', 'GEARED', 44),
  ('Bajaj', 'Pulsar N160', 'SPORTS', 165, 'PETROL', 'GEARED', 45),
  ('Bajaj', 'Pulsar NS200', 'SPORTS', 200, 'PETROL', 'GEARED', 46),
  ('Bajaj', 'Pulsar RS200', 'SPORTS', 200, 'PETROL', 'GEARED', 47),
  ('Bajaj', 'Pulsar N250', 'SPORTS', 250, 'PETROL', 'GEARED', 48),
  ('Bajaj', 'Platina 110', 'COMMUTER', 115, 'PETROL', 'GEARED', 49),
  ('Bajaj', 'CT 110X', 'COMMUTER', 115, 'PETROL', 'GEARED', 50),
  ('Bajaj', 'Freedom 125', 'COMMUTER', 125, 'CNG', 'GEARED', 51),
  ('Bajaj', 'Avenger Street 160', 'CRUISER', 160, 'PETROL', 'GEARED', 52),
  ('Bajaj', 'Avenger Cruise 220', 'CRUISER', 220, 'PETROL', 'GEARED', 53),
  ('Bajaj', 'Dominar 250', 'TOURING', 250, 'PETROL', 'GEARED', 54),
  ('Bajaj', 'Dominar 400', 'TOURING', 375, 'PETROL', 'GEARED', 55),
  ('Bajaj', 'Chetak', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 56),
  ('Royal Enfield', 'Classic 350', 'ROYAL_ENFIELD', 350, 'PETROL', 'GEARED', 57),
  ('Royal Enfield', 'Bullet 350', 'ROYAL_ENFIELD', 350, 'PETROL', 'GEARED', 58),
  ('Royal Enfield', 'Hunter 350', 'ROYAL_ENFIELD', 350, 'PETROL', 'GEARED', 59),
  ('Royal Enfield', 'Meteor 350', 'ROYAL_ENFIELD', 350, 'PETROL', 'GEARED', 60),
  ('Royal Enfield', 'Scram 411', 'ROYAL_ENFIELD', 411, 'PETROL', 'GEARED', 61),
  ('Royal Enfield', 'Himalayan 450', 'ROYAL_ENFIELD', 450, 'PETROL', 'GEARED', 62),
  ('Royal Enfield', 'Guerrilla 450', 'ROYAL_ENFIELD', 450, 'PETROL', 'GEARED', 63),
  ('Royal Enfield', 'Interceptor 650', 'ROYAL_ENFIELD', 650, 'PETROL', 'GEARED', 64),
  ('Royal Enfield', 'Continental GT 650', 'ROYAL_ENFIELD', 650, 'PETROL', 'GEARED', 65),
  ('Royal Enfield', 'Super Meteor 650', 'ROYAL_ENFIELD', 650, 'PETROL', 'GEARED', 66),
  ('Royal Enfield', 'Shotgun 650', 'ROYAL_ENFIELD', 650, 'PETROL', 'GEARED', 67),
  ('Yamaha', 'Fascino 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 68),
  ('Yamaha', 'RayZR 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 69),
  ('Yamaha', 'Aerox 155', 'SCOOTER', 155, 'PETROL', 'GEARLESS', 70),
  ('Yamaha', 'FZ-S', 'COMMUTER', 150, 'PETROL', 'GEARED', 71),
  ('Yamaha', 'FZ-X', 'COMMUTER', 150, 'PETROL', 'GEARED', 72),
  ('Yamaha', 'MT-15', 'SPORTS', 155, 'PETROL', 'GEARED', 73),
  ('Yamaha', 'R15 V4', 'SPORTS', 155, 'PETROL', 'GEARED', 74),
  ('Yamaha', 'R3', 'SPORTS', 321, 'PETROL', 'GEARED', 75),
  ('Suzuki', 'Access 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 76),
  ('Suzuki', 'Burgman Street 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 77),
  ('Suzuki', 'Avenis 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 78),
  ('Suzuki', 'Gixxer', 'SPORTS', 155, 'PETROL', 'GEARED', 79),
  ('Suzuki', 'Gixxer SF 250', 'SPORTS', 250, 'PETROL', 'GEARED', 80),
  ('Suzuki', 'V-Strom SX', 'ADVENTURE', 250, 'PETROL', 'GEARED', 81),
  ('KTM', '200 Duke', 'SPORTS', 200, 'PETROL', 'GEARED', 82),
  ('KTM', '250 Duke', 'SPORTS', 250, 'PETROL', 'GEARED', 83),
  ('KTM', '390 Duke', 'SPORTS', 399, 'PETROL', 'GEARED', 84),
  ('KTM', 'RC 200', 'SPORTS', 200, 'PETROL', 'GEARED', 85),
  ('KTM', 'RC 390', 'SPORTS', 373, 'PETROL', 'GEARED', 86),
  ('KTM', '250 Adventure', 'ADVENTURE', 250, 'PETROL', 'GEARED', 87),
  ('KTM', '390 Adventure', 'ADVENTURE', 399, 'PETROL', 'GEARED', 88),
  ('Ather', '450X', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 89),
  ('Ather', '450S', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 90),
  ('Ather', 'Rizta', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 91),
  ('Ola', 'S1 Pro', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 92),
  ('Ola', 'S1 Air', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 93),
  ('Ola', 'S1 X', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 94),
  ('Vida', 'V1 Pro', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 95),
  ('Revolt', 'RV400', 'ELECTRIC', NULL, 'ELECTRIC', 'GEARLESS', 96),
  ('Aprilia', 'SR 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 97),
  ('Aprilia', 'SR 160', 'SCOOTER', 160, 'PETROL', 'GEARLESS', 98),
  ('Vespa', 'VXL 125', 'SCOOTER', 125, 'PETROL', 'GEARLESS', 99),
  ('Vespa', 'SXL 150', 'SCOOTER', 150, 'PETROL', 'GEARLESS', 100),
  ('Jawa', '42', 'CRUISER', 294, 'PETROL', 'GEARED', 101),
  ('Jawa', '350', 'CRUISER', 334, 'PETROL', 'GEARED', 102),
  ('Jawa', 'Perak', 'CRUISER', 334, 'PETROL', 'GEARED', 103),
  ('Yezdi', 'Roadster', 'CRUISER', 334, 'PETROL', 'GEARED', 104),
  ('Yezdi', 'Scrambler', 'OFF_ROAD', 334, 'PETROL', 'GEARED', 105),
  ('Yezdi', 'Adventure', 'ADVENTURE', 334, 'PETROL', 'GEARED', 106),
  ('Harley-Davidson', 'X440', 'CRUISER', 440, 'PETROL', 'GEARED', 107),
  ('Triumph', 'Speed 400', 'SPORTS', 398, 'PETROL', 'GEARED', 108),
  ('Triumph', 'Scrambler 400 X', 'ADVENTURE', 398, 'PETROL', 'GEARED', 109),
  ('Kawasaki', 'Ninja 300', 'SPORTS', 296, 'PETROL', 'GEARED', 110),
  ('Kawasaki', 'Versys 650', 'TOURING', 649, 'PETROL', 'GEARED', 111),
  ('Kawasaki', 'Z900', 'LUXURY', 948, 'PETROL', 'GEARED', 112),
  ('BMW', 'G 310 R', 'SPORTS', 313, 'PETROL', 'GEARED', 113),
  ('BMW', 'G 310 GS', 'ADVENTURE', 313, 'PETROL', 'GEARED', 114)
) AS v(brand, name, category, cc, fuel, tr, ord)
ON CONFLICT ("brand", "name") DO NOTHING;

-- Prisma sets "updatedAt" itself; the default was only needed for the seed rows above.
ALTER TABLE "BikeModel" ALTER COLUMN "updatedAt" DROP DEFAULT;
