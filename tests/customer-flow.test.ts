import { mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { adminDb, closeDb, withTenant } from "@/db";
import { parseSender, readIntake } from "@/lib/email-intake";
import { restoreCosts, withoutCosts } from "@/lib/line-costs";
import { pickRule, type MarginRuleLike } from "@/lib/margin-rules";
import { navFor } from "@/lib/portals";
import { quoteCode, quoteTermsHash, readQuoteCode } from "@/lib/quote-code";
import type { QuoteInput, RateInput } from "@/lib/schemas";
import { checkFile, downloadHeaders } from "@/lib/shipment-files";
import { trackingCode } from "@/lib/tracking-code";
import { ALL_PERMISSIONS } from "@/lib/domain";
import { permissionsFor } from "@/server/auth";
import { draftQuoteForInquiry, inboundAddress, receiveEmail, slugFromAddress } from "@/server/email-intake";
import { createInquiry } from "@/server/inquiries";
import { saveOffice } from "@/server/offices";
import { portalShipment, respondToQuote, saveBookingDetails } from "@/server/portal";
import { customerEstimates, markupChooser } from "@/server/pricing";
import { quoteLinkOwner } from "@/server/quote-link";
import { answerQuote, createQuote, markQuoteSent, setQuoteStatus, updateQuote } from "@/server/quotes";
import { createRate, saveCarrier } from "@/server/rates";
import { setTenantSetting } from "@/server/shared";
import { addShipmentFile, deleteShipmentFile } from "@/server/shipment-files";
import { createShipmentFromQuote } from "@/server/quotes";
import { pushShipmentEvent } from "@/server/shipments";
import { getFile, putFile, removeFile } from "@/server/storage";
import { makeTenant } from "./helpers";

const dir = mkdtempSync(path.join(tmpdir(), "hl-files-"));
beforeAll(() => vi.stubEnv("FILES_DIR", dir));
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
  await closeDb();
});

const quote = (over: Partial<QuoteInput> = {}): QuoteInput => ({ customerName: "Priya", customerCompany: "Acme", customerEmail: "priya@acme.test", customerAddress: "", mode: "OCEAN", origin: "Mundra", destination: "Jebel Ali", validUntil: "", currency: "USD", taxBp: 0, lines: [{ description: "Freight", quantity: 1, unitPrice: 1000, unitCost: 700 }], notes: "", inquiryId: null, ...over });
const rate = (over: Partial<RateInput> = {}): RateInput => ({ carrierId: null, mode: "OCEAN", origin: "Nhava Sheva", destination: "Jebel Ali", equipment: "40HC", basis: "PER_CONTAINER", currency: "USD", buyAmount: 100000, minAmount: 0, charges: [], transitDays: 5, validFrom: "", validTo: "", notes: "", ...over });
const party = (name: string, email = "") => ({ name, address: "1 Road", phone: "", email, taxId: "" });
const answer = { accept: true, by: "Priya Shah", via: "link", today: "2026-06-01" };

async function freight(label: string) {
  const t = await makeTenant(label);
  await adminDb().tenant.update({ where: { id: t.tenantId }, data: { workspaceKind: "freight" } });
  return { ...t, ctx: { tenantId: t.tenantId, actorId: t.ownerUserId } };
}

