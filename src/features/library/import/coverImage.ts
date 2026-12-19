import { dominantColor } from "../../../lib/color";

/** Thumbnail bounds: sharp enough for a ~150px wide Grid card on a 2x display. */
const MAX_WIDTH = 300;
const MAX_HEIGHT = 450;
/** Size of the sample used for the dominant color. */
const SAMPLE = 48;

export interface ProcessedCover {
  image: Blob;
  extension: "webp" | "jpg";
  /** '#rrggbb', or null for a fully transparent image. */
  dominant: string | null;
}

/** Decodes any image the webview can show (JPEG, PNG, GIF, WebP, SVG) via an <img> element. */
async function decode(blob: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally {
    // The decoded image stays usable for drawing after the URL is revoked.
    URL.revokeObjectURL(url);
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Scales a cover down to a thumbnail and samples its dominant color. */
export async function processCover(cover: Blob): Promise<ProcessedCover> {
  const img = await decode(cover);
  const w0 = img.naturalWidth || MAX_WIDTH;
  const h0 = img.naturalHeight || MAX_HEIGHT;
  const scale = Math.min(1, MAX_WIDTH / w0, MAX_HEIGHT / h0);

  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(w0 * scale));
  canvas.height = Math.max(1, Math.round(h0 * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D tidak tersedia.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  // WebKit (macOS/Linux) can't encode WebP and silently returns PNG: fall back to JPEG there.
  let image = await toBlob(canvas, "image/webp", 0.85);
  let extension: ProcessedCover["extension"] = "webp";
  if (!image || image.type !== "image/webp") {
    image = await toBlob(canvas, "image/jpeg", 0.85);
    extension = "jpg";
  }
  if (!image) throw new Error("Thumbnail cover gagal dibuat.");

  const sample = document.createElement("canvas");
  sample.width = SAMPLE;
  sample.height = SAMPLE;
  const sctx = sample.getContext("2d", { willReadFrequently: true });
  let dominant: string | null = null;
  if (sctx) {
    sctx.drawImage(canvas, 0, 0, SAMPLE, SAMPLE);
    dominant = dominantColor(sctx.getImageData(0, 0, SAMPLE, SAMPLE).data);
  }
  return { image, extension, dominant };
}
