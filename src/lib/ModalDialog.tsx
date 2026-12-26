import { useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { SHORTCUT_PANEL_ATTR } from "./useGlobalShortcuts";

interface ModalDialogProps {
  title: string;
  /** Gets the focus when the dialog opens. */
  initialFocus: RefObject<HTMLElement | null>;
  /** Esc or a click outside. */
  onClose(): void;
  /** While busy the dialog can't be closed. */
  busy?: boolean;
  /** Width, and height for a dialog that scrolls inside. */
  className?: string;
  children: ReactNode;
}

/**
 * A modal dialog of the app: Esc and a click outside close it, the focus goes back where it was,
 * and app shortcuts (Ctrl+O, …) do nothing meanwhile.
 */
export function ModalDialog({ title, initialFocus, onClose, busy = false, className = "w-[min(92vw,34rem)]", children }: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const returnFocus = document.activeElement as HTMLElement | null;
    dialog.showModal();
    initialFocus.current?.focus();
    return () => {
      dialog.close();
      if (returnFocus?.isConnected) returnFocus.focus();
    };
  }, [initialFocus]);
  return (
    <dialog
      ref={ref}
      {...{ [SHORTCUT_PANEL_ATTR]: "" }}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
      // Chromium closes a dialog on a second Esc even when the first was prevented.
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
      className={`m-auto rounded-xl bg-app p-0 text-ink shadow-2xl backdrop:bg-black/45 ${className}`}
    >
      {children}
    </dialog>
  );
}
