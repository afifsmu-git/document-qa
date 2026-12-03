import { BadRequestException, Injectable, PayloadTooLargeException, UnsupportedMediaTypeException } from "@nestjs/common";
import { Binary, ObjectId } from "mongodb";
import { extname } from "node:path";
import { DocumentStore, type DocumentMetadata, type StoredDocument } from "./document.store";

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export interface Upload {
  originalname: string;
  buffer: Buffer;
}

function summary({ _id, name, size, uploadedAt, status, error }: DocumentMetadata) {
  return { id: _id.toHexString(), name, size, uploadedAt: uploadedAt.toISOString(), status, error };
}

function validateUpload(file: Upload) {
  const { originalname, buffer } = file;
  const extension = extname(originalname).toLowerCase();
  if (extension === ".pdf") {
    if (!/^%PDF-[12]\.\d(?:\r|\n)/.test(buffer.subarray(0, 12).toString("latin1"))) {
      throw new BadRequestException("The file does not have a valid PDF header.");
    }
    return "pdf";
  }
  if (extension !== ".txt") throw new UnsupportedMediaTypeException("Choose a PDF or UTF-8 TXT file.");
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    throw new BadRequestException("Save the TXT file with UTF-8 encoding and try again.");
  }
  if (!text.trim() || text.includes("\u0000")) {
    throw new BadRequestException("The TXT file must contain readable text.");
  }
  return "txt";
}

@Injectable()
export class DocumentsService {
  constructor(private readonly documents: DocumentStore) {}

  async list() {
    return (await this.documents.list()).map(summary);
  }

  async remove(id: string) {
    if (!/^[a-f0-9]{24}$/i.test(id)) throw new BadRequestException("Invalid document ID.");
    await this.documents.delete(new ObjectId(id));
  }

  async upload(file?: Upload) {
    if (!file?.buffer.length) throw new BadRequestException("Choose one nonempty PDF or TXT file.");
    if (file.buffer.length > MAX_UPLOAD_BYTES) throw new PayloadTooLargeException("Choose a file up to 5 MiB.");
    const kind = validateUpload(file);
    const { originalname, buffer } = file;
    const document: StoredDocument = {
      _id: new ObjectId(),
      name: originalname,
      size: buffer.length,
      uploadedAt: new Date(),
      status: "queued",
      kind,
      bytes: new Binary(buffer),
    };
    await this.documents.insert(document);
    return summary(document);
  }
}
