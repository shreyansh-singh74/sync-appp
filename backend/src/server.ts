import express from "express";
import cors from "cors";
import multer from "multer";
import path from "path";
import fs from "fs/promises";
import cron from "node-cron";
import { syncShows } from "./services/syncService";
import { prisma } from "./lib/prisma";
import { compressUnprocessedImagesBatch } from "./cron/compressUnprocessedImages";
import { cleanupOldSyncData } from "./cron/cleanupOldSyncData";

const app = express();

const UPLOAD_ROOT =
  process.env.UPLOAD_ROOT ||
  path.resolve(__dirname, "../uploads/master-images");

const upload = multer({
  storage: multer.diskStorage({
    destination: async (_req, _file, cb) => {
      try {
        await fs.mkdir(UPLOAD_ROOT, { recursive: true });
        cb(null, UPLOAD_ROOT);
      } catch (err) {
        cb(err as Error, UPLOAD_ROOT);
      }
    },
    filename: (_req, file, cb) => {
      const timestamp = Date.now();
      const safeOriginal = file.originalname.replace(/\s+/g, "_");
      cb(null, `${timestamp}-${safeOriginal}`);
    },
  }),
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      cb(new Error("Only image uploads are allowed"));
      return;
    }
    cb(null, true);
  },
});

// Simple auth token (in production, use env variable)
const SYNC_AUTH_TOKEN =
  process.env.SYNC_AUTH_TOKEN || "cinepolis-sync-secret-2026";

// Middleware
app.use(
  cors({
    origin: [
      "http://localhost:5173",
    ],
    credentials: true,
  }),
);
app.use(express.json({ limit: "50mb" }));
app.use("/uploads", express.static(UPLOAD_ROOT));

// Auth middleware for internal endpoints
function requireAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  const authHeader = req.headers.authorization;

  if (!authHeader || authHeader !== `Bearer ${SYNC_AUTH_TOKEN}`) {
    res.status(401).json({
      success: false,
      error: "Unauthorized: Invalid or missing auth token",
    });
    return;
  }

  next();
}

// Health check
app.get("/", (req, res) => {
  res.json({
    status: "ok",
    message: "Cinepolis Sync Backend",
    endpoints: {
      syncShows: "POST /internal/sync-shows (requires auth)",
      syncStatus: "GET /api/sync-status",
      jobHistory: "GET /api/jobs",
    },
  });
});

/**
 * STEP 2-3: Receive and validate data from frontend
 * POST /internal/sync-shows
 * Body: { jobRunId?: string, allShows: [...] }
 * Headers: Authorization: Bearer <token>
 */
app.post("/internal/sync-shows", requireAuth, async (req, res) => {
  try {
    const { allShows } = req.body;

    // STEP 3: Validate incoming payload
    if (!allShows) {
      res.status(400).json({
        success: false,
        error: "Invalid request: 'allShows' field is required",
      });
      return;
    }

    if (!Array.isArray(allShows)) {
      res.status(400).json({
        success: false,
        error: "Invalid request: 'allShows' must be an array",
      });
      return;
    }

    if (allShows.length === 0) {
      res.status(400).json({
        success: false,
        error: "Invalid request: 'allShows' array is empty",
      });
      return;
    }

    console.log(
      `\n[REQUEST] Received sync request with ${allShows.length} shows`,
    );

    // STEP 4-7: Process through sync service
    const result = await syncShows(allShows);

    // STEP 8: Return job completion stats
    res.json({
      success: true,
      message: "Sync completed successfully",
      jobRunId: result.jobRunId,
      stats: {
        totalReceived: result.totalReceived,
        inserted: result.inserted,
        updated: result.updated,
        skipped: result.skipped,
        failed: result.failed,
      },
      timestamp: new Date().toISOString(),
    });
  } catch (error) {
    console.error("[ERROR] Sync error:", error);
    res.status(500).json({
      success: false,
      error: error instanceof Error ? error.message : "Sync failed",
    });
  }
});

