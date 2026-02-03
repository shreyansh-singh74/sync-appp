import crypto from "crypto";

/**
 * Fields that are meaningful for change detection
 * Excludes volatile fields like image URLs that might change without real data changes
 */
const MEANINGFUL_FIELDS = [
  "movie_showTime",
  "screen_name",
  "is_active",
  "movie_ID",
  "movie_title",
  "movie_rating",
  "movie_length",
  "movie_cast",
  "movie_cast_new",
  "movie_format",
  "cinema_name",
  "cinema_id",
  "movie_genere",
  "movie_id",
  "HOFilmCode_id",
];

/**
 * Compute a SHA-256 hash of meaningful fields only
 * Used for change detection between sync runs
 * Excludes image URLs which can change without real data changes
 */
export function computeHash(data: Record<string, any>): string {
  // Only include meaningful fields for hashing
  const meaningfulData: Record<string, any> = {};
  
  for (const field of MEANINGFUL_FIELDS) {
    if (data[field] !== undefined) {
      meaningfulData[field] = data[field];
    }
  }
  
  // Sort keys to ensure consistent hashing regardless of property order
  const sortedData = JSON.stringify(meaningfulData, Object.keys(meaningfulData).sort());
  return crypto.createHash("sha256").update(sortedData).digest("hex");
}

/**
 * Generate a unique external key for a show
 * 
 * Unique identity is based on:
 * - movie_id: The movie identifier
 * - cinema_id: The cinema/theater identifier
 * - screen_name: Which screen in the cinema
 * - movie_showTime: The specific showtime
 * 
 * This combination uniquely identifies a SHOW (not just a movie)
 */
export function generateExternalKey(show: Record<string, any>): string {
  // Extract fields from Cinépolis API response
  const movieId = show.movie_id ?? show.movieId ?? show.movie_ID ?? "";
  const cinemaId = show.cinema_id ?? show.cinemaId ?? "";
  const screenName = show.screen_name ?? show.screenName ?? "";
  const showTime = show.movie_showTime ?? show.showTime ?? show.show_time ?? "";
  
  // Normalize screenName (remove spaces, lowercase)
  const normalizedScreen = String(screenName).replace(/\s+/g, "_").toLowerCase();
  
  // Normalize showTime (just keep the timestamp if it's a date string)
  const normalizedShowTime = String(showTime).replace(/[^0-9T:\-Z.]/g, "");
  
  const parts = [
    String(movieId),
    String(cinemaId),
    normalizedScreen,
    normalizedShowTime,
  ].filter(Boolean);

  // If we don't have enough parts for a meaningful key, use a hash fallback
  if (parts.length < 3) {
    console.warn("[WARN] Insufficient fields for external key, using hash fallback:", show);
    return `show_${computeHash(show).substring(0, 16)}`;
  }

  return parts.join("_");
}
