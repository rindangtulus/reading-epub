// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { BookDataCounts } from "../booksRepo";
import { RemoveBookDialog } from "./RemoveBookDialog";
import { askRemoveBook, getRemoveRequest, removalLines } from "./removeBook";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const none: BookDataCounts = {
  highlights: 0,
  notes: 0,
  bookmarks: 0,
  vocabContexts: 0,
  sessions: 0,
  sessionSeconds: 0,
  finishes: 0,
};

describe("removalLines", () => {
  it("lists only what the book has", () => {
    expect(removalLines(none)).toEqual([]);
    expect(removalLines({ ...none, bookmarks: 2 })).toEqual(["2 bookmark"]);
  });

  it("names everything that goes with the book, with notes inside the highlight count", () => {
    expect(
      removalLines({
        highlights: 1200,
        notes: 3,
        bookmarks: 2,
        vocabContexts: 5,
        sessions: 8,
        sessionSeconds: 3 * 3600 + 20 * 60,
        finishes: 2,
      }),
    ).toEqual([
      "1.200 highlight (3 dengan catatan)",
      "2 bookmark",
      "5 konteks Vocab (katanya tetap ada di Vocab)",
      "8 sesi baca (3 j 20 m)",
      "2 kali tamat (Statistik)",
    ]);
    expect(removalLines({ ...none, highlights: 4 })).toEqual(["4 highlight"]);
  });
});

describe("askRemoveBook", () => {
  const book = { id: 1, title: "Buku", author: null, file_path: "C:/b.epub" };
  it("resolves with the choice and clears the request", async () => {
    const answer = askRemoveBook({ book, counts: none });
    expect(getRemoveRequest()?.book).toBe(book);
    getRemoveRequest()?.resolve(true);
    await expect(answer).resolves.toBe(true);
    expect(getRemoveRequest()).toBeNull();
  });
  it("a second request cancels the first", async () => {
    const first = askRemoveBook({ book, counts: none });
    const second = askRemoveBook({ book: { ...book, id: 2 }, counts: none });
    await expect(first).resolves.toBe(false);
    expect(getRemoveRequest()?.book.id).toBe(2);
    getRemoveRequest()?.resolve(false);
    await expect(second).resolves.toBe(false);
  });
});

describe("RemoveBookDialog", () => {
  let host: HTMLDivElement;
  let root: Root;
  beforeEach(() => {
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
  });

  const book = { id: 7, title: "Laut Bercerita", author: "Leila", file_path: "C:\\Buku\\laut.epub" };
  const buttons = () => [...host.querySelectorAll("button")].map((b) => b.textContent);
  const button = (label: string) => [...host.querySelectorAll("button")].find((b) => b.textContent === label)!;

  function render(
    counts: BookDataCounts | null,
    exportHighlights = vi.fn(async (): Promise<string | null> => "C:\\ekspor\\laut.md"),
  ) {
    const onDone = vi.fn();
    act(() => root.render(<RemoveBookDialog book={book} counts={counts} exportHighlights={exportHighlights} onDone={onDone} />));
    return { onDone, exportHighlights };
  }

  it("lists what goes, keeps the EPUB path, and has the focus on Batal (Enter doesn't remove)", () => {
    const { onDone } = render({ ...none, highlights: 3, notes: 1, sessions: 2, sessionSeconds: 600 });
    const text = host.textContent ?? "";
    expect(text).toContain("“Laut Bercerita” akan dihapus dari Library beserta cover-nya.");
    expect(text).toContain("Ikut terhapus dan tidak bisa dikembalikan:");
    expect([...host.querySelectorAll("li")].map((li) => li.textContent)).toEqual([
      "3 highlight (1 dengan catatan)",
      "2 sesi baca (10 m)",
    ]);
    expect(text).toContain("C:\\Buku\\laut.epub");
    expect(buttons()).toEqual(["Ekspor highlight dulu", "Batal", "Hapus"]);
    expect(document.activeElement).toBe(button("Batal"));
    act(() => button("Batal").click());
    expect(onDone).toHaveBeenCalledWith(false);
  });

  it("Hapus removes", () => {
    const { onDone } = render(none);
    act(() => button("Hapus").click());
    expect(onDone).toHaveBeenCalledWith(true);
  });

  it("no highlights: no export button and no list", () => {
    render(none);
    expect(buttons()).toEqual(["Batal", "Hapus"]);
    expect(host.querySelector("ul")).toBeNull();
  });

  it("'Ekspor highlight dulu' exports, says where, then only Batal and Hapus remain", async () => {
    const { exportHighlights, onDone } = render({ ...none, highlights: 2 });
    await act(async () => button("Ekspor highlight dulu").click());
    expect(exportHighlights).toHaveBeenCalledOnce();
    expect(host.textContent).toContain("Highlight sudah diekspor ke: C:\\ekspor\\laut.md");
    expect(buttons()).toEqual(["Batal", "Hapus"]);
    expect(document.activeElement).toBe(button("Batal"));
    expect(onDone).not.toHaveBeenCalled();
  });

  it("a cancelled export changes nothing; a failed one says why and can be tried again", async () => {
    const exportHighlights = vi.fn(async (): Promise<string | null> => null);
    render({ ...none, highlights: 2 }, exportHighlights);
    await act(async () => button("Ekspor highlight dulu").click());
    expect(buttons()).toEqual(["Ekspor highlight dulu", "Batal", "Hapus"]);

    vi.spyOn(console, "error").mockImplementation(() => {});
    exportHighlights.mockRejectedValueOnce("Disk penuh");
    await act(async () => button("Ekspor highlight dulu").click());
    expect(host.querySelector("[role=alert]")?.textContent).toBe("Disk penuh");
    expect(buttons()).toEqual(["Ekspor highlight dulu", "Batal", "Hapus"]);
    vi.restoreAllMocks();
  });

  it("counts that couldn't be read: says in general what goes", () => {
    render(null);
    expect(host.textContent).toContain("Highlight, catatan, bookmark, konteks Vocab, sesi baca, dan riwayat tamat");
  });
});
