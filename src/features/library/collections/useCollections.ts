import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { confirm } from "@tauri-apps/plugin-dialog";
import { errorMessage } from "../import/errors";
import { applyShelfMove, planShelfMove } from "../shelfDrag";
import {
  cleanName,
  indexMemberships,
  nameProblem,
  nextPosition,
  orderedCollections,
  type Collection,
  type CollectionIndex,
  type Membership,
} from "./collections";
import {
  addToCollection,
  createCollection,
  deleteCollection,
  listCollections,
  listMemberships,
  removeFromCollection,
  renameCollection,
  saveCollectionMove,
  swapCollectionOrder,
} from "./collectionsRepo";
import { formatCount } from "../../../lib/format";

export interface CollectionsApi {
  /** In their order. */
  collections: Collection[];
  /** Per collection: its books and their positions on its own shelf. */
  index: CollectionIndex;
  loaded: boolean;
  /** Error from the last action. */
  notice: string | null;
  dismissNotice(): void;
  /** Resolves to the new collection, or to a message saying why the name can't be used. */
  create(name: string): Promise<Collection | string>;
  /** Resolves to null when renamed, else why not. */
  rename(id: number, name: string): Promise<string | null>;
  /** Asks first; the books stay in the Library. Resolves to true when removed. */
  remove(collection: Collection): Promise<boolean>;
  /** One place up (-1) or down (1) in the order. */
  move(id: number, step: -1 | 1): void;
  /** Puts the book in the collection (last on its shelf) or takes it out. */
  setMember(bookId: number, collectionId: number, member: boolean): void;
  /** Arranging a collection's shelf: as LibraryApi.moveOnShelf, in that collection's own order. */
  moveInCollection(collectionId: number, bookId: number, target: number): void;
  /** The book left the Library: its memberships went with it (cascade). */
  forgetBook(bookId: number): void;
}

export function useCollections(): CollectionsApi {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [cs, ms] = await Promise.all([listCollections(), listMemberships()]);
      setCollections(cs);
      setMemberships(ms);
    } catch (err) {
      console.error(err);
      setNotice(`Koleksi tidak bisa dimuat: ${errorMessage(err)}`);
    } finally {
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  /** Runs a write; on failure says so and loads the saved state again. */
  const guard = useCallback(
    async (what: string, write: () => Promise<void>): Promise<boolean> => {
      try {
        await write();
        return true;
      } catch (err) {
        console.error(err);
        setNotice(`${what}: ${errorMessage(err)}`);
        await reload();
        return false;
      }
    },
    [reload],
  );

  const ordered = useMemo(() => orderedCollections(collections), [collections]);
  const index = useMemo(() => indexMemberships(memberships), [memberships]);
  const latest = useRef({ ordered, index });
  latest.current = { ordered, index };

  const create = useCallback(
    async (name: string): Promise<Collection | string> => {
      const problem = nameProblem(name, latest.current.ordered);
      if (problem) return problem;
      try {
        const created = await createCollection(cleanName(name));
        setCollections((prev) => [...prev, created]);
        return created;
      } catch (err) {
        console.error(err);
        return `Koleksi tidak bisa dibuat: ${errorMessage(err)}`;
      }
    },
    [],
  );

  const rename = useCallback(async (id: number, name: string): Promise<string | null> => {
    const problem = nameProblem(name, latest.current.ordered, id);
    if (problem) return problem;
    const clean = cleanName(name);
    try {
      await renameCollection(id, clean);
    } catch (err) {
      console.error(err);
      return `Nama koleksi tidak bisa diganti: ${errorMessage(err)}`;
    }
    setCollections((prev) => prev.map((c) => (c.id === id ? { ...c, name: clean } : c)));
    return null;
  }, []);

  const remove = useCallback(
    async (collection: Collection): Promise<boolean> => {
      const count = latest.current.index.get(collection.id)?.size ?? 0;
      const ok = await confirm(
        `Koleksi “${collection.name}” akan dihapus.` +
          (count ? `\n\n${formatCount(count)} buku di dalamnya tidak ikut terhapus dan tetap ada di Library.` : ""),
        { title: "Hapus koleksi?", kind: "warning", okLabel: "Hapus", cancelLabel: "Batal" },
      );
      if (!ok) return false;
      if (!(await guard("Koleksi tidak bisa dihapus", () => deleteCollection(collection.id)))) return false;
      setCollections((prev) => prev.filter((c) => c.id !== collection.id));
      setMemberships((prev) => prev.filter((m) => m.collection_id !== collection.id));
      return true;
    },
    [guard],
  );

  const move = useCallback(
    (id: number, step: -1 | 1) => {
      const list = latest.current.ordered;
      const i = list.findIndex((c) => c.id === id);
      const other = list[i + step];
      if (i < 0 || !other) return;
      const a = list[i];
      setCollections((prev) =>
        prev.map((c) =>
          c.id === a.id ? { ...c, sort_order: other.sort_order } : c.id === other.id ? { ...c, sort_order: a.sort_order } : c,
        ),
      );
      void guard("Urutan koleksi tidak tersimpan", () => swapCollectionOrder(a, other));
    },
    [guard],
  );

  const setMember = useCallback(
    (bookId: number, collectionId: number, member: boolean) => {
      const books = latest.current.index.get(collectionId);
      if ((books?.has(bookId) ?? false) === member) return;
      if (member) {
        const position = nextPosition(books);
        setMemberships((prev) => [...prev, { book_id: bookId, collection_id: collectionId, position }]);
        void guard("Buku tidak bisa ditambahkan ke koleksi", () => addToCollection(bookId, collectionId, position));
      } else {
        setMemberships((prev) => prev.filter((m) => !(m.book_id === bookId && m.collection_id === collectionId)));
        void guard("Buku tidak bisa dikeluarkan dari koleksi", () => removeFromCollection(bookId, collectionId));
      }
    },
    [guard],
  );

  const moveInCollection = useCallback(
    (collectionId: number, bookId: number, target: number) => {
      const books = latest.current.index.get(collectionId);
      if (!books) return;
      const ordered = [...books]
        .map(([id, position]) => ({ id, shelf_order: position }))
        .sort((a, b) => a.shelf_order - b.shelf_order || a.id - b.id);
      const plan = planShelfMove(ordered, bookId, target);
      if (!plan) return;
      setMemberships((prev) => {
        const inCollection = prev
          .filter((m) => m.collection_id === collectionId)
          .map((m) => ({ id: m.book_id, shelf_order: m.position }));
        const moved = new Map(applyShelfMove(inCollection, plan).map((b) => [b.id, b.shelf_order]));
        return prev.map((m) =>
          m.collection_id === collectionId && moved.get(m.book_id) !== m.position
            ? { ...m, position: moved.get(m.book_id) ?? m.position }
            : m,
        );
      });
      void guard("Urutan rak koleksi tidak tersimpan", () => saveCollectionMove(collectionId, plan));
    },
    [guard],
  );

  const forgetBook = useCallback((bookId: number) => {
    setMemberships((prev) => (prev.some((m) => m.book_id === bookId) ? prev.filter((m) => m.book_id !== bookId) : prev));
  }, []);

  return {
    collections: ordered,
    index,
    loaded,
    notice,
    dismissNotice: () => setNotice(null),
    create,
    rename,
    remove,
    move,
    setMember,
    moveInCollection,
    forgetBook,
  };
}