describe("quote link", () => {
  it("only reads genuine codes, and not other kinds of code", () => {
    const id = "0b8f6a52-6f0f-4a0e-9d4e-3f5f1f3c2a11";
    expect(readQuoteCode(quoteCode(id))).toBe(id);
    expect(readQuoteCode(quoteCode(id).slice(0, -1) + "x")).toBeNull();
    expect(readQuoteCode(trackingCode(id))).toBeNull();
    expect(readQuoteCode(trackingCode(id).replace("HS1", "HQ1"))).toBeNull();
    expect(readQuoteCode("")).toBeNull();
  });

  it("accepts once, makes the shipment, wins the inquiry and records who said yes", async () => {
    const t = await freight("Link");
    const inq = await withTenant(t.tenantId, (tx) => createInquiry(tx, { ...t.ctx, source: "FORM" }, { name: "Priya", email: "priya@acme.test", mode: "OCEAN", origin: "Mundra", destination: "Jebel Ali", cargo: "Tiles", weightKg: 900 }));
    const q = await withTenant(t.tenantId, (tx) => createQuote(tx, t.ctx, quote({ inquiryId: inq.id })));
    expect((await withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, q.id, answer))).ok).toBe(false); // not sent yet
    expect((await withTenant(t.tenantId, (tx) => markQuoteSent(tx, t.ctx, q.id))).ok).toBe(true);
    expect(await quoteLinkOwner(quoteCode(q.id))).toMatchObject({ tenantId: t.tenantId, quoteId: q.id });

    const both = await Promise.all([1, 2].map(() => withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, q.id, answer))));
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const after = await withTenant(t.tenantId, async (tx) => ({ q: await tx.quote.findUniqueOrThrow({ where: { id: q.id } }), s: await tx.shipment.findMany({ include: { packages: true } }), i: await tx.inquiry.findUniqueOrThrow({ where: { id: inq.id } }) }));
    expect(after.q).toMatchObject({ status: "ACCEPTED", answeredBy: "Priya Shah" });
    expect(after.s).toHaveLength(1);
    expect(after.s[0]).toMatchObject({ id: after.q.shipmentId, goods: "Tiles" });
    expect(after.s[0]!.packages[0]!.grossWeightKg).toBe(900);
    expect(after.i.status).toBe("WON");
  });

  it("refuses changed terms, edited quotes, expired quotes and quotes under the minimum margin", async () => {
    const t = await freight("Terms");
    const q = await withTenant(t.tenantId, (tx) => createQuote(tx, t.ctx, quote()));
    const old = quoteTermsHash(q);
    await withTenant(t.tenantId, (tx) => markQuoteSent(tx, t.ctx, q.id));
    await withTenant(t.tenantId, (tx) => updateQuote(tx, t.ctx, q.id, quote({ lines: [{ description: "Freight", quantity: 1, unitPrice: 1500, unitCost: 700 }] })));
    expect((await withTenant(t.tenantId, (tx) => tx.quote.findUniqueOrThrow({ where: { id: q.id } }))).status).toBe("DRAFT");
    expect((await withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, q.id, answer))).ok).toBe(false);
    await withTenant(t.tenantId, (tx) => markQuoteSent(tx, t.ctx, q.id));
    const stale = await withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, q.id, { ...answer, termsHash: old }));
    expect(stale.ok).toBe(false);
    expect((await withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, q.id, { ...answer, accept: false, reason: "Too dear" }))).ok).toBe(true);
    expect(await withTenant(t.tenantId, (tx) => tx.quote.findUniqueOrThrow({ where: { id: q.id } }))).toMatchObject({ status: "REJECTED", declineReason: "Too dear" });

    const late = await withTenant(t.tenantId, (tx) => createQuote(tx, t.ctx, quote({ validUntil: "2026-05-31" })));
    await withTenant(t.tenantId, (tx) => markQuoteSent(tx, t.ctx, late.id));
    expect((await withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, late.id, answer))).ok).toBe(false);

    await withTenant(t.tenantId, (tx) => setTenantSetting(tx, t.tenantId, "minMarginBp", 5000));
    const low = await withTenant(t.tenantId, (tx) => createQuote(tx, t.ctx, quote()));
    const shown = await withTenant(t.tenantId, (tx) => markQuoteSent(tx, t.ctx, low.id));
    const hidden = await withTenant(t.tenantId, (tx) => markQuoteSent(tx, { ...t.ctx, hideCosts: true }, low.id));
    expect(!shown.ok && shown.error).toContain("30%");
    expect(!hidden.ok && /\d/.test(hidden.error)).toBe(false);
  });

  it("gives the shipment to the office that quoted", async () => {
    const t = await freight("Office");
    const office = await withTenant(t.tenantId, (tx) => saveOffice(tx, t.ctx, null, { name: "Dubai", code: "", kind: "OFFICE", country: "", email: "", markupBp: null }));
    const q = await withTenant({ tenantId: t.tenantId, officeId: office.id }, async (tx) => {
      const q = await createQuote(tx, t.ctx, quote());
      await setQuoteStatus(tx, t.ctx, q.id, "SENT");
      return q;
    });
    const res = await withTenant(t.tenantId, (tx) => answerQuote(tx, t.tenantId, q.id, answer));
    expect(res.ok && (await withTenant({ tenantId: t.tenantId, officeId: office.id }, (tx) => tx.shipment.count()))).toBe(1);
  });
});

