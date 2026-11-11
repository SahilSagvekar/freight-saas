import { Badge, type Tone } from "@/components/ui/badge";
import { RECEIPT_STATUS_LABELS, type ReceiptStatus } from "@/lib/warehouse";

const TONES: Record<ReceiptStatus, Tone> = { ON_HAND: "warn", ASSIGNED: "brand", RELEASED: "ok", VOID: "danger" };

export function ReceiptStatusBadge({ status }: { status: string }) {
  const known = status in TONES;
  return <Badge tone={known ? TONES[status as ReceiptStatus] : "neutral"}>{known ? RECEIPT_STATUS_LABELS[status as ReceiptStatus] : status}</Badge>;
}
