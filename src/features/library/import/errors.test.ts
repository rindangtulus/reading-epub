// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { EpubProblem } from "../../../lib/epubBook";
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

  it("EPUB problems read the same as in the Reader", () => {
    expect(importErrorMessage(new EpubProblem("empty"))).toBe("File ini kosong (0 byte), bukan EPUB yang bisa dibuka.");
    expect(importErrorMessage(new EpubProblem("drm"))).toBe("Buku ini dilindungi DRM dan tidak bisa dibuka di sini.");
    expect(importErrorMessage(new Error("Failed to load container file"))).toBe(
      "Bukan EPUB yang lengkap: file petunjuk isinya (META-INF/container.xml) tidak ada.",
    );
    expect(importErrorMessage(new Error("XML parsing error: OEBPS/content.opf\nerror"))).toBe(
      "EPUB rusak: daftar isi paketnya (file .opf) tidak bisa dibaca.",
    );
    // a folder named "zip" in the path is not a broken ZIP
    expect(importErrorMessage("failed to open file C:\\zip\\a.epub (os error 2)")).toBe("File tidak ditemukan.");
  });
});
