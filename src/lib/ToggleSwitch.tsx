interface ToggleSwitchProps {
  label: string;
  checked: boolean;
  onChange(checked: boolean): void;
  /** Optional line under the label. */
  description?: string;
  disabled?: boolean;
}

/**
 * An on/off setting (CLAUDE.md "Pola kontrol UI"): label on the left, switch on the right. The
 * whole row toggles; Space or Enter on the focused switch too.
 */
export function ToggleSwitch({ label, checked, onChange, description, disabled = false }: ToggleSwitchProps) {
  return (
    <label className={`flex items-center justify-between gap-4 ${disabled ? "opacity-40" : "cursor-pointer"}`}>
      <span className="flex min-w-0 flex-col">
        <span className="text-body">{label}</span>
        {description && <span className="text-caption text-muted">{description}</span>}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border transition-colors " +
          "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent " +
          (checked ? "border-accent bg-accent" : "border-line bg-panel")
        }
      >
        <span
          aria-hidden
          className={
            "inline-block h-[18px] w-[18px] rounded-full shadow-sm transition-transform motion-reduce:transition-none " +
            (checked ? "translate-x-[18px] bg-on-accent" : "translate-x-[2px] bg-muted")
          }
        />
      </button>
    </label>
  );
}
