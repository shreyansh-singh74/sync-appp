-- AlterTable
ALTER TABLE "MasterShow" ADD COLUMN "imageCompressionStatus" TEXT NOT NULL DEFAULT 'NOT_APPLICABLE';
ALTER TABLE "MasterShow" ADD COLUMN "originalImagePath" TEXT;
ALTER TABLE "MasterShow" ADD COLUMN "compressedImageUrl" TEXT;

-- CreateIndex
CREATE INDEX "MasterShow_imageCompressionStatus_idx" ON "MasterShow"("imageCompressionStatus");
