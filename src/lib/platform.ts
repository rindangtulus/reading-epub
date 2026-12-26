/** Whether the app runs on a Mac, where shortcuts use ⌘ instead of Ctrl. */
export function isMacPlatform(): boolean {
  return /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
}

/** The command key as shown: "⌘" on a Mac, "Ctrl" elsewhere. */
export function modKey(mac: boolean = isMacPlatform()): string {
  return mac ? "⌘" : "Ctrl";
}

/** A shortcut with the command key, as shown in tooltips and hints: "Ctrl+O", or "⌘+O" on a Mac. */
export function modShortcut(key: string, mac: boolean = isMacPlatform()): string {
  return `${modKey(mac)}+${key}`;
}