describe("margin rules", () => {
  const r = (over: Partial<MarginRuleLike>): MarginRuleLike => ({ id: "x", name: "x", customer: null, mode: null, origin: null, destination: null, equipment: null, carrierId: null, markupBp: 0, ...over });
  const facts = { mode: "OCEAN", origin: "Nhava Sheva (INNSA)", destination: "Jebel Ali", equipment: "40HC", carrierId: "c1" };

  it("picks the most specific match", () => {
    const rules = [r({ id: "lane", origin: "nhava sheva", destination: "jebel ali", mode: "OCEAN", equipment: "40hc" }), r({ id: "carrier", carrierId: "c1" }), r({ id: "domain", customer: "@acme.test" }), r({ id: "person", customer: "priya@acme.test" })];
    expect(pickRule(rules, facts)?.id).toBe("carrier");
    expect(pickRule(rules, facts, "bob@acme.test")?.id).toBe("domain");
    expect(pickRule(rules, facts, "Priya@Acme.test")?.id).toBe("person");
    expect(pickRule(rules, facts, "x@notacme.test")?.id).toBe("carrier");
    expect(pickRule([r({ destination: "Rotterdam" })], facts)).toBeNull();
  });

  it("prices customers by their rule, and falls back to office then workspace", async () => {
    const t = await freight("Margin");
    const other = await freight("MarginOther");
    await withTenant(t.tenantId, async (tx) => {
      await createRate(tx, t.ctx, rate());
      await tx.marginRule.create({ data: { tenantId: t.tenantId, name: "Acme", customer: "@acme.test", markupBp: 500 } });
    });
    const price = (customerEmail?: string) => withTenant(t.tenantId, (tx) => customerEstimates(tx, { mode: "OCEAN", origin: "Nhava Sheva", destination: "Jebel Ali", cargo: { containers: 1 }, today: "2026-06-01", customerEmail })).then((e) => e[0]!.sell);
    expect(await price("priya@acme.test")).toBe(105000);
    expect(await price()).toBe(115000);
    const f = { mode: "OCEAN", origin: "A", destination: "B", equipment: "40HC", carrierId: null };
    expect(await withTenant(t.tenantId, async (tx) => (await markupChooser(tx, { office: { markupBp: 800 } }))(f))).toEqual({ bp: 800, rule: null });
    expect(await withTenant(other.tenantId, (tx) => tx.marginRule.count())).toBe(0);
  });
});

describe("agents", () => {
  it("lose workspace permissions and the screens that show costs", () => {
    const agent = permissionsFor(ALL_PERMISSIONS, "AGENT");
    for (const p of ["rates.manage", "settings.manage", "team.manage"] as const) expect(agent.has(p)).toBe(false);
    expect(permissionsFor(ALL_PERMISSIONS, "OFFICE").size).toBe(ALL_PERMISSIONS.length);
    const hrefs = navFor(agent, "freight", true).map((i) => i.href);
    expect(hrefs).toContain("/app/quotes/instant");
    for (const h of ["/app/rates", "/app/inquiries", "/app/analytics", "/app/customers"]) expect(hrefs).not.toContain(h);
  });

  it("can't read, invent or dodge costs through the lines they save", () => {
    const known = [{ description: "Freight", quantity: 1, unitPrice: 1150, unitCost: 1000 }, { description: "BAF", quantity: 1, unitPrice: 115, unitCost: 100 }];
    expect(JSON.stringify(withoutCosts(known))).not.toContain("unitCost");
    expect(restoreCosts([{ description: "Freight", quantity: 2, unitPrice: 1, unitCost: 0 }, { description: "Customs", quantity: 1, unitPrice: 50, unitCost: 1 }], [known[0]!])).toEqual([{ description: "Freight", quantity: 2, unitPrice: 1, unitCost: 1000 }, { description: "Customs", quantity: 1, unitPrice: 50 }]);
    expect(restoreCosts([{ description: "Renamed", quantity: 1, unitPrice: 1 }], [known[0]!])[0]!.unitCost).toBe(1000);
  });
});

