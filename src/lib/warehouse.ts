import { parseNumber } from "./shipment-form";
import type { PackageLine } from "./shipment";

export const RECEIPT_STATUSES = ["ON_HAND", "ASSIGNED", "RELEASED", "VOID"] as const;
export type ReceiptStatus = (typeof RECEIPT_STATUSES)[number];
export const RECEIPT_STATUS_LABELS: Record<ReceiptStatus, string> = { ON_HAND: "On hand", ASSIGNED: "On a shipment", RELEASED: "Released", VOID: "Void" };

export const formatReceiptNo = (n: number) => `WR-${String(n).padStart(5, "0")}`;

/** A receipt's package line as stored (JSON on the receipt). */
export type ReceiptPackage = Pick<PackageLine, "quantity" | "packageType" | "description" | "lengthCm" | "widthCm" | "heightCm" | "grossWeightKg" | "marks">;

/** Reads the stored JSON defensively: anything malformed is skipped rather than crashing a page. */
export function receiptPackagesOf(json: unknown): ReceiptPackage[] {
  if (!Array.isArray(json)) return [];
  return json
    .filter((p): p is Record<string, unknown> => typeof p === "object" && p !== null)
    .map((p) => ({
      quantity: typeof p.quantity === "number" ? p.quantity : 0,
      packageType: typeof p.packageType === "string" ? p.packageType : "Other",
      description: typeof p.description === "string" ? p.description : "",
      lengthCm: typeof p.lengthCm === "number" ? p.lengthCm : null,
      widthCm: typeof p.widthCm === "number" ? p.widthCm : null,
      heightCm: typeof p.heightCm === "number" ? p.heightCm : null,
      grossWeightKg: typeof p.grossWeightKg === "number" ? p.grossWeightKg : null,
      marks: typeof p.marks === "string" ? p.marks : null,
    }))
    .filter((p) => p.quantity > 0);
}

/** The receive-cargo form keeps everything as text while a person types. */
export type ReceiptPackageForm = { key: number; quantity: string; packageType: string; description: string; length: string; width: string; height: string; weight: string; marks: string };
export type ReceiptForm = {
  shipperName: string;
  shipperPhone: string;
  shipperEmail: string;
  shipperAddress: string;
  consigneeName: string;
  consigneePhone: string;
  consigneeAddress: string;
  receivedBy: string;
  deliveredBy: string;
  inboundTracking: string;
  location: string;
  destination: string;
  notes: string;
  packages: ReceiptPackageForm[];
};

export const emptyReceiptPackage = (key: number): ReceiptPackageForm => ({ key, quantity: "1", packageType: "Carton", description: "", length: "", width: "", height: "", weight: "", marks: "" });
export const emptyReceiptForm = (receivedBy = ""): ReceiptForm => ({
  shipperName: "",
  shipperPhone: "",
  shipperEmail: "",
  shipperAddress: "",
  consigneeName: "",
  consigneePhone: "",
  consigneeAddress: "",
  receivedBy,
  deliveredBy: "",
  inboundTracking: "",
  location: "",
  destination: "",
  notes: "",
  packages: [emptyReceiptPackage(1)],
});

export function toReceiptPayload(f: ReceiptForm) {
  const consigneeGiven = f.consigneeName.trim() || f.consigneeAddress.trim() || f.consigneePhone.trim();
  return {
    shipper: { name: f.shipperName, phone: f.shipperPhone, email: f.shipperEmail, address: f.shipperAddress },
    consignee: consigneeGiven ? { name: f.consigneeName, phone: f.consigneePhone, address: f.consigneeAddress, email: "" } : null,
    receivedBy: f.receivedBy,
    deliveredBy: f.deliveredBy,
    inboundTracking: f.inboundTracking,
    location: f.location,
    destination: f.destination,
    notes: f.notes,
    packages: f.packages.map((p) => ({
      quantity: parseNumber(p.quantity) ?? Number.NaN,
      packageType: p.packageType,
      description: p.description,
      lengthCm: parseNumber(p.length),
      widthCm: parseNumber(p.width),
      heightCm: parseNumber(p.height),
      grossWeightKg: parseNumber(p.weight),
      marks: p.marks,
    })),
  };
}

type Stored = { shipper: unknown; consignee: unknown; receivedBy: string | null; deliveredBy: string | null; inboundTracking: string | null; location: string | null; destination: string | null; notes: string | null; packages: unknown };
const str = (o: unknown, k: string) => (o && typeof o === "object" && typeof (o as Record<string, unknown>)[k] === "string" ? ((o as Record<string, unknown>)[k] as string) : "");
const num = (n: number | null | undefined) => (n == null ? "" : String(n));

export function formFromReceipt(r: Stored): ReceiptForm {
  const pk = receiptPackagesOf(r.packages);
  return {
    shipperName: str(r.shipper, "name"),
    shipperPhone: str(r.shipper, "phone"),
    shipperEmail: str(r.shipper, "email"),
    shipperAddress: str(r.shipper, "address"),
    consigneeName: str(r.consignee, "name"),
    consigneePhone: str(r.consignee, "phone"),
    consigneeAddress: str(r.consignee, "address"),
    receivedBy: r.receivedBy ?? "",
    deliveredBy: r.deliveredBy ?? "",
    inboundTracking: r.inboundTracking ?? "",
    location: r.location ?? "",
    destination: r.destination ?? "",
    notes: r.notes ?? "",
    packages: pk.length
      ? pk.map((p, i) => ({ key: i + 1, quantity: String(p.quantity), packageType: p.packageType, description: p.description, length: num(p.lengthCm), width: num(p.widthCm), height: num(p.heightCm), weight: num(p.grossWeightKg), marks: p.marks ?? "" }))
      : [emptyReceiptPackage(1)],
  };
}