app.post(
  "/api/master",
  upload.single("image"),
  async (req: express.Request, res: express.Response) => {
    try {
      const {
        title,
        genre,
        rating,
        duration,
        cinemaName,
        screenName,
        showDate,
        showTime,
      } = req.body;

      if (!title) {
        res.status(400).json({ error: "Field 'title' is required" });
        return;
      }

      if (!req.file) {
        res.status(400).json({ error: "Image file is required" });
        return;
      }

      const originalImagePath = req.file.path;
      const posterUrl = `/uploads/${path.basename(originalImagePath)}`;

      const externalKey = `manual-${Date.now()}-${Math.random()
        .toString(36)
        .slice(2, 8)}`;

      const dataHash = externalKey;

      let showTimeISO = null;
      if (showDate && showTime) {
        const [hours, minutes] = showTime.split(":");
        const dateObj = new Date(`${showDate}T${hours}:${minutes}:00.000Z`);
        showTimeISO = dateObj.toISOString();
      } else if (showDate) {
        const dateObj = new Date(`${showDate}T00:00:00.000Z`);
        showTimeISO = dateObj.toISOString();
      }

      const created = await prisma.masterShow.create({
        data: {
          externalKey,
          dataHash,
          movieName: title,
          genre: genre || null,
          rating: rating || null,
          duration: duration || null,
          cinemaName: cinemaName || null,
          screenName: screenName || null,
          showDate: showDate || null,
          showTime: showTimeISO,
          posterUrl,
          imageCompressionStatus: "PENDING",
          rawData: {
            source: "manual",
            title,
            genre,
            rating,
            duration,
            cinemaName,
            screenName,
            showDate,
            showTime: showTimeISO,
          },
        },
      });

      res.status(201).json(created);
    } catch (error) {
      res.status(500).json({
        error: error instanceof Error ? error.message : "Failed to create master entry",
      });
    }
  },
);

// Get sync status and recent job
app.get("/api/sync-status", async (req, res) => {
  try {
    const lastJob = await prisma.jobRun.findFirst({
      orderBy: { startedAt: "desc" },
    });

    const masterCount = await prisma.masterShow.count();

    res.json({
      status: "ready",
      lastSync: lastJob
        ? {
            jobRunId: lastJob.id,
            status: lastJob.status,
            startedAt: lastJob.startedAt,
            completedAt: lastJob.completedAt,
            stats: {
              totalReceived: lastJob.totalReceived,
              inserted: lastJob.inserted,
              updated: lastJob.updated,
              skipped: lastJob.skipped,
              failed: lastJob.failed,
            },
          }
        : null,
      masterTableCount: masterCount,
    });
  } catch (error) {
    res.status(500).json({
      status: "error",
      error: error instanceof Error ? error.message : "Failed to get status",
    });
  }
});

// Get job history
app.get("/api/jobs", async (req, res) => {
  try {
    const jobs = await prisma.jobRun.findMany({
      orderBy: { startedAt: "desc" },
      take: 10,
    });

    res.json({ jobs });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to get jobs",
    });
  }
});

/**
 * Get master shows with filtering and pagination
 *
 * Query Parameters:
 * - movie: Filter by movie name (case-insensitive partial match)
 * - startDate: Filter shows from this date (YYYY-MM-DD)
 * - endDate: Filter shows until this date (YYYY-MM-DD)
 * - hideOld: Hide shows that have already ended (default: true)
 * - page: Page number (default: 1)
 * - limit: Items per page (default: 20, max: 100)
 */