describe("email intake", () => {
  it("cleans up whatever the model returns", () => {
    const d = readIntake({ name: " Priya\n Shah ", email: "not an email", mode: "boat", containers: 1.5, weight_kg: "12,000", volume_cbm: -3, ready_on: "2026-02-31", origin: { a: 1 }, extra: "x" });
    expect(d).toMatchObject({ name: "Priya Shah", email: "", mode: "UNSURE", containers: "", weightKg: "12000", volumeCbm: "", readyOn: "", origin: "" });
    expect(readIntake(null).mode).toBe("UNSURE");
    expect(parseSender('"Shah, Priya" <Priya@Acme.test>')).toEqual({ name: "Shah, Priya", email: "priya@acme.test" });
  });

  const env = { INBOUND_EMAIL_DOMAIN: "in.example.test", INBOUND_EMAIL_SECRET: "s", ANTHROPIC_API_KEY: "k" };
  const ai = (input: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ content: [{ type: "tool_use", input }] }))));

  it("turns a forwarded email into an inquiry and a draft quote, once, and only for a genuine address", async () => {
    for (const [k, v] of Object.entries(env)) vi.stubEnv(k, v);
    const t = await freight("Inbox");
    const { slug } = await adminDb().tenant.findUniqueOrThrow({ where: { id: t.tenantId } });
    const carrier = await withTenant(t.tenantId, async (tx) => {
      const c = await saveCarrier(tx, t.ctx, null, { name: "MSC", kind: "CARRIER", mode: "OCEAN", code: "", email: "", contactName: "", phone: "", notes: "" });
      await createRate(tx, t.ctx, rate({ carrierId: c.id }));
      await createRate(tx, t.ctx, rate({ buyAmount: 90000 }));
      return c;
    });
    expect(carrier.name).toBe("MSC");
    const to = inboundAddress(slug)!;
    expect(slugFromAddress(to)).toBe(slug);
    expect(slugFromAddress(to.replace(/\.[0-9a-f]{10}@/, ".0000000000@"))).toBeNull();
    const mail = { to, from: "Staff <me@forwarder.test>", subject: "Fwd: rate please", text: "2 x 40HC Nhava Sheva to Jebel Ali", messageId: "<1@x>" };
    ai({ name: "Priya", email: "priya@acme.test", mode: "OCEAN", origin: "Nhava Sheva", destination: "Jebel Ali", cargo: "Tiles", containers: 2, equipment: "40HC" });
    expect((await receiveEmail(mail)).status).toBe("ignored"); // off until switched on
    await withTenant(t.tenantId, (tx) => setTenantSetting(tx, t.tenantId, "emailIntakeEnabled", true));
    expect((await receiveEmail(mail)).status).toBe("created");
    expect((await receiveEmail(mail)).status).toBe("duplicate");
    const d = await withTenant(t.tenantId, async (tx) => ({ i: await tx.inquiry.findMany(), q: await tx.quote.findMany() }));
    expect(d.i).toHaveLength(1);
    expect(d.i[0]).toMatchObject({ email: "priya@acme.test", source: "EMAIL", status: "NEW", containers: 2 });
    expect(d.q).toHaveLength(1);
    expect(d.q[0]).toMatchObject({ status: "DRAFT", total: 207000, costTotal: 180000, customerEmail: "priya@acme.test" });
  });

  it("keeps the lead when the AI fails", async () => {
    const t = await freight("InboxDown");
    const { slug } = await adminDb().tenant.findUniqueOrThrow({ where: { id: t.tenantId } });
    await withTenant(t.tenantId, (tx) => setTenantSetting(tx, t.tenantId, "emailIntakeEnabled", true));
    vi.stubGlobal("fetch", vi.fn(async () => new Response("down", { status: 500 })));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    expect((await receiveEmail({ to: inboundAddress(slug)!, from: "Bob <bob@x.test>", subject: "Quote?", text: "hello" })).status).toBe("created");
    const [i] = await withTenant(t.tenantId, (tx) => tx.inquiry.findMany());
    expect(i).toMatchObject({ name: "Bob", email: "bob@x.test", origin: "Not stated", mode: "UNSURE", cargo: "Quote?" });
    expect(i!.sourceText).toContain("hello");
    expect(await withTenant(t.tenantId, (tx) => tx.quote.count())).toBe(0);
  });

  it("drafts at the rate a customer chose, never at one that isn't there", async () => {
    const t = await freight("Chosen");
    const res = await withTenant(t.tenantId, async (tx) => {
      const dear = await createRate(tx, t.ctx, rate({ buyAmount: 200000 }));
      await createRate(tx, t.ctx, rate());
      const i = await createInquiry(tx, { ...t.ctx, source: "PORTAL" }, { name: "P", email: "p@x.test", mode: "OCEAN", origin: "Nhava Sheva", destination: "Jebel Ali", cargo: "x", containers: 1 });
      return { a: await draftQuoteForInquiry(tx, t.ctx, i.id, { timeZone: "UTC", rateId: dear.id }), b: await draftQuoteForInquiry(tx, t.ctx, i.id, { timeZone: "UTC", rateId: t.tenantId }) };
    });
    expect(res.a?.costTotal).toBe(200000);
    expect(res.b).toBeNull();
  });
});

