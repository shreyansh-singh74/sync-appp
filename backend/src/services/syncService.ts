import { prisma } from "../lib/prisma";
import { computeHash, generateExternalKey } from "./hashService";
import { SyncStatus } from "@prisma/client";

// Chunk size for batch processing
const CHUNK_SIZE = Number(process.env.CHUNK_SIZE) || 100;

// Concurrency limit for parallel batch processing
const CONCURRENCY_LIMIT = 3;

interface SyncResult {
  jobRunId: string;
  totalReceived: number;
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
}

interface BatchResult {
  inserted: number;
  updated: number;
  skipped: number;
  failed: number;
}

/**
 * Chunk the incoming data into batches
 */
function chunkArray<T>(array: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < array.length; i += size) {
    chunks.push(array.slice(i, i + size));
  }
  return chunks;
}

/**
 * Deduplicate shows by externalKey - keeps the last occurrence
 * This is needed because Cinepolis API may return duplicate shows
 */
function deduplicateShows(shows: Record<string, any>[]): {
  uniqueShows: Record<string, any>[];
  duplicatesRemoved: number;
} {
  const seen = new Map<string, Record<string, any>>();
  
  for (const show of shows) {
    const key = generateExternalKey(show);
    // Keep the last occurrence (overwrites previous)
    seen.set(key, show);
  }
  
  const uniqueShows = Array.from(seen.values());
  const duplicatesRemoved = shows.length - uniqueShows.length;
  
  return { uniqueShows, duplicatesRemoved };
}

/**
 * Build app-owned rawData structure from API response.
 * This flattens the important fields we care about into a stable JSON shape.
 */
function buildRawData(raw: Record<string, any>) {
  return {
    movie_showTime: raw.movie_showTime ?? raw.movie_showTime ?? raw.movie_showtime ?? null,
    screen_name: raw.screen_name ?? raw.screenName ?? null,
    is_active: raw.is_active ?? raw.isActive ?? "Y",
    movie_ID: raw.movie_ID ?? raw.movie_ID ?? raw.movieId ?? raw.movie_id ?? null,
    movie_title: raw.movie_title ?? raw.movieName ?? null,
    movie_rating: raw.movie_rating ?? raw.rating ?? null,
    movie_length: raw.movie_length ?? raw.length ?? null,
    movie_cast_new: raw.movie_cast_new ?? null,
    image_url_1: raw.image_url_1 ?? null,
    image_url_2: raw.image_url_2 ?? null,
    image_url_3: raw.image_url_3 ?? null,
    movie_cast: raw.movie_cast ?? null,
    movie_format: raw.movie_format ?? null,
    cinema_name: raw.cinema_name ?? raw.cinemaName ?? null,
    cinema_id: raw.cinema_id ?? null,
    movie_genere: raw.movie_genere ?? raw.genre ?? null,
    movie_id: raw.movie_id ?? raw.movieId ?? null,
    HOFilmCode_id: raw.HOFilmCode_id ?? null,
    FilmNameUrl: raw.FilmNameUrl ?? null,
    movie_image: raw.movie_image ?? null,
    movie_poster_image: raw.movie_poster_image ?? null,
    movie_image_new: raw.movie_image_new ?? null,
  };
}

/**
 * Extract and map fields from Cinepolis API response to master schema
 */
function mapApiToMaster(
  rawData: Record<string, any>,
  externalKey: string,
  dataHash: string,
  jobRunId: string,
) {
  const movieShowTime =
    rawData.movie_showTime ?? rawData.movie_showtime ?? rawData.movie_show_time ?? null;

  return {
    externalKey,
    dataHash,
    // Movie identifiers
    movieId: rawData.movie_id ?? rawData.movieId ?? rawData.movie_ID ?? null,
    // Movie details
    movieName: rawData.movie_title ?? rawData.movieName ?? "Unknown",
    genre: rawData.movie_genere ?? rawData.genre ?? null,
    rating: rawData.movie_rating ?? rawData.rating ?? null,
    duration: rawData.movie_length ? String(rawData.movie_length) : null,
    movieFormat: rawData.movie_format ?? null,
    isActive: rawData.is_active ?? rawData.isActive ?? "Y",
    // Images
    posterUrl:
      rawData.movie_poster_image ?? rawData.movie_image ?? rawData.image_url_2 ?? null,
    // Cinema details
    cinemaId: rawData.cinema_id ? String(rawData.cinema_id) : null,
    cinemaName: rawData.cinema_name ?? rawData.cinemaName ?? null,
    // Show details
    screenName: rawData.screen_name ?? rawData.screenName ?? null,
    showDate: movieShowTime ? String(movieShowTime).split("T")[0] : null,
    showTime: movieShowTime ?? null,
    // Raw data and job tracking
    rawData: buildRawData(rawData),
    lastSyncJobId: jobRunId,
  };
}

