import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page";
import { aiConfigured } from "@/server/ai";
import { requireInternal } from "@/server/auth";
import { EmailForm } from "./email-form";

export const metadata = { title: "Add from email" };

export default async function FromEmailPage() {
  await requireInternal("booking.create");
  return (
    <>
      <PageHeader back={<Link href="/app/inquiries" className="inline-flex items-center gap-1 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" aria-hidden />All inquiries</Link>} title="Add from email" description="Paste a customer's email. Check what was read, then save: if one of your rates fits, a draft quote is ready next." />
      <EmailForm ai={aiConfigured()} />
    </>
  );
}