describe("booking and files", () => {
  async function accepted(label: string) {
    const t = await freight(label);
    const me = { pid: "p", tenantId: t.tenantId, email: "priya@acme.test", name: "Priya", company: "Acme" };
    const q = await withTenant(t.tenantId, async (tx) => {
      const q = await createQuote(tx, t.ctx, quote());
      await markQuoteSent(tx, t.ctx, q.id);
      return q;
    });
    const res = await withTenant(t.tenantId, (tx) => respondToQuote(tx, me, q.id, true, "2026-06-01"));
    if (!res.ok || !res.shipmentId) throw new Error("not accepted");
    return { t, me, id: res.shipmentId };
  }
  const details = { shipper: party("Acme", "priya@acme.test"), consignee: party("Bolt", "bolt@x.test"), goods: "Ceramic tiles", customerRef: "PO-1", readyOn: "2026-06-10", notes: "" };

  it("lets the quoted customer book until the cargo moves; the consignee can only look", async () => {
    const { t, me, id } = await accepted("Book");
    expect((await withTenant(t.tenantId, (tx) => saveBookingDetails(tx, me, id, details))).ok).toBe(true);
    const s = await withTenant(t.tenantId, (tx) => tx.shipment.findUniqueOrThrow({ where: { id }, include: { packages: true } }));
    expect(s).toMatchObject({ goods: "Ceramic tiles", customerRef: "PO-1" });
    expect(s.packages[0]!.description).toBe("Ceramic tiles");
    const bolt = { ...me, email: "bolt@x.test" };
    expect((await withTenant(t.tenantId, (tx) => portalShipment(tx, bolt.email, id)))?.canBook).toBe(false);
    expect((await withTenant(t.tenantId, (tx) => saveBookingDetails(tx, bolt, id, details))).ok).toBe(false);
    expect(await withTenant(t.tenantId, (tx) => portalShipment(tx, "stranger@x.test", id))).toBeNull();
    expect(await withTenant(t.tenantId, (tx) => pushShipmentEvent(tx, t.ctx, id, { status: "PICKED_UP", location: "Mundra" }))).toEqual({ ok: true, status: "PICKED_UP" });
    expect((await withTenant(t.tenantId, (tx) => saveBookingDetails(tx, me, id, details))).ok).toBe(false);
    expect((await withTenant(t.tenantId, (tx) => pushShipmentEvent(tx, t.ctx, id, { status: "DELIVERED" }))).ok).toBe(false);
    expect((await withTenant(t.tenantId, (tx) => pushShipmentEvent(tx, t.ctx, id, { note: "Flight delayed" }))).ok).toBe(true);
  });

  it("stores files and shows each only to those who may see it", async () => {
    const { t, me, id } = await accepted("Files");
    const other = await freight("FilesOther");
    const office = await withTenant(t.tenantId, (tx) => saveOffice(tx, t.ctx, null, { name: "Agent", code: "", kind: "AGENT", country: "", email: "", markupBp: null }));
    const yes = async () => true;
    const add = (name: string, owner: Parameters<typeof addShipmentFile>[3]) => addShipmentFile(t.tenantId, id, new File(["%PDF-1"], name), owner, yes);
    const hidden = await add("cost.pdf", { actorId: t.ownerUserId, shared: false });
    const shared = await add("bol.pdf", { actorId: t.ownerUserId, shared: true });
    const mine = await add("../..//inv\"oice.pdf", { portalEmail: me.email });
    if (!hidden.ok || !shared.ok || !mine.ok) throw new Error("upload failed");
    expect(mine.name).toBe("invoice.pdf");
    expect((await add("run.exe", { portalEmail: me.email })).ok).toBe(false);
    expect((await addShipmentFile(t.tenantId, id, new File(["x"], "a.pdf"), { portalEmail: "z@x.test" }, async () => false)).ok).toBe(false);

    const sees = async (email: string) => (await withTenant(t.tenantId, (tx) => portalShipment(tx, email, id)))!.files.map((f) => f.name).sort();
    expect(await sees(me.email)).toEqual(["bol.pdf", "invoice.pdf"]);
    await withTenant(t.tenantId, (tx) => saveBookingDetails(tx, me, id, details));
    expect(await sees("bolt@x.test")).toEqual(["bol.pdf"]);
    // Row-level security: another workspace, or another office, finds nothing and can add nothing.
    expect(await withTenant(other.tenantId, (tx) => tx.shipmentFile.count())).toBe(0);
    expect(await withTenant({ tenantId: t.tenantId, officeId: office.id }, (tx) => tx.shipmentFile.count())).toBe(0);
    expect((await addShipmentFile({ tenantId: t.tenantId, officeId: office.id }, id, new File(["x"], "a.pdf"), { actorId: t.ownerUserId, shared: false }, yes)).ok).toBe(false);

    const key = (await withTenant(t.tenantId, (tx) => tx.shipmentFile.findUniqueOrThrow({ where: { id: hidden.id } }))).storageKey;
    expect((await getFile(key))?.toString()).toBe("%PDF-1");
    expect(await deleteShipmentFile(other.tenantId, other.ownerUserId, hidden.id)).toBe(false);
    expect(await deleteShipmentFile(t.tenantId, t.ownerUserId, hidden.id)).toBe(true);
    expect(await getFile(key)).toBeNull();
  });

  it("checks names, types and sizes, and always serves a download", () => {
    expect(checkFile("a.html", 5).ok).toBe(false);
    expect(checkFile("a.constructor", 5).ok).toBe(false);
    expect(checkFile("a.pdf", 9 * 1024 * 1024).ok).toBe(false);
    expect(checkFile("a.PDF", 5)).toMatchObject({ mimeType: "application/pdf" });
    const h = downloadHeaders("प्रमाण.pdf", "application/pdf", 3);
    expect(h["Content-Disposition"]).toMatch(/^attachment; filename="_+\.pdf"; filename\*=UTF-8''%/);
    expect(() => new Response("x", { headers: h })).not.toThrow();
  });

  it("uses an S3 bucket when one is set, with signed requests", async () => {
    const store = new Map<string, Buffer>();
    const auth: string[] = [];
    const server = createServer((req, res) => {
      auth.push(req.headers.authorization ?? "");
      const chunks: Buffer[] = [];
      req.on("data", (c: Buffer) => chunks.push(c)).on("end", () => {
        if (req.method === "PUT") store.set(req.url!, Buffer.concat(chunks));
        if (req.method === "DELETE") store.delete(req.url!);
        const hit = store.get(req.url!);
        res.statusCode = req.method === "GET" && !hit ? 404 : 200;
        res.end(req.method === "GET" ? hit : undefined);
      });
    });
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    vi.stubEnv("FILES_S3_ENDPOINT", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    vi.stubEnv("FILES_S3_BUCKET", "b");
    vi.stubEnv("FILES_S3_KEY_ID", "id");
    vi.stubEnv("FILES_S3_SECRET", "secret");
    const key = "0b8f6a52-6f0f-4a0e-9d4e-3f5f1f3c2a11/1b8f6a52-6f0f-4a0e-9d4e-3f5f1f3c2a11";
    await putFile(key, Buffer.from("hello"), "text/plain");
    expect([...store.keys()]).toEqual([`/b/${key}`]);
    expect((await getFile(key))?.toString()).toBe("hello");
    await removeFile(key);
    expect(await getFile(key)).toBeNull();
    expect(auth.every((a) => a.startsWith("AWS4-HMAC-SHA256 Credential=id/"))).toBe(true);
    await expect(putFile("../../etc/passwd", Buffer.from("x"), "text/plain")).rejects.toThrow();
    for (const k of ["FILES_S3_ENDPOINT", "FILES_S3_BUCKET", "FILES_S3_KEY_ID", "FILES_S3_SECRET"]) vi.stubEnv(k, "");
    server.close();
  });

  it("reopening and accepting again reuses the same shipment", async () => {
    const { t, id } = await accepted("Again");
    const q = await withTenant(t.tenantId, (tx) => tx.quote.findFirstOrThrow());
    expect(await withTenant(t.tenantId, (tx) => createShipmentFromQuote(tx, t.ctx, q.id))).toEqual({ id, created: false });
  });
});