/**
 * OPTIMIZED: Process a single batch - insert to sync table and process to master
 * Uses batch queries instead of individual queries per record
 */
async function processBatch(
  batch: Record<string, any>[],
  jobRunId: string,
  batchNumber: number
): Promise<BatchResult> {
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let failed = 0;

  try {
    // Prepare sync records with pre-computed keys and hashes
    const syncRecords = batch.map((show) => ({
      jobRunId,
      batchNumber,
      externalKey: generateExternalKey(show),
      dataHash: computeHash(show),
      rawData: show,
      status: SyncStatus.PENDING,
    }));

    // STEP 1: Bulk insert into Sync table (1 query)
    await prisma.syncShow.createMany({
      data: syncRecords,
    });

    // Get the inserted sync records to have their IDs
    const insertedSyncRecords = await prisma.syncShow.findMany({
      where: {
        jobRunId,
        batchNumber,
        status: SyncStatus.PENDING,
      },
    });

    //BATCH LOOKUP - Get all existing masters in ONE query
    const externalKeys = insertedSyncRecords.map(r => r.externalKey);
    const existingMasters = await prisma.masterShow.findMany({
      where: { externalKey: { in: externalKeys } },
      select: {
        externalKey: true,
        dataHash: true,
        rawData: true,
      },
    });

    // Create lookup map for O(1) access
    const masterMap = new Map(existingMasters.map(m => [m.externalKey, m]));

    // Categorize records in-memory
    const toInsert: typeof insertedSyncRecords = [];
    const toUpdate: typeof insertedSyncRecords = [];
    const toSkipIds: string[] = [];

    for (const syncRecord of insertedSyncRecords) {
      const existing = masterMap.get(syncRecord.externalKey);
      const existingHash = existing?.dataHash;
      
      if (existingHash === undefined) {
        // New record - needs INSERT
        toInsert.push(syncRecord);
      } else if (existingHash !== syncRecord.dataHash) {
        // Hash changed - needs UPDATE
        toUpdate.push(syncRecord);
      } else {
        // Same hash - SKIP
        toSkipIds.push(syncRecord.id);
        skipped++;
      }
    }

    // BATCH INSERT all new records (1 query)
    if (toInsert.length > 0) {
      const insertData = toInsert.map(syncRecord => {
        const rawData = syncRecord.rawData as Record<string, any>;
        return mapApiToMaster(rawData, syncRecord.externalKey, syncRecord.dataHash, jobRunId);
      });

      await prisma.masterShow.createMany({
        data: insertData,
      });
      inserted = toInsert.length;
    }

    // BATCH UPDATE using transaction
    if (toUpdate.length > 0) {
      const updateOperations = toUpdate.map(syncRecord => {
        const apiRaw = syncRecord.rawData as Record<string, any>;
        const mapped = mapApiToMaster(apiRaw, syncRecord.externalKey, syncRecord.dataHash, jobRunId);
        const existing = masterMap.get(syncRecord.externalKey);

        const mergedRaw = existing?.rawData
          ? { ...buildRawData(apiRaw), ...(existing.rawData as Record<string, any>) }
          : mapped.rawData;

        return prisma.masterShow.update({
          where: { externalKey: syncRecord.externalKey },
          data: {
            // Always update hash and last sync id
            dataHash: mapped.dataHash,
            lastSyncJobId: mapped.lastSyncJobId,
            // Preserve user edits in scalar columns by not overwriting them here
            // Only refresh rawData with merged view
            rawData: mergedRaw,
          },
        });
      });

      await prisma.$transaction(updateOperations);
      updated = toUpdate.length;
    }

    // BATCH UPDATE sync statuses (1 query instead of N)
    await prisma.syncShow.updateMany({
      where: {
        jobRunId,
        batchNumber,
        status: SyncStatus.PENDING,
      },
      data: {
        status: SyncStatus.PROCESSED,
        processedAt: new Date(),
      },
    });

    console.log(`  [DONE] Batch ${batchNumber}: ${inserted} inserted, ${updated} updated, ${skipped} skipped`);

  } catch (error) {
    // Mark all pending records in this batch as failed
    failed = batch.length;
    
    await prisma.syncShow.updateMany({
      where: {
        jobRunId,
        batchNumber,
        status: SyncStatus.PENDING,
      },
      data: {
        status: SyncStatus.FAILED,
        errorMessage: error instanceof Error ? error.message : "Unknown error",
        processedAt: new Date(),
      },
    });
    
    console.error(`  [FAILED] Batch ${batchNumber}:`, error);
  }

  return { inserted, updated, skipped, failed };
}


