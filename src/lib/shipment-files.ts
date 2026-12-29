/** Rules for files on shipments. Pure: safe in client code. */
export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_FILES_PER_SHIPMENT = 50;

/** The type we store and serve comes from this table, never from the browser. */
const TYPES: Record<string, string> = {
  pdf: "application/pdf", png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", csv: "text/csv", txt: "text/plain",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", eml: "message/rfc822",
};
export const FILE_ACCEPT = Object.keys(TYPES).map((x) => `.${x}`).join(",");

export function checkFile(name: string, size: number): { ok: true; name: string; mimeType: string } | { ok: false; error: string } {
  // Keep only the last path part, without control characters or quotes that could break a download header.
  const clean = (name.split(/[\\/]/).pop() ?? "").replace(/[\u0000-\u001f\u007f"<>|*?:]/g, "").trim();
  const ext = clean.includes(".") ? clean.split(".").pop()!.toLowerCase() : "";
  const mimeType = Object.hasOwn(TYPES, ext) ? TYPES[ext] : undefined;
  if (!mimeType) return { ok: false, error: "Use a PDF, image, Word, Excel, CSV, text or email file." };
  if (size <= 0) return { ok: false, error: "That file is empty." };
  if (size > MAX_FILE_BYTES) return { ok: false, error: "That file is larger than 8 MB." };
  const base = clean.slice(0, -(ext.length + 1)).slice(0, 140).trim() || "file";
  return { ok: true, name: `${base}.${ext}`, mimeType };
}

export const fileSize = (n: number) => (n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

/** Always a download, never shown inside our own pages, with the name safe in both old and new browsers. */
export function downloadHeaders(name: string, mimeType: string, size: number): Record<string, string> {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  return { "Content-Type": mimeType, "Content-Length": String(size), "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`)}`, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
}
