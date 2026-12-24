import { useLayoutEffect, useRef, useState, type FormEvent, type SyntheticEvent } from "react";
import { IconChevronDown, IconChevronUp, IconClose, IconTrash } from "../../../lib/icons";
import { primaryButton, secondaryButton } from "../buttons";
import type { CollectionsApi } from "./useCollections";
import { NAME_MAX_LENGTH, type Collection } from "./collections";

const count = new Intl.NumberFormat("id");

const input =
  "h-8 min-w-0 flex-1 rounded-md border border-line bg-app px-2 text-body " +
  "focus-visible:outline-2 focus-visible:-outline-offset-1 focus-visible:outline-accent";

const iconButton =
  "flex size-8 shrink-0 items-center justify-center rounded-md text-muted hover:bg-panel hover:text-ink " +
  "focus-visible:outline-2 focus-visible:outline-accent disabled:pointer-events-none disabled:opacity-35";

/**
 * "Kelola koleksi…" (CLAUDE.md "Library" > Koleksi): make, rename, reorder and delete collections.
 * Deleting asks first and never removes the books.
 */
export function ManageCollectionsDialog({ api, onClose }: { api: CollectionsApi; onClose(): void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [newName, setNewName] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: number; name: string; error: string | null } | null>(null);

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    return () => {
      dialog.close();
      if (returnFocus?.isConnected) returnFocus.focus();
    };
  }, []);

  const onCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    // Esc while renaming only cancels the rename.
    if (editing) setEditing(null);
    else onClose();
  };

  const submitNew = async (e: FormEvent) => {
    e.preventDefault();
    const result = await api.create(newName);
    if (typeof result === "string") setCreateError(result);
    else {
      setNewName("");
      setCreateError(null);
    }
  };

  const submitRename = async (e: FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    const problem = await api.rename(editing.id, editing.name);
    if (problem) setEditing({ ...editing, error: problem });
    else setEditing(null);
  };

  const { collections, index } = api;

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="manage-collections-title"
      onCancel={onCancel}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="m-auto max-h-[80vh] w-[min(92vw,32rem)] overflow-hidden rounded-xl bg-app p-0 text-ink shadow-2xl backdrop:bg-black/45"
    >
      <div className="flex max-h-[80vh] flex-col">
        <div className="flex items-center gap-2 border-b border-line px-5 py-3">
          <h2 id="manage-collections-title" className="flex-1 text-heading">
            Kelola koleksi
          </h2>
          <button type="button" onClick={onClose} aria-label="Tutup" title="Tutup (Esc)" className={iconButton}>
            <IconClose width={18} height={18} />
          </button>
        </div>

        <form onSubmit={(e) => void submitNew(e)} className="flex flex-col gap-1 border-b border-line px-5 py-3">
          <label htmlFor="new-collection-name" className="text-secondary text-muted">
            Koleksi baru
          </label>
          <div className="flex gap-2">
            <input
              id="new-collection-name"
              value={newName}
              onChange={(e) => {
                setNewName(e.target.value);
                setCreateError(null);
              }}
              maxLength={NAME_MAX_LENGTH + 20}
              placeholder="Nama koleksi"
              autoComplete="off"
              className={input}
              aria-invalid={!!createError}
              aria-describedby={createError ? "new-collection-error" : undefined}
            />
            <button type="submit" className={primaryButton} disabled={!newName.trim()}>
              Buat
            </button>
          </div>
          {createError && (
            <p id="new-collection-error" role="alert" className="text-secondary text-red-600">
              {createError}
            </p>
          )}
        </form>

        {collections.length === 0 ? (
          <p className="px-5 py-6 text-body text-muted">
            Belum ada koleksi. Buat satu di atas, lalu tambahkan buku lewat Detail Buku → ⋯ → Tambah ke koleksi.
          </p>
        ) : (
          <ul aria-label="Koleksi" className="min-h-0 flex-1 overflow-y-auto py-1">
            {collections.map((c: Collection, i) => (
              <li key={c.id} className="flex items-center gap-1 px-5 py-1.5">
                {editing?.id === c.id ? (
                  <form onSubmit={(e) => void submitRename(e)} className="flex min-w-0 flex-1 flex-col gap-1">
                    <div className="flex gap-2">
                      <input
                        autoFocus
                        value={editing.name}
                        onChange={(e) => setEditing({ ...editing, name: e.target.value, error: null })}
                        aria-label={`Nama baru untuk ${c.name}`}
                        maxLength={NAME_MAX_LENGTH + 20}
                        autoComplete="off"
                        className={input}
                        aria-invalid={!!editing.error}
                      />
                      <button type="submit" className={primaryButton}>
                        Simpan
                      </button>
                      <button type="button" className={secondaryButton} onClick={() => setEditing(null)}>
                        Batal
                      </button>
                    </div>
                    {editing.error && (
                      <p role="alert" className="text-secondary text-red-600">
                        {editing.error}
                      </p>
                    )}
                  </form>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-body">{c.name}</span>
                    <span className="mr-2 text-secondary text-muted tabular-nums">
                      {count.format(index.get(c.id)?.size ?? 0)} buku
                    </span>
                    <button
                      type="button"
                      className={iconButton}
                      onClick={() => api.move(c.id, -1)}
                      disabled={i === 0}
                      aria-label={`Naikkan ${c.name}`}
                      title="Naikkan"
                    >
                      <IconChevronUp width={16} height={16} />
                    </button>
                    <button
                      type="button"
                      className={iconButton}
                      onClick={() => api.move(c.id, 1)}
                      disabled={i === collections.length - 1}
                      aria-label={`Turunkan ${c.name}`}
                      title="Turunkan"
                    >
                      <IconChevronDown width={16} height={16} />
                    </button>
                    <button
                      type="button"
                      className={`${secondaryButton} ml-1 px-2 py-1`}
                      onClick={() => setEditing({ id: c.id, name: c.name, error: null })}
                      aria-label={`Ganti nama ${c.name}`}
                    >
                      Ganti nama
                    </button>
                    <button
                      type="button"
                      className={`${iconButton} hover:text-red-600`}
                      onClick={() => void api.remove(c)}
                      aria-label={`Hapus koleksi ${c.name}`}
                      title="Hapus koleksi"
                    >
                      <IconTrash width={16} height={16} />
                    </button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </dialog>
  );
}