export async function syncShows(allShows: Record<string, any>[]): Promise<SyncResult> {
  const startTime = Date.now();

  // Determine show date for this payload (assumes all shows are for the same day)
  const showWithDate = allShows.find((s) => s.movie_showTime);
  const incomingShowDate = showWithDate
    ? String(showWithDate.movie_showTime).split("T")[0]
    : null;

  if (incomingShowDate) {
    const latestExisting = await prisma.masterShow.findFirst({
      where: { showDate: { not: null } },
      orderBy: { showDate: "asc" },
      select: { showDate: true },
    });

    if (latestExisting?.showDate && latestExisting.showDate !== incomingShowDate) {
      await prisma.masterShow.deleteMany({});
    }
  }
  
  // STEP 1: Deduplicate incoming data by externalKey
  // Cinepolis API may return duplicate shows
  const { uniqueShows, duplicatesRemoved } = deduplicateShows(allShows);
  
  // Create a new job run
  const jobRun = await prisma.jobRun.create({
    data: {
      totalReceived: allShows.length,
    },
  });

  const jobRunId = jobRun.id;
  console.log(`\n[START] Sync job: ${jobRunId}`);
  console.log(`[INFO] Total shows received: ${allShows.length}`);
  if (duplicatesRemoved > 0) {
    console.log(`[INFO] Duplicates removed: ${duplicatesRemoved} (processing ${uniqueShows.length} unique shows)`);
  }

  let totalInserted = 0;
  let totalUpdated = 0;
  let totalSkipped = 0;
  let totalFailed = 0;

  try {
    // Chunk the deduplicated data into batches
    const chunks = chunkArray(uniqueShows, CHUNK_SIZE);
    console.log(`[INFO] Split into ${chunks.length} chunks of ${CHUNK_SIZE}`);
    console.log(`[INFO] Processing with concurrency limit of ${CONCURRENCY_LIMIT}`);

    // OPTIMIZATION 7: Process batches in PARALLEL with concurrency limit
    for (let i = 0; i < chunks.length; i += CONCURRENCY_LIMIT) {
      const currentBatches = chunks.slice(i, i + CONCURRENCY_LIMIT);
      const batchStartIndex = i;
      
      console.log(`\n[PARALLEL] Processing batches ${batchStartIndex + 1} to ${Math.min(batchStartIndex + CONCURRENCY_LIMIT, chunks.length)}...`);

      // Process up to CONCURRENCY_LIMIT batches in parallel
      const batchPromises = currentBatches.map((chunk, idx) => 
        processBatch(chunk, jobRunId, batchStartIndex + idx + 1)
      );

      const results = await Promise.all(batchPromises);

      // Aggregate results
      for (const result of results) {
        totalInserted += result.inserted;
        totalUpdated += result.updated;
        totalSkipped += result.skipped;
        totalFailed += result.failed;
      }
    }

    // Update job run with final stats
    await prisma.jobRun.update({
      where: { id: jobRunId },
      data: {
        status: "COMPLETED",
        inserted: totalInserted,
        updated: totalUpdated,
        skipped: totalSkipped,
        failed: totalFailed,
        completedAt: new Date(),
      },
    });

    // Add duplicates removed to skipped count
    totalSkipped += duplicatesRemoved;

    const duration = ((Date.now() - startTime) / 1000).toFixed(2);
    console.log(`\n[COMPLETE] Sync job: ${jobRunId}`);
    console.log(`[STATS] Final: ${totalInserted} inserted, ${totalUpdated} updated, ${totalSkipped} skipped (${duplicatesRemoved} duplicates), ${totalFailed} failed`);
    console.log(`[PERF] Total time: ${duration}s\n`);

  } catch (error) {
    // Mark job as failed
    await prisma.jobRun.update({
      where: { id: jobRunId },
      data: {
        status: "FAILED",
        errorMessage: error instanceof Error ? error.message : "Unknown error",
        completedAt: new Date(),
      },
    });
    throw error;
  }

  return {
    jobRunId,
    totalReceived: allShows.length,
    inserted: totalInserted,
    updated: totalUpdated,
    skipped: totalSkipped,
    failed: totalFailed,
  };
}
