import { prisma } from "../lib/prisma";
import { compressImage } from "../services/imageService";
import fs from "fs/promises";
import path from "path";

const UPLOAD_ROOT =
  process.env.UPLOAD_ROOT ||
  path.resolve(__dirname, "../../uploads/master-images");

export async function compressUnprocessedImagesBatch(limit = 20) {
  try {
    const pending = await prisma.masterShow.findMany({
      where: {
        imageCompressionStatus: "PENDING",
      },
      take: limit,
      select: {
        id: true,
        posterUrl: true,
      },
    });

    if (!pending.length) {
      return;
    }

    console.log(`[IMAGE CRON] Processing ${pending.length} pending images...`);

    for (const show of pending) {
      if (!show.posterUrl || !show.posterUrl.startsWith("/uploads/")) {
        await prisma.masterShow.update({
          where: { id: show.id },
          data: { imageCompressionStatus: "NOT_APPLICABLE" },
        });
        continue;
      }

      const filename = path.basename(show.posterUrl);
      const originalImagePath = path.join(UPLOAD_ROOT, filename);

      try {
        await fs.access(originalImagePath);
      } catch {
        console.log(`[IMAGE CRON] Original file not found: ${originalImagePath}`);
        await prisma.masterShow.update({
          where: { id: show.id },
          data: { imageCompressionStatus: "NOT_APPLICABLE" },
        });
        continue;
      }

      try {
        const compressedPath = await compressImage(originalImagePath);
        const compressedFilename = path.basename(compressedPath);
        const compressedImageUrl = `https://s3.mockImage.com/uploads/${compressedFilename}`;

        await prisma.masterShow.update({
          where: { id: show.id },
          data: {
            imageCompressionStatus: "DONE",
            posterUrl: compressedImageUrl,
          },
        });

        try {
          await fs.unlink(originalImagePath);
          console.log(`[IMAGE CRON] Deleted original: ${originalImagePath}`);
        } catch (error) {
          console.log(`[IMAGE CRON] Failed to delete original: ${originalImagePath}`, error);
        }

        console.log(`[IMAGE CRON] Compressed image for show ${show.id}: ${compressedImageUrl}`);
      } catch (error) {
        console.error(`[IMAGE CRON] Failed to compress image for show ${show.id}:`, error);
      }
    }
  } catch (error) {
    console.error("[IMAGE CRON] Batch processing error:", error);
  }
}