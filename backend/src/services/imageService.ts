import sharp from "sharp";
import fs from "fs/promises";
import path from "path";

const UPLOAD_ROOT =
  process.env.UPLOAD_ROOT ||
  path.resolve(__dirname, "../../uploads/master-images");

async function ensureUploadDir() {
  await fs.mkdir(UPLOAD_ROOT, { recursive: true });
}

export async function compressImage(
  sourcePath: string,
  options?: { quality?: number; maxWidth?: number },
) {
  const quality = options?.quality ?? 80;
  const maxWidth = options?.maxWidth ?? 1200;

  await ensureUploadDir();

  const ext = path.extname(sourcePath) || ".jpg";
  const base = path.basename(sourcePath, ext);
  const targetPath = path.join(UPLOAD_ROOT, `${base}-compressed.jpg`);

  const metadata = await sharp(sourcePath).metadata();

  const width = metadata.width && metadata.width > maxWidth ? maxWidth : undefined;

  await sharp(sourcePath)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toFile(targetPath);

  return targetPath;
}

export async function compressImageInPlace(
  imagePath: string,
  options?: { quality?: number; maxWidth?: number },
) {
  const quality = options?.quality ?? 80;
  const maxWidth = options?.maxWidth ?? 1200;

  const metadata = await sharp(imagePath).metadata();

  const width = metadata.width && metadata.width > maxWidth ? maxWidth : undefined;

  await sharp(imagePath)
    .rotate()
    .resize({ width, withoutEnlargement: true })
    .jpeg({ quality, mozjpeg: true })
    .toFile(imagePath);
}

