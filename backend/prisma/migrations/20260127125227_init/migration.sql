-- CreateTable
CREATE TABLE "SyncShow" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "jobRunId" TEXT NOT NULL,
    "batchNumber" INTEGER NOT NULL,
    "externalKey" TEXT NOT NULL,
    "dataHash" TEXT NOT NULL,
    "rawData" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "errorMessage" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" DATETIME
);

-- CreateTable
CREATE TABLE "MasterShow" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "externalKey" TEXT NOT NULL,
    "dataHash" TEXT NOT NULL,
    "movieId" TEXT,
    "movieName" TEXT NOT NULL,
    "language" TEXT,
    "genre" TEXT,
    "rating" TEXT,
    "duration" TEXT,
    "posterUrl" TEXT,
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

-- CreateTable
CREATE TABLE "JobRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "totalReceived" INTEGER NOT NULL DEFAULT 0,
    "inserted" INTEGER NOT NULL DEFAULT 0,
    "updated" INTEGER NOT NULL DEFAULT 0,
    "skipped" INTEGER NOT NULL DEFAULT 0,
    "failed" INTEGER NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "errorMessage" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME
);

-- CreateIndex
CREATE INDEX "SyncShow_jobRunId_idx" ON "SyncShow"("jobRunId");

-- CreateIndex
CREATE INDEX "SyncShow_status_idx" ON "SyncShow"("status");

-- CreateIndex
CREATE INDEX "SyncShow_externalKey_idx" ON "SyncShow"("externalKey");

-- CreateIndex
CREATE UNIQUE INDEX "MasterShow_externalKey_key" ON "MasterShow"("externalKey");

-- CreateIndex
CREATE INDEX "MasterShow_movieName_idx" ON "MasterShow"("movieName");

-- CreateIndex
CREATE INDEX "MasterShow_cinemaName_idx" ON "MasterShow"("cinemaName");

-- CreateIndex
CREATE INDEX "MasterShow_lastSyncJobId_idx" ON "MasterShow"("lastSyncJobId");
