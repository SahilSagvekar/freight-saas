import { FileDown } from "lucide-react";
import { buttonStyles } from "@/components/ui/button";

/** A plain link: the browser downloads the file, so it works without any script and shows its own progress. */
export function PdfButton({ doc, id, label = "Download PDF" }: { doc: "quote" | "invoice" | "bol" | "packing-list" | "commercial-invoice" | "labels" | "receipt"; id: string; label?: string }) {
  return (
    <a href={`/api/pdf?doc=${doc}&id=${id}`} className={buttonStyles({ variant: "secondary" })} download>
      <FileDown className="size-4" aria-hidden />
      {label}
    </a>
  );
}
