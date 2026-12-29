"use client";

import { ActionForm } from "@/components/app/action-form";
import { Input } from "@/components/ui/field";
import { FILE_ACCEPT } from "@/lib/shipment-files";
import { portalUploadAction } from "@/server/portal-actions";

export function PortalUploadForm({ slug, shipmentId }: { slug: string; shipmentId: string }) {
  return (
    <ActionForm action={portalUploadAction.bind(null, slug)} submitLabel="Send file" className="space-y-1">
      <input type="hidden" name="shipmentId" value={shipmentId} />
      <Input name="file" type="file" aria-label="File, up to 8 MB" required accept={FILE_ACCEPT} className="py-1.5" />
      <p className="text-xs text-muted">Commercial invoice, packing list, customs papers. Up to 8 MB each.</p>
    </ActionForm>
  );
}
