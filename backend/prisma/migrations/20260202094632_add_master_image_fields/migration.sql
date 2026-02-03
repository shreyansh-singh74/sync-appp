-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_MasterShow" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "externalKey" TEXT NOT NULL,
    "dataHash" TEXT NOT NULL,
    "movieId" TEXT,
    "movieName" TEXT NOT NULL,
    "description" TEXT,
    "language" TEXT,
    "genre" TEXT,
    "rating" TEXT,
    "duration" TEXT,
    "posterUrl" TEXT,
    "imagePath" TEXT,
    "isImageCompressed" BOOLEAN NOT NULL DEFAULT false,
    "cinemaId" TEXT,
    "cinemaName" TEXT,
    "cityName" TEXT,
    "screenName" TEXT,
    "showDate" TEXT,
    "showTime" TEXT,
    "rawData" JSONB NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "lastSyncJobId" TEXT
);
INSERT INTO "new_MasterShow" ("cinemaId", "cinemaName", "cityName", "createdAt", "dataHash", "duration", "externalKey", "genre", "id", "language", "lastSyncJobId", "movieId", "movieName", "posterUrl", "rating", "rawData", "screenName", "showDate", "showTime", "updatedAt") SELECT "cinemaId", "cinemaName", "cityName", "createdAt", "dataHash", "duration", "externalKey", "genre", "id", "language", "lastSyncJobId", "movieId", "movieName", "posterUrl", "rating", "rawData", "screenName", "showDate", "showTime", "updatedAt" FROM "MasterShow";
DROP TABLE "MasterShow";
ALTER TABLE "new_MasterShow" RENAME TO "MasterShow";
CREATE UNIQUE INDEX "MasterShow_externalKey_key" ON "MasterShow"("externalKey");
CREATE INDEX "MasterShow_movieName_idx" ON "MasterShow"("movieName");
CREATE INDEX "MasterShow_cinemaName_idx" ON "MasterShow"("cinemaName");
CREATE INDEX "MasterShow_lastSyncJobId_idx" ON "MasterShow"("lastSyncJobId");
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;
