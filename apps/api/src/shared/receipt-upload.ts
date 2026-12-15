import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import multer from "multer";

import { uploadDirectory } from "../modules/admin/management.routes.js";

export const receiptUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, callback) => {
    callback(null, ["image/jpeg", "image/png", "image/webp"].includes(file.mimetype));
  }
});

const publicApiUrl = (process.env.PUBLIC_API_URL ?? "").replace(/\/+$/, "");

export async function saveReceipt(file: Express.Multer.File | undefined): Promise<string | null> {
  if (!file) return null;
  const extension = file.mimetype === "image/jpeg" ? ".jpg" : file.mimetype === "image/png" ? ".png" : ".webp";
  const filename = `expense-${randomUUID()}${extension}`;
  await mkdir(uploadDirectory, { recursive: true });
  await writeFile(resolve(uploadDirectory, filename), file.buffer);
  return `${publicApiUrl}/uploads/${filename}`;
}
