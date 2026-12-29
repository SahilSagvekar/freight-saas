import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import { AwsClient } from "aws4fetch";

/**
 * Where uploaded files live. With FILES_S3_ENDPOINT, FILES_S3_BUCKET, FILES_S3_KEY_ID and FILES_S3_SECRET set, any
 * S3-compatible bucket (Cloudflare R2, Backblaze B2, AWS S3). Otherwise a folder on this server: FILES_DIR, or
 * ~/harborline-files, which sits outside the app so deploys never touch it. Serverless hosts have no lasting disk, so
 * there the bucket is required.
 */
export class StorageError extends Error {}

const KEY = /^[0-9a-f-]{36}\/[0-9a-f-]{36}$/;
const safe = (key: string) => {
  if (!KEY.test(key)) throw new StorageError("Bad storage key");
  return key;
};

function bucket() {
  const { FILES_S3_ENDPOINT: endpoint, FILES_S3_BUCKET: name, FILES_S3_KEY_ID: accessKeyId, FILES_S3_SECRET: secretAccessKey, FILES_S3_REGION: region } = process.env;
  if (!endpoint || !name || !accessKeyId || !secretAccessKey) return null;
  return { aws: new AwsClient({ accessKeyId, secretAccessKey, service: "s3", region: region || "auto" }), url: (key: string) => `${endpoint.replace(/\/+$/, "")}/${encodeURIComponent(name)}/${key}` };
}

export const storageConfigured = () => Boolean(bucket()) || !process.env.VERCEL;

function fileAt(key: string) {
  if (process.env.VERCEL) throw new StorageError("File storage isn't set up on this server yet.");
  const root = process.env.FILES_DIR || path.join(/*turbopackIgnore: true*/ homedir(), "harborline-files");
  return path.join(/*turbopackIgnore: true*/ root, safe(key));
}

export async function putFile(key: string, bytes: Buffer, mimeType: string): Promise<void> {
  const b = bucket();
  if (b) {
    const res = await b.aws.fetch(b.url(safe(key)), { method: "PUT", body: new Uint8Array(bytes), headers: { "content-type": mimeType }, signal: AbortSignal.timeout(60_000) });
    if (!res.ok) throw new StorageError(`The file store refused the upload (${res.status}).`);
    return;
  }
  const file = fileAt(key);
  await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
  await writeFile(file, bytes, { mode: 0o600, flag: "wx" });
}

/** The bytes, or null when they are gone. */
export async function getFile(key: string): Promise<Buffer | null> {
  const b = bucket();
  if (b) {
    const res = await b.aws.fetch(b.url(safe(key)), { signal: AbortSignal.timeout(60_000) });
    if (res.status === 404) return null;
    if (!res.ok) throw new StorageError(`The file store refused the download (${res.status}).`);
    return Buffer.from(await res.arrayBuffer());
  }
  try {
    return await readFile(fileAt(key));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function removeFile(key: string): Promise<void> {
  const b = bucket();
  if (b) {
    const res = await b.aws.fetch(b.url(safe(key)), { method: "DELETE", signal: AbortSignal.timeout(30_000) });
    if (!res.ok && res.status !== 404) throw new StorageError(`The file store refused the delete (${res.status}).`);
    return;
  }
  await rm(fileAt(key), { force: true });
}
