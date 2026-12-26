// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { NotFoundError, UnsupportedTypeError } from "foliate-js/view.js";
import { EPUB_PROBLEM_MESSAGES, EpubProblem, epubProblemMessage, epubProblemOf, isDrmProtected, openEpubBook } from "./epubBook";

// happy-dom has no lookupNamespaceURI/lookupPrefix, which foliate-js asks of the package
// document; without an answer it takes its own path for documents without namespaces.
const nodeProto = Node.prototype as unknown as Record<string, unknown>;
nodeProto.lookupNamespaceURI ??= () => null;
nodeProto.lookupPrefix ??= () => null;

// ---- a tiny ZIP writer (stored entries), so the tests open real EPUB files ----

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (bytes: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function zip(files: Record<string, string>): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const n = enc.encode(name);
    const data = enc.encode(text);
    const crc = crc32(data);
    const local = new Uint8Array(30 + n.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    l.setUint16(6, 0x0800, true); // UTF-8 names
    l.setUint16(12, 0x21, true); // 1980-01-01
    l.setUint32(14, crc, true);
    l.setUint32(18, data.length, true);
    l.setUint32(22, data.length, true);
    l.setUint16(26, n.length, true);
    local.set(n, 30);
    const entry = new Uint8Array(46 + n.length);
    const c = new DataView(entry.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    c.setUint16(8, 0x0800, true);
    c.setUint16(14, 0x21, true);
    c.setUint32(16, crc, true);
    c.setUint32(20, data.length, true);
    c.setUint32(24, data.length, true);
    c.setUint16(28, n.length, true);
    c.setUint32(42, offset, true);
    entry.set(n, 46);
    chunks.push(local, data);
    central.push(entry);
    offset += local.length + data.length;
  }
  const size = central.reduce((a, e) => a + e.length, 0);
  const end = new Uint8Array(22);
  const e = new DataView(end.buffer);
  e.setUint32(0, 0x06054b50, true);
  e.setUint16(8, central.length, true);
  e.setUint16(10, central.length, true);
  e.setUint32(12, size, true);
  e.setUint32(16, offset, true);
  const all = [...chunks, ...central, end];
  const out = new Uint8Array(new ArrayBuffer(all.reduce((a, b) => a + b.length, 0)));
  let at = 0;
  for (const b of all) {
    out.set(b, at);
    at += b.length;
  }
  return out;
}

const CONTAINER = `<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>`;
const OPF = `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid">
  <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
    <dc:identifier id="uid">urn:uuid:12345678-1234-1234-1234-123456789abc</dc:identifier>
    <dc:title>Buku Uji</dc:title><dc:language>id</dc:language>
  </metadata>
  <manifest><item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest>
  <spine><itemref idref="c1"/></spine>
</package>`;
const CHAPTER = `<?xml version="1.0" encoding="utf-8"?>
<html xmlns="http://www.w3.org/1999/xhtml"><head><title>Satu</title></head><body><p>Halo.</p></body></html>`;

const encryption = (...algorithms: string[]) => `<?xml version="1.0"?>
<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
${algorithms
  .map(
    (a, i) => `  <enc:EncryptedData>
    <enc:EncryptionMethod Algorithm="${a}"/>
    <enc:CipherData><enc:CipherReference URI="OEBPS/f${i}.otf"/></enc:CipherData>
  </enc:EncryptedData>`,
  )
  .join("\n")}
</encryption>`;

const IDPF_FONT = "http://www.idpf.org/2008/embedding";
const ADOBE_FONT = "http://ns.adobe.com/pdf/enc#RC";
const AES128 = "http://www.w3.org/2001/04/xmlenc#aes128-cbc";
const AES256 = "http://www.w3.org/2001/04/xmlenc#aes256-cbc";

const epub = (files: Record<string, string | null>) => {
  const all: Record<string, string> = {};
  const base = { mimetype: "application/epub+zip", "META-INF/container.xml": CONTAINER, "OEBPS/content.opf": OPF, "OEBPS/c1.xhtml": CHAPTER };
  for (const [name, text] of Object.entries({ ...base, ...files })) if (text !== null) all[name] = text;
  return new File([zip(all)], "uji.epub", { type: "application/epub+zip" });
};

const problemOf = (p: Promise<unknown>) =>
  p.then(
    () => "opened",
    (err) => epubProblemOf(err) ?? `other: ${err}`,
  );

describe("isDrmProtected", () => {
  it("real ciphers (Adobe ADEPT, Readium LCP) are DRM", () => {
    expect(isDrmProtected(encryption(AES128))).toBe(true);
    expect(isDrmProtected(encryption(AES256))).toBe(true);
    // one encrypted chapter among obfuscated fonts is still DRM
    expect(isDrmProtected(encryption(IDPF_FONT, AES128))).toBe(true);
  });

  it("font obfuscation alone is not DRM", () => {
    expect(isDrmProtected(encryption(IDPF_FONT))).toBe(false);
    expect(isDrmProtected(encryption(ADOBE_FONT, IDPF_FONT))).toBe(false);
    expect(isDrmProtected(encryption(` ${IDPF_FONT} `))).toBe(false);
    expect(isDrmProtected(encryption())).toBe(false);
  });

  it("an encrypted key or a method without algorithm is DRM; unreadable XML is left to foliate-js", () => {
    const key = `<encryption xmlns="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:enc="http://www.w3.org/2001/04/xmlenc#">
      <enc:EncryptedKey><enc:EncryptionMethod Algorithm="http://www.w3.org/2001/04/xmlenc#rsa-1_5"/></enc:EncryptedKey></encryption>`;
    expect(isDrmProtected(key)).toBe(true);
    expect(isDrmProtected(encryption("").replace(' Algorithm=""', ""))).toBe(true);
    expect(isDrmProtected("<encryption><unclosed></encryption>")).toBe(false);
  });
});

describe("epubProblemOf", () => {
  it("maps foliate-js and zip.js errors", () => {
    expect(epubProblemOf(new NotFoundError("File not found"))).toBe("empty");
    expect(epubProblemOf(new Error("Failed to load container file"))).toBe("no-container");
    expect(epubProblemOf(new Error("XML parsing error: META-INF/container.xml\nThis page contains…"))).toBe("bad-container");
    expect(epubProblemOf(new Error("No package document defined in container"))).toBe("bad-package");
    expect(epubProblemOf(new Error("Failed to load package document"))).toBe("bad-package");
    expect(epubProblemOf(new Error("XML parsing error: OEBPS/content.opf\nerror on line 3"))).toBe("bad-package");
    expect(epubProblemOf(new UnsupportedTypeError("File type not supported"))).toBe("not-epub");
    expect(epubProblemOf(new Error("End of central directory not found"))).toBe("not-epub");
    expect(epubProblemOf(new EpubProblem("drm"))).toBe("drm");
    // a broken chapter or nav is not one of these
    expect(epubProblemOf(new Error("XML parsing error: OEBPS/nav.xhtml\nx"))).toBeNull();
    expect(epubProblemMessage(new Error("lain"))).toBeNull();
    expect(epubProblemMessage(new Error("Failed to load container file"))).toBe(EPUB_PROBLEM_MESSAGES["no-container"]);
  });
});

describe("openEpubBook", () => {
  it("opens a good book, also one with only obfuscated fonts", async () => {
    expect((await openEpubBook(epub({}))).metadata?.title).toBe("Buku Uji");
    expect(await problemOf(openEpubBook(epub({ "META-INF/encryption.xml": encryption(IDPF_FONT, ADOBE_FONT) })))).toBe("opened");
  });

  it("refuses DRM with its own reason", async () => {
    for (const algorithm of [AES128, AES256]) {
      const err = await openEpubBook(epub({ "META-INF/encryption.xml": encryption(algorithm) })).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(EpubProblem);
      expect((err as Error).message).toBe("Buku ini dilindungi DRM dan tidak bisa dibuka di sini.");
    }
  });

  it("explains empty and broken files, keeping the original error", async () => {
    expect(await problemOf(openEpubBook(new File([], "kosong.epub")))).toBe("empty");
    expect(await problemOf(openEpubBook(epub({ "META-INF/container.xml": null })))).toBe("no-container");
    expect(await problemOf(openEpubBook(epub({ "META-INF/container.xml": "<container><rootfiles>" })))).toBe("bad-container");
    expect(await problemOf(openEpubBook(epub({ "META-INF/container.xml": CONTAINER.replace(/<rootfile [^>]*\/>/, "") })))).toBe("bad-package");
    expect(await problemOf(openEpubBook(epub({ "OEBPS/content.opf": null })))).toBe("bad-package");
    expect(await problemOf(openEpubBook(epub({ "OEBPS/content.opf": "<package><metadata>" })))).toBe("bad-package");
    expect(await problemOf(openEpubBook(new File(["bukan zip"], "teks.epub")))).toBe("not-epub");
    const err = await openEpubBook(epub({ "OEBPS/content.opf": null })).catch((e: unknown) => e);
    expect(((err as Error).cause as Error).message).toBe("Failed to load package document");
  });
});
