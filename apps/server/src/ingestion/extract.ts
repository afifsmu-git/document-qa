import { dirname, join } from "node:path";
import type { Passage, StoredDocument } from "../documents/document.store";

const MAX_PAGES = 200;
const MAX_EXTRACTED_CHARACTERS = 1_000_000;
const CHUNK_LENGTH = 1_200;
const OVERLAP = 160;

export class DocumentContentError extends Error {}

function chunk(text: string, page?: number): Passage[] {
  const normalized = text.replace(/\s+/gu, " ").trim();
  const passages: Passage[] = [];
  let start = 0;
  while (start < normalized.length) {
    let end = Math.min(start + CHUNK_LENGTH, normalized.length);
    if (end < normalized.length) {
      const space = normalized.lastIndexOf(" ", end);
      if (space > start + CHUNK_LENGTH / 2) end = space;
      if (/[\uDC00-\uDFFF]/u.test(normalized[end])) end--;
    }
    passages.push({ page, text: normalized.slice(start, end).trim() });
    if (end === normalized.length) break;
    const overlapStart = normalized.indexOf(" ", end - OVERLAP);
    start = overlapStart >= 0 && overlapStart < end ? overlapStart + 1 : end;
  }
  return passages;
}

export async function extractPassages(document: StoredDocument): Promise<Passage[]> {
  if (!document.bytes) throw new DocumentContentError("Upload data is missing. Upload the file again.");
  const data = document.bytes.value();
  if (document.kind === "txt") {
    const text = new TextDecoder("utf-8").decode(data);
    if (text.length > MAX_EXTRACTED_CHARACTERS) {
      throw new DocumentContentError("This file exceeds the supported text length.");
    }
    return chunk(text);
  }

  const { getDocument, PasswordResponses } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const assets = dirname(require.resolve("pdfjs-dist/package.json"));
  const task = getDocument({
    data: new Uint8Array(data),
    stopAtErrors: true,
    standardFontDataUrl: join(assets, "standard_fonts") + "/",
    cMapUrl: join(assets, "cmaps") + "/",
  });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > MAX_PAGES) throw new DocumentContentError("PDFs can contain up to 200 pages.");
    const passages: Passage[] = [];
    let characters = 0;
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      const page = await pdf.getPage(pageNumber);
      try {
        const { items } = await page.getTextContent();
        const text = items.map((item) => "str" in item ? item.str : "").join(" ");
        characters += text.length;
        if (characters > MAX_EXTRACTED_CHARACTERS) {
          throw new DocumentContentError("This file exceeds the supported text length.");
        }
        passages.push(...chunk(text, pageNumber));
      } finally {
        page.cleanup();
      }
    }
    return passages;
  } catch (error) {
    if (error instanceof DocumentContentError) throw error;
    if (error instanceof Error && error.name === "PasswordException" && "code" in error && error.code === PasswordResponses.NEED_PASSWORD) {
      throw new DocumentContentError("Remove the PDF password and upload the file again.");
    }
    throw new DocumentContentError("The PDF could not be read. Upload a valid PDF with selectable text.");
  } finally {
    await task.destroy();
  }
}
