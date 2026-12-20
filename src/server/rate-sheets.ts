import type { Tx } from "@/db";
import type { Prisma } from "@/generated/prisma/client";
import { parseCsv } from "@/lib/csv-parse";
import { AI_SHEET_PROMPT, AI_SHEET_SCHEMA, parseTemplateRows, rowsFromAi, type SheetRow } from "@/lib/rate-sheet";
import { rateSchema } from "@/lib/schemas";
import type { ShipmentMode } from "@/lib/shipment";
import { AiError, aiConfigured, extractJson } from "./ai";
import { carrierByName, createRate } from "./rates";
import { audit } from "./shared";

type Ctx = { tenantId: string; actorId: string | null };

export const MAX_SHEET_BYTES = 8 * 1024 * 1024;
const MAX_AI_TEXT = 150_000;

export class SheetError extends Error {}

type Grid = { name: string; rows: string[][] };
export type Upload = { kind: "grid"; sheets: Grid[] } | { kind: "file"; mimeType: string; base64: string };

function cellText(v: unknown): string {
  if (v == null) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { result?: unknown; richText?: { text: string }[]; text?: string; error?: string };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.result !== undefined) return cellText(o.result);
    if (typeof o.text === "string") return o.text;
    if (o.error) return "";
  }
  return String(v).trim();
}

/** Turns an uploaded file into grids of text (CSV and Excel) or a file for the AI to look at (PDF, images). */
export async function readUpload(name: string, mimeType: string, bytes: Buffer): Promise<Upload> {
  if (bytes.length === 0) throw new SheetError("The file is empty.");
  if (bytes.length > MAX_SHEET_BYTES) throw new SheetError("The file is larger than 8 MB. Split it, or save only the rate tabs.");
  const lower = name.toLowerCase();
  if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt") || mimeType === "text/csv") {
    const text = bytes.toString("utf8");
    const rows = lower.endsWith(".tsv") ? text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split("\t")) : parseCsv(text);
    return { kind: "grid", sheets: [{ name, rows }] };
  }
  if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm") || mimeType.includes("spreadsheetml")) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    try {
      await wb.xlsx.load(bytes as unknown as ArrayBuffer);
    } catch {
      throw new SheetError("That Excel file couldn't be opened. Save it again as .xlsx or CSV and retry.");
    }
    const sheets: Grid[] = [];
    wb.eachSheet((ws) => {
      if (ws.state && ws.state !== "visible") return;
      const rows: string[][] = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        const values = Array.isArray(row.values) ? row.values.slice(1) : [];
        rows.push(values.map(cellText));
      });
      if (rows.length) sheets.push({ name: ws.name, rows });
    });
    if (!sheets.length) throw new SheetError("That workbook has no rows.");
    return { kind: "grid", sheets };
  }
  if (lower.endsWith(".xls")) throw new SheetError("Old .xls files aren't supported. Open it in Excel and save as .xlsx or CSV.");
  if (lower.endsWith(".pdf") || mimeType === "application/pdf") return { kind: "file", mimeType: "application/pdf", base64: bytes.toString("base64") };
  if (/\.(png|jpe?g|webp)$/.test(lower) || /^image\/(png|jpeg|webp)$/.test(mimeType)) return { kind: "file", mimeType: mimeType.startsWith("image/") ? mimeType : `image/${lower.endsWith(".png") ? "png" : lower.endsWith(".webp") ? "webp" : "jpeg"}`, base64: bytes.toString("base64") };
  throw new SheetError("Upload a CSV, Excel (.xlsx), PDF or photo of the rate sheet.");
}

const gridText = (sheets: Grid[]) =>
  sheets
    .map((s) => `### Sheet: ${s.name}\n${s.rows.map((r) => r.map((c) => c.replace(/[\t\n]+/g, " ")).join("\t")).join("\n")}`)
    .join("\n\n")
    .slice(0, MAX_AI_TEXT);

export type ParseResult = { method: "TEMPLATE" | "AI"; rows: SheetRow[]; warnings: string[] };

/** Template layout first (exact, free, no AI); otherwise the AI reads it. */
export async function parseUpload(upload: Upload, defaults: { currency: string; mode: ShipmentMode | null; carrierName: string | null }): Promise<ParseResult> {
  if (upload.kind === "grid") {
    const fromTemplate = upload.sheets.flatMap((s) => parseTemplateRows(s.rows, defaults) ?? []);
    if (fromTemplate.length) return { method: "TEMPLATE", rows: fromTemplate, warnings: [] };
    if (!aiConfigured()) throw new SheetError("This sheet isn't in the template layout, and AI reading isn't set up on this server. Download the template, or ask your provider to turn on AI reading.");
    const text = gridText(upload.sheets);
    const warnings = text.length >= MAX_AI_TEXT ? ["The sheet was very long; only the first part was read. Split it to read the rest."] : [];
    const out = rowsFromAi(await extractJson({ instructions: AI_SHEET_PROMPT, text, schema: AI_SHEET_SCHEMA }), defaults);
    return { method: "AI", rows: out.rows, warnings: [...warnings, ...out.warnings] };
  }
  if (!aiConfigured()) throw new SheetError("Reading PDFs and photos needs AI, which isn't set up on this server. Use a CSV or Excel file in the template layout.");
  const out = rowsFromAi(await extractJson({ instructions: AI_SHEET_PROMPT, file: upload, schema: AI_SHEET_SCHEMA }), defaults);
  return { method: "AI", rows: out.rows, warnings: out.warnings };
}

