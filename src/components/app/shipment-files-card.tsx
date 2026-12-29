import { Paperclip } from "lucide-react";
import { ActionForm } from "@/components/app/action-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Input } from "@/components/ui/field";
import { formatDateTime } from "@/lib/format";
import { FILE_ACCEPT, fileSize } from "@/lib/shipment-files";
import { deleteShipmentFileAction, shareShipmentFileAction, uploadShipmentFileAction } from "@/server/shipment-file-actions";
import { storageConfigured } from "@/server/storage";

type FileRow = { id: string; name: string; size: number; shared: boolean; uploadedByEmail: string | null; createdAt: Date };
const small = "[&>button]:mt-0 [&>button]:h-8 [&>button]:px-2 [&>button]:text-xs";

export function ShipmentFilesCard({ shipmentId, files, canEdit }: { shipmentId: string; files: FileRow[]; canEdit: boolean }) {
  return (
    <Card id="files">
      <CardHeader title="Files" description="Invoices, customs papers, proof of delivery. Customers see only what you share and what they sent." />
      {files.length > 0 && (
        <ul className="divide-y divide-line text-sm">
          {files.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
              <span className="min-w-0">
                <a href={`/api/files/${f.id}`} className="inline-flex items-center gap-1.5 break-all font-medium text-brand-700 hover:underline"><Paperclip className="size-4 shrink-0" aria-hidden />{f.name}</a>
                <span className="block text-xs text-muted">{fileSize(f.size)} · {formatDateTime(f.createdAt)}{f.uploadedByEmail ? ` · from ${f.uploadedByEmail}` : ""}</span>
              </span>
              <span className="flex items-center gap-2">
                {f.shared && <Badge tone="ok">Shared</Badge>}
                {canEdit && (
                  <>
                    <ActionForm action={shareShipmentFileAction} reset={false} submitLabel={f.shared ? "Stop sharing" : "Share"} className={small}><input type="hidden" name="id" value={f.id} /><input type="hidden" name="shared" value={f.shared ? "0" : "1"} /></ActionForm>
                    <ActionForm action={deleteShipmentFileAction} reset={false} submitLabel="Delete" className={small}><input type="hidden" name="id" value={f.id} /></ActionForm>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
      <CardBody className={files.length ? "border-t border-line" : undefined}>
        {!canEdit ? (files.length === 0 && <p className="text-sm text-muted">No files yet.</p>) : !storageConfigured() ? (
          <p className="text-sm text-muted">File storage isn&apos;t set up on this server yet.</p>
        ) : (
          <ActionForm action={uploadShipmentFileAction} submitLabel="Add file" className="space-y-2">
            <input type="hidden" name="shipmentId" value={shipmentId} />
            <Input name="file" type="file" aria-label="File, up to 8 MB" required accept={FILE_ACCEPT} className="py-1.5" />
            <Checkbox name="shared" label="Share with the customer in their portal" />
          </ActionForm>
        )}
      </CardBody>
    </Card>
  );
}
