import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { primaryButton } from "../buttons";
import { NAME_MAX_LENGTH, type Collection, type CollectionIndex } from "./collections";

interface CollectionPickerProps {
  bookId: number;
  collections: readonly Collection[];
  index: CollectionIndex;
  onToggle(collectionId: number, member: boolean): void;
  /** "Koleksi baru…": resolves to the new collection, or why the name can't be used. */
  onCreate(name: string): Promise<Collection | string>;
  onClose(): void;
}

/**
 * Detail Buku → ⋯ → "Tambah ke koleksi" (CLAUDE.md "Library" > Koleksi): every collection with
 * a check box (a book can be in many; each tick is saved at once), and "Koleksi baru…", which
 * puts the book in the new collection. Esc or a click outside closes it.
 */
export function CollectionPicker({ bookId, collections, index, onToggle, onCreate, onClose }: CollectionPickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [creating, setCreating] = useState(collections.length === 0);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Back from typing a name: focus "Koleksi baru…" (the form it replaced is gone).
  const newButton = useRef<HTMLButtonElement>(null);
  const wasCreating = useRef(creating);
  useEffect(() => {
    if (wasCreating.current && !creating) newButton.current?.focus();
    wasCreating.current = creating;
  }, [creating]);

  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // Once when it opens: focus the first box, then watch for clicks outside.
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>("input")?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) closeRef.current();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
  }, []);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Escape") return;
    e.preventDefault(); // keep Detail Buku open
    e.stopPropagation();
    if (creating && collections.length) setCreating(false);
    else onClose();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = await onCreate(name);
    if (typeof result === "string") {
      setError(result);
      return;
    }
    onToggle(result.id, true);
    setName("");
    setError(null);
    setCreating(false);
  };

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Tambah ke koleksi"
      onKeyDown={onKeyDown}
      className="absolute top-11 right-0 z-10 flex w-72 flex-col gap-1 rounded-lg border border-line bg-app p-2 shadow-xl"
    >
      <p className="px-2 pt-1 pb-1 text-caption font-semibold tracking-wide text-muted uppercase">Tambah ke koleksi</p>
      {collections.length > 0 && (
        <ul className="max-h-60 overflow-y-auto">
          {collections.map((c) => {
            const checked = index.get(c.id)?.has(bookId) ?? false;
            return (
              <li key={c.id}>
                <label className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-body hover:bg-panel">
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => onToggle(c.id, e.target.checked)}
                    className="size-4 accent-[var(--color-accent)]"
                  />
                  <span className="min-w-0 flex-1 truncate">{c.name}</span>
                </label>
              </li>
            );
          })}
        </ul>
      )}
      {creating ? (
        <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-1 border-t border-line px-1 pt-2">
          <div className="flex gap-2">
            <input
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError(null);
              }}
              autoFocus
              aria-label="Nama koleksi baru"
              placeholder="Nama koleksi baru"
              maxLength={NAME_MAX_LENGTH + 20}
              autoComplete="off"
              aria-invalid={!!error}
              className="h-8 min-w-0 flex-1 rounded-md border border-line bg-app px-2 text-body focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-accent"
            />
            <button type="submit" className={`${primaryButton} py-1`} disabled={!name.trim()}>
              Buat
            </button>
          </div>
          {error && (
            <p role="alert" className="text-secondary text-red-600">
              {error}
            </p>
          )}
        </form>
      ) : (
        <button
          ref={newButton}
          type="button"
          onClick={() => setCreating(true)}
          className="rounded-md border-t border-line px-2 py-1.5 text-left text-body hover:bg-panel focus-visible:outline-2 focus-visible:outline-accent"
        >
          Koleksi baru…
        </button>
      )}
    </div>
  );
}