export async function saveParsedSheet(tx: Tx, ctx: Ctx, p: { filename: string; carrierId: string | null; result: ParseResult }) {
  const row = await tx.rateSheet.create({
    data: { tenantId: ctx.tenantId, filename: p.filename.slice(0, 200), carrierId: p.carrierId, method: p.result.method, rows: p.result.rows as unknown as Prisma.InputJsonValue, warnings: p.result.warnings, createdBy: ctx.actorId, status: "PARSED" },
  });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate_sheet.parse", entity: "rate_sheet", entityId: row.id, after: { method: p.result.method, rows: p.result.rows.length } });
  return row;
}

export async function saveFailedSheet(tx: Tx, ctx: Ctx, p: { filename: string; carrierId: string | null; error: string }) {
  return tx.rateSheet.create({ data: { tenantId: ctx.tenantId, filename: p.filename.slice(0, 200), carrierId: p.carrierId, method: "AI", status: "FAILED", error: p.error.slice(0, 500), createdBy: ctx.actorId } });
}

export const sheetRowsOf = (json: unknown): SheetRow[] => (Array.isArray(json) ? (json as SheetRow[]) : []);

/**
 * Imports the chosen rows as rates. A sheet-wide carrier wins over the names in the rows. With `replace`, older active rates
 * from the same carrier on the same lane and equipment are archived, so a new sheet supersedes the last one.
 */
export async function importSheet(tx: Tx, ctx: Ctx, sheetId: string, opts: { rowIndexes: number[]; carrierId: string | null; replace: boolean }): Promise<{ ok: true; imported: number; archived: number } | { ok: false; error: string }> {
  const sheet = await tx.rateSheet.findUnique({ where: { id: sheetId } });
  if (!sheet) return { ok: false, error: "That rate sheet no longer exists." };
  if (sheet.status !== "PARSED") return { ok: false, error: "This sheet has already been imported or discarded." };
  const rows = sheetRowsOf(sheet.rows);
  const chosen = [...new Set(opts.rowIndexes)].filter((i) => Number.isInteger(i) && i >= 0 && i < rows.length);
  if (!chosen.length) return { ok: false, error: "Tick at least one row to import." };
  const forced = opts.carrierId ? await tx.carrier.findUnique({ where: { id: opts.carrierId } }) : null;
  if (opts.carrierId && !forced) return { ok: false, error: "That carrier no longer exists." };
  let imported = 0;
  let archived = 0;
  for (const i of chosen) {
    const r = rows[i]!;
    const parsed = rateSchema.safeParse(r.rate);
    if (!parsed.success) continue;
    const carrier = forced ?? (r.carrierName ? await carrierByName(tx, ctx, r.carrierName, parsed.data.mode) : null);
    if (opts.replace && carrier) {
      const res = await tx.rate.updateMany({ where: { carrierId: carrier.id, active: true, mode: parsed.data.mode, origin: { equals: parsed.data.origin, mode: "insensitive" }, destination: { equals: parsed.data.destination, mode: "insensitive" }, equipment: { equals: parsed.data.equipment, mode: "insensitive" } }, data: { active: false, updatedAt: new Date() } });
      archived += res.count;
    }
    await createRate(tx, ctx, { ...parsed.data, carrierId: carrier?.id ?? null }, { source: "SHEET", sheetId });
    imported++;
  }
  if (!imported) return { ok: false, error: "None of the ticked rows can be imported yet. Fix them in the sheet and upload again." };
  await tx.rateSheet.update({ where: { id: sheetId }, data: { status: "IMPORTED", importedCount: imported, carrierId: forced?.id ?? sheet.carrierId } });
  await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate_sheet.import", entity: "rate_sheet", entityId: sheetId, after: { imported, archived } });
  return { ok: true, imported, archived };
}

export async function discardSheet(tx: Tx, ctx: Ctx, sheetId: string) {
  const res = await tx.rateSheet.updateMany({ where: { id: sheetId, status: "PARSED" }, data: { status: "DISCARDED" } });
  if (res.count) await audit(tx, { tenantId: ctx.tenantId, actorId: ctx.actorId, action: "rate_sheet.discard", entity: "rate_sheet", entityId: sheetId });
  return res.count > 0;
}

export { AiError };
