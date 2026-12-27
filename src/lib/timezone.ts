export const APP_TIMEZONE = "Asia/Jakarta";

// Jakarta memakai offset tetap UTC+7 (tanpa DST).
const JAKARTA_OFFSET_MS = 7 * 60 * 60 * 1000;

/** Rentang [00:00, 24:00) hari ini menurut zona waktu Asia/Jakarta. */
export function jakartaDayRange(now = new Date()) {
  const shifted = new Date(now.getTime() + JAKARTA_OFFSET_MS);
  const startUtc =
    Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - JAKARTA_OFFSET_MS;
  return {
    start: new Date(startUtc),
    end: new Date(startUtc + 24 * 60 * 60 * 1000),
  };
}