app.get("/api/shows", async (req, res) => {
  try {
    // Pagination parameters
    const page = parseInt(req.query.page as string) || 1;
    const limit = Math.min(parseInt(req.query.limit as string) || 20, 100);
    const skip = (page - 1) * limit;

    // Filter parameters
    const movie = req.query.movie as string | undefined;
    const startDate = req.query.startDate as string | undefined;
    const endDate = req.query.endDate as string | undefined;
    const hideOld = req.query.hideOld !== "false"; // Default: true

    // Build where clause for Prisma
    // Note: SQLite's LIKE is case-insensitive by default for ASCII
    const where: {
      movieName?: { contains: string };
      showDate?: { gte?: string; lte?: string };
    } = {};

    // Movie name filter (partial match - SQLite LIKE is case-insensitive)
    if (movie) {
      where.movieName = { contains: movie };
    }

    // Date range filter
    if (startDate || endDate) {
      where.showDate = {};
      if (startDate) where.showDate.gte = startDate;
      if (endDate) where.showDate.lte = endDate;
    }

    // Fetch shows from database
    const [dbShows, totalBeforeOldFilter] = await Promise.all([
      prisma.masterShow.findMany({
        where,
        orderBy: [{ showDate: "asc" }, { showTime: "asc" }],
        select: {
          id: true,
          movieName: true,
          genre: true,
          rating: true,
          duration: true,
          cinemaName: true,
          screenName: true,
          showDate: true,
          showTime: true,
          posterUrl: true,
          updatedAt: true,
        },
      }),
      prisma.masterShow.count({ where }),
    ]);

    // Sort by date and time properly (handles ISO timestamps and HH:MM formats)
    dbShows.sort((a, b) => {
      // First sort by date
      if (a.showDate !== b.showDate) {
        return (a.showDate || "").localeCompare(b.showDate || "");
      }
      
      // Then sort by time
      const timeA = a.showTime || "";
      const timeB = b.showTime || "";
      
      // Extract time portion for comparison
      let timeAStr = timeA;
      let timeBStr = timeB;
      
      // If ISO format (contains 'T'), extract time part
      if (timeA.includes("T")) {
        const match = timeA.match(/T(\d{2}):(\d{2})/);
        if (match) timeAStr = `${match[1]}:${match[2]}`;
      }
      if (timeB.includes("T")) {
        const match = timeB.match(/T(\d{2}):(\d{2})/);
        if (match) timeBStr = `${match[1]}:${match[2]}`;
      }
      
      return timeAStr.localeCompare(timeBStr);
    });

    let filteredShows = dbShows;

    if (hideOld) {
      const now = new Date();
      const currentDateStr = now.toISOString().slice(0, 10); // YYYY-MM-DD
      const currentTimeStr = now.toTimeString().slice(0, 5); // HH:MM

      filteredShows = dbShows.filter((show) => {
        const showDateStr = show.showDate || null;
        if (!showDateStr) return true;

        // Extract HH:MM from showTime, handling both ISO and plain time strings
        const rawTime = show.showTime || "";
        let timeHHMM: string | null = null;

        let match = rawTime.match(/T(\d{2}):(\d{2})/);
        if (match) {
          timeHHMM = `${match[1]}:${match[2]}`;
        } else {
          match = rawTime.match(/^(\d{2}):(\d{2})/);
          if (match) {
            timeHHMM = `${match[1]}:${match[2]}`;
          }
        }

        if (!timeHHMM) return true;

        // If show date is before today, it's finished
        if (showDateStr < currentDateStr) {
          return false;
        }

        // If show date is after today, it's upcoming
        if (showDateStr > currentDateStr) {
          return true;
        }

        // Same date: hide shows whose start time is <= current time
        return timeHHMM > currentTimeStr;
      });
    }

    // Apply pagination to sorted/filtered results
    const total = filteredShows.length;
    const paginatedShows = filteredShows.slice(skip, skip + limit);

    res.json({
      shows: paginatedShows,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
      filters: {
        movie: movie || null,
        startDate: startDate || null,
        endDate: endDate || null,
        hideOld,
      },
    });
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to get shows",
    });
  }
});

// Get full master row including rawData for editing
app.get("/api/master/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const master = await prisma.masterShow.findUnique({
      where: { id },
    });

    if (!master) {
      res.status(404).json({ error: "Master show not found" });
      return;
    }

    res.json(master);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to get master show",
    });
  }
});

// Update master row (scalar fields + rawData)
app.put("/api/master/:id", async (req, res) => {
  try {
    const { id } = req.params;
    const {
      movieName,
      genre,
      rating,
      duration,
      cinemaName,
      screenName,
      showDate,
      showTime,
      isActive,
      movieFormat,
      rawData,
    } = req.body;

    const data: any = {};

    if (typeof movieName === "string") data.movieName = movieName;
    if (typeof genre === "string" || genre === null) data.genre = genre;
    if (typeof rating === "string" || rating === null) data.rating = rating;
    if (typeof duration === "string" || duration === null) data.duration = duration;
    if (typeof cinemaName === "string" || cinemaName === null) data.cinemaName = cinemaName;
    if (typeof screenName === "string" || screenName === null) data.screenName = screenName;
    if (typeof showDate === "string" || showDate === null) data.showDate = showDate;
    if (typeof showTime === "string" || showTime === null) data.showTime = showTime;
    if (typeof isActive === "string" || isActive === null) data.isActive = isActive;
    if (typeof movieFormat === "string" || movieFormat === null) data.movieFormat = movieFormat;

    if (rawData !== undefined) {
      if (rawData === null || typeof rawData === "object") {
        data.rawData = rawData;
      } else {
        res.status(400).json({ error: "rawData must be an object or null" });
        return;
      }
    }

    const updated = await prisma.masterShow.update({
      where: { id },
      data,
    });

    res.json(updated);
  } catch (error) {
    res.status(500).json({
      error: error instanceof Error ? error.message : "Failed to update master show",
    });
  }
});

const PORT = process.env.PORT || 8000;

cron.schedule("*/10 * * * *", async () => {
  try {
    await compressUnprocessedImagesBatch();
  } catch {
  }
});

cron.schedule("0 3 * * *", async () => {
  try {
    await cleanupOldSyncData(2);
  } catch {
  }
});

app.listen(PORT, () => {
  console.log(`\nBackend server running at http://localhost:${PORT}`);
  console.log(`Endpoints:`);
  console.log(`   POST /internal/sync-shows - Receive data from frontend`);
  console.log(`   GET  /api/sync-status     - Check sync status`);
  console.log(`   GET  /api/jobs            - View job history`);
  console.log(`   GET  /api/shows           - View master shows`);
  console.log(`   POST /api/master          - Create master entry with image upload\n`);
});
