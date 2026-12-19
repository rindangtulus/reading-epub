import { describe, expect, it } from "vitest";
import { importErrorMessage } from "./errors";

const named = (name: string, message: string) => Object.assign(new Error(message), { name });

describe("importErrorMessage", () => {
  it("explains common failures in plain language", () => {
    expect(importErrorMessage(named("UnsupportedTypeError", "File type not supported"))).toBe(
      "Bukan file EPUB yang valid, atau file rusak.",
    );
    expect(importErrorMessage(new Error("End of central directory not found"))).toBe(
      "Bukan file EPUB yang valid, atau file rusak.",
    );
    expect(importErrorMessage("forbidden path: C:\\x.epub, maybe it is not allowed on the scope")).toBe(
      "Tidak ada izin membaca file ini. Pilih ulang lewat Impor file.",
    );
    expect(importErrorMessage("failed to open file: The system cannot find the file specified. (os error 2)")).toBe(
      "File tidak ditemukan.",
    );
    expect(importErrorMessage(new Error("UNIQUE constraint failed: books.file_path"))).toMatch(/isinya berubah/);
    expect(importErrorMessage(new Error("lain"))).toBe("lain");
  });
});
