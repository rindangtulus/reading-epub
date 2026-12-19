export const errorMessage = (err: unknown): string =>
  err instanceof Error ? err.message : String(err);

/** Plain-language reason for a failed import (raw messages come from Rust, zip.js or foliate). */
export function importErrorMessage(err: unknown): string {
  const raw = errorMessage(err);
  const name = err instanceof Error ? err.name : "";
  if (/UNIQUE constraint failed: books\.file_path/i.test(raw))
    return "File di lokasi ini sudah ada di Library, tapi isinya berubah sejak diimpor.";
  if (name === "UnsupportedTypeError" || /not supported|not recognized|central directory|zip/i.test(raw))
    return "Bukan file EPUB yang valid, atau file rusak.";
  if (/forbidden path|not allowed on the scope/i.test(raw))
    return "Tidak ada izin membaca file ini. Pilih ulang lewat Impor file.";
  if (/os error 2\b|cannot find|not found|no such file/i.test(raw)) return "File tidak ditemukan.";
  return raw;
}
