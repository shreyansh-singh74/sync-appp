-- Rename columns on MasterShow to API-style names and add new columns

PRAGMA foreign_keys=OFF;

ALTER TABLE "MasterShow" RENAME COLUMN "movieId" TO "movie_id";
ALTER TABLE "MasterShow" RENAME COLUMN "movieName" TO "movie_title";
ALTER TABLE "MasterShow" RENAME COLUMN "genre" TO "movie_genre";
ALTER TABLE "MasterShow" RENAME COLUMN "rating" TO "movie_rating";
ALTER TABLE "MasterShow" RENAME COLUMN "duration" TO "movie_length";
ALTER TABLE "MasterShow" RENAME COLUMN "cinemaId" TO "cinema_id";
ALTER TABLE "MasterShow" RENAME COLUMN "cinemaName" TO "cinema_name";
ALTER TABLE "MasterShow" RENAME COLUMN "screenName" TO "screen_name";
ALTER TABLE "MasterShow" RENAME COLUMN "showTime" TO "movie_showTime";
ALTER TABLE "MasterShow" RENAME COLUMN "rawData" TO "raw_data";
ALTER TABLE "MasterShow" RENAME COLUMN "updatedAt" TO "updated_at";

ALTER TABLE "MasterShow" ADD COLUMN "movie_format" TEXT;
ALTER TABLE "MasterShow" ADD COLUMN "is_active" TEXT;

PRAGMA foreign_keys=ON;

