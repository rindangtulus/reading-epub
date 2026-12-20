import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { IconMore } from "../../../lib/icons";

export interface MenuAction {
  label: string;
  icon?: ReactNode;
  onSelect(): void;
  disabled?: boolean;
  /** A short line under the label, e.g. why the action is not available. */
  description?: string;
  /** Destructive actions are shown in red. */
  danger?: boolean;
}

/**
 * The "⋯" menu (ARIA menu button): arrow keys, Home/End, Esc returns to the button, a click
 * outside or Tab closes it. Esc does not close the surrounding dialog.
 */
export function ActionMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const menuId = useId();

  const enabled = actions.map((a, i) => (a.disabled ? -1 : i)).filter((i) => i >= 0);
  const focusItem = (i: number) => itemRefs.current[i]?.focus();

  useEffect(() => {
    if (!open) return;
    focusItem(enabled[0] ?? -1);
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!menuRef.current?.contains(t) && !buttonRef.current?.contains(t)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => document.removeEventListener("pointerdown", onPointerDown, true);
    // Runs once per opening: focus the first item, then watch for outside clicks.
  }, [open]);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) buttonRef.current?.focus();
  };

  const onMenuKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const current = itemRefs.current.findIndex((el) => el === document.activeElement);
    const pos = enabled.indexOf(current);
    const move: Record<string, number | undefined> = {
      ArrowDown: enabled[(pos + 1) % enabled.length],
      ArrowUp: enabled[(pos - 1 + enabled.length) % enabled.length],
      Home: enabled[0],
      End: enabled[enabled.length - 1],
    };
    if (e.key in move) {
      e.preventDefault();
      focusItem(move[e.key] ?? -1);
    } else if (e.key === "Escape") {
      e.preventDefault(); // keep the dialog open
      e.stopPropagation();
      close(true);
    } else if (e.key === "Tab") {
      close(false);
    }
  };

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className="flex size-9 items-center justify-center rounded-full text-muted hover:bg-panel hover:text-ink focus-visible:outline-2 focus-visible:outline-accent"
      >
        <IconMore width={20} height={20} />
      </button>
      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className="absolute top-full right-0 z-10 mt-1 min-w-56 rounded-lg border border-line bg-app py-1 shadow-lg"
        >
          {actions.map((a, i) => (
            <button
              key={a.label}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              disabled={a.disabled}
              onClick={() => {
                close(true);
                a.onSelect();
              }}
              className={
                "flex w-full items-center gap-2.5 px-3 py-2 text-left text-body outline-none " +
                "hover:bg-panel focus-visible:bg-panel disabled:pointer-events-none disabled:text-muted " +
                (a.danger ? "text-red-600" : "text-ink")
              }
            >
              {a.icon}
              {a.description ? (
                <span className="flex min-w-0 flex-col">
                  <span>{a.label}</span>
                  <span className="text-caption text-muted">{a.description}</span>
                </span>
              ) : (
                a.label
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
