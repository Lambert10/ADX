import { randomBytes } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

const STORAGE_ROOT = process.env.FILE_STORAGE_DIR
  ? path.resolve(process.env.FILE_STORAGE_DIR)
  : path.resolve(process.cwd(), "storage");

interface SaveBase64FileInput {
  tenantId: string;
  folder: string;
  projectId?: string;
  fileName: string;
  base64Content: string;
}

interface SaveBase64FileResult {
  absolutePath: string;
  relativePath: string;
  size: number;
}

export async function saveBase64File(input: SaveBase64FileInput): Promise<SaveBase64FileResult> {
  const cleanName = sanitizeFileName(input.fileName);
  const extension = path.extname(cleanName) || ".bin";
  const baseName = path.basename(cleanName, extension);
  const uniqueName = `${baseName}-${Date.now()}-${randomBytes(4).toString("hex")}${extension}`;

  const decoded = decodeBase64(input.base64Content);
  const relativePath = path
    .join(
      input.tenantId,
      input.folder,
      input.projectId ? input.projectId : "",
      uniqueName
    )
    .replace(/\\/g, "/");
  const absolutePath = path.join(STORAGE_ROOT, relativePath);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, decoded);

  return {
    absolutePath,
    relativePath,
    size: decoded.byteLength,
  };
}

export function resolveStorageAbsolutePath(relativePath: string): string {
  return path.join(STORAGE_ROOT, relativePath);
}

function decodeBase64(value: string): Buffer {
  const commaIndex = value.indexOf(",");
  const payload = commaIndex >= 0 ? value.slice(commaIndex + 1) : value;
  return Buffer.from(payload, "base64");
}

function sanitizeFileName(value: string): string {
  const trimmed = value.trim();
  const cleaned = trimmed.replace(/[^a-zA-Z0-9._-]/g, "_");
  return cleaned || "file.bin";
}
