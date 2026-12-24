import { useSetting } from "../../lib/settings";

/** "Gaya punggung" of the Shelf: a slice of the cover (default) or the cover's dominant color. */
export type SpineStyle = "cover" | "color";

export const SPINE_STYLE_OPTIONS: ReadonlyArray<{ value: SpineStyle; label: string }> = [
  { value: "cover", label: "Potongan cover" },
  { value: "color", label: "Warna polos" },
];

const isSpineStyle = (v: unknown): v is SpineStyle => v === "cover" || v === "color";

export const useSpineStyle = () => useSetting<SpineStyle>("library.spineStyle", "cover", isSpineStyle);

const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";

/** The Shelf's key hint for arranging books ("Seret buku untuk menyusun …") was closed with ×. */
export const useShelfHintClosed = () => useSetting<boolean>("library.shelfHintClosed", false, isBoolean);
