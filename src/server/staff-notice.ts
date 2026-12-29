import { withTenant } from "@/db";
import { parseEmails } from "@/lib/email-list";
import { staffNoticeEmail } from "@/lib/email-templates";
import { appBaseUrl } from "./base-url";
import { sendMail } from "./mail";
import { getTenantConfig } from "./shared";

/**
 * Tells staff that a customer did something: the inquiry addresses from Settings, plus the person the record belongs to
 * (`alsoUserId`), so someone hears about it even when no address is set. Never throws.
 */
export async function tellStaff(tenantId: string, subject: string, lines: string[], path: string, alsoUserId?: string | null): Promise<void> {
  try {
    const { config, person } = await withTenant(tenantId, async (tx) => ({
      config: await getTenantConfig(tx),
      person: alsoUserId ? (await tx.membership.findFirst({ where: { userId: alsoUserId, status: "active" }, select: { user: { select: { email: true } } } }))?.user.email : null,
    }));
    const base = await appBaseUrl().catch(() => process.env.APP_URL ?? "");
    const mail = staffNoticeEmail({ subject, lines, url: `${base}${path}` });
    const to = new Set([...parseEmails(config.inquiryNotify), ...(person ? [person.toLowerCase()] : [])]);
    for (const address of to) await sendMail(address, mail);
  } catch (e) {
    console.error("staff notice failed", e);
  }
}
