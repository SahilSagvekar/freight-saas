import {
  Clock,
  FileText,
  Inbox,
  MapPin,
  Package,
  Plane,
  Receipt,
  ShieldCheck,
  Ship,
  Tag,
  Truck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { FREIGHT_PLAN, PRICING, TRIAL_DAYS } from "@/lib/plans";

/* The words on the marketing pages, in one place so each page only lays them out. */

export type Feature = { id: string; short?: string; icon: LucideIcon; title: string; text: string; points: string[] };

/** The six parts of the product. Home shows them as a preview; Solutions explains each one. */
export const PARTS: Feature[] = [
  { id: "inquiries", icon: Inbox, title: "Website inquiries", text: "A quote-request form for your own website. Requests land in one inbox with route, cargo and weight already filled in.", points: ["Embed it with one line of code", "New / Quoted / Won / Lost statuses", "Private notes your customer never sees"] },
  { id: "quotes", icon: Tag, title: "Quotes", text: "Build a priced quote from the inquiry in minutes: charges, tax, currency and a valid-until date.", points: ["Line items in any currency", "Tax inclusive or exclusive", "One click turns it into a shipment"] },
  { id: "shipments", icon: Package, title: "Shipments", text: "The accepted quote becomes the job. Parties, packages, container, carrier and status history in one record.", points: ["Shipper, consignee and notify party", "Package lines with sizes and weights", "Full status history with locations"] },
  { id: "documents", icon: FileText, title: "Documents and labels", text: "Bill of Lading, HAWB or road note, packing list, commercial invoice and QR cargo labels, filled in for you.", points: ["Your company details and terms printed", "Print or download as PDF", "Labels numbered piece by piece"] },
  { id: "tracking", icon: MapPin, title: "Customer tracking", text: "Customers follow a link or scan the label to see where their cargo is, so they stop calling you.", points: ["No login needed for your customer", "Optional email on each status change", "Shows status only, never prices"] },
  { id: "invoices", icon: Receipt, title: "Invoices", text: "Invoice straight from the shipment, with due dates, overdue flags and paid status at a glance.", points: ["Unpaid, paid and void", "Overdue invoices flagged", "Export to CSV for your accountant"] },
];

/** Who it is for, by the freight they move. */
export const MODES: Feature[] = [
  { id: "ocean", short: "Ocean", icon: Ship, title: "Ocean forwarders and NVOCCs", text: "Run FCL and LCL jobs without retyping the Bill of Lading for every customer.", points: ["House and master B/L numbers", "Container and seal on every document", "Cubic metres worked out per line"] },
  { id: "air", short: "Air", icon: Plane, title: "Air freight", text: "Quote, book and label air cargo from one record, with the weights done for you.", points: ["HAWB and MAWB references", "Chargeable weight at 167 kg per m³", "Numbered, QR-coded labels"] },
  { id: "road", short: "Road", icon: Truck, title: "Road and cross-border", text: "Door-to-door jobs with the same paperwork, labels and tracking as everything else.", points: ["Road consignment notes", "Pickup and delivery status", "Tracking link for your customer"] },
  { id: "small-teams", short: "Small teams", icon: Users, title: "Small teams moving off spreadsheets", text: "Replace Word templates, Excel and long email threads in an afternoon.", points: ["Import past jobs from a spreadsheet", "Roles for sales, ops and accounts", `Up to ${FREIGHT_PLAN.maxUsers} people on one flat price`] },
];

/** The same product seen from each desk in a forwarding office. */
export const DESKS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: Inbox, title: "Sales", text: "Website inquiries land in one inbox and become quotes in minutes." },
  { icon: FileText, title: "Operations", text: "Shipments, packages, parties and status in one place, with documents that fill themselves in." },
  { icon: MapPin, title: "Customer service", text: "Customers follow a tracking link or scan the label instead of calling you." },
  { icon: Receipt, title: "Accounts", text: "Invoices made from the shipment, with due dates, overdue flags and paid status." },
];

export const REASONS: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: FileText, title: "One record. Zero retyping.", text: "Enter the shipper, consignee and packages once. Every document and every status update reads from the same job." },
  { icon: Clock, title: "Live in an afternoon.", text: "Sign up, add your company details and terms, and send your first quote the same day. No implementation project." },
  { icon: ShieldCheck, title: "Your data, kept apart.", text: "Each company is separated inside the database itself, not just in the app. Export everything to CSV whenever you like." },
  { icon: Users, title: "One price for the team.", text: `$${PRICING.standardUsd}/month for up to ${FREIGHT_PLAN.maxUsers} people. No per-user fees, no setup fee, no modules to unlock.` },
];

/** The five steps of a job, with what the team does and what the customer sees. */
export const FLOW = [
  { title: "Inquiry", short: "Arrives from the form on your website.", team: "A request arrives from the form on your website with route, cargo, weight and ready date. It lands in your inbox as New.", customer: "Fills in a short form on your site and gets a confirmation email." },
  { title: "Quote", short: "Priced from the inquiry, sent to the customer.", team: "Open the inquiry and build the quote: charge lines, tax, currency and how long the price is valid.", customer: "Receives a clear, branded quote to accept." },
  { title: "Shipment", short: "The accepted quote becomes the job.", team: "The accepted quote becomes the shipment. Add the consignee, packages, container or flight, and the job is set.", customer: "Hands over the cargo." },
  { title: "Tracking", short: "Picked up, in transit, arrived, delivered.", team: "Move the status along: picked up, in transit, arrived, cleared, delivered. Optionally email the customer at each step.", customer: "Follows a tracking link, or scans the QR code on the label." },
  { title: "Invoice", short: "Made from the shipment, then marked paid.", team: "Create the invoice from the shipment with a due date, then mark it paid. Overdue ones are flagged for you.", customer: "Gets the invoice with a clear due date." },
];

export const ONBOARDING = [
  { title: "Sign up", text: `Create your workspace in a minute. ${TRIAL_DAYS}-day free trial, no card.` },
  { title: "Add your details", text: "Company address, tax number, currency, time zone and the legal terms printed on your documents." },
  { title: "Bring your jobs", text: "Import open shipments from a spreadsheet, or start fresh with the next inquiry." },
  { title: "Invite your team", text: "Add sales, operations and accounts. Each person gets their own sign-in link." },
];

export const COMPARE = [
  { q: "Time to get started", suite: "Often weeks of setup and training", sheets: "Today", us: "An afternoon" },
  { q: "Typing per job", suite: "Once, across many screens", sheets: "Again for every document", us: "Once" },
  { q: "Customer tracking", suite: "Usually an extra module", sheets: "Phone calls and emails", us: "A link and a QR code" },
  { q: "Who it's built for", suite: "Large, multi-office networks", sheets: "Anyone, with a lot of copying", us: "Teams of 2 to 20" },
  { q: "Cost", suite: "Priced for large forwarders", sheets: "Free, plus your hours", us: `$${PRICING.standardUsd}/month, flat` },
];

export const FAQ = [
  { q: "What does it cost, and what happens after the trial?", a: `You get ${TRIAL_DAYS} days free with no card. After that it is $${PRICING.standardUsd}/month for your whole team (up to ${FREIGHT_PLAN.maxUsers} people). Founding customers pay $${PRICING.introUsd}/month for their first ${PRICING.introCycles * 30} days, then $${PRICING.standardUsd}/month, and that price stays. If you don't subscribe, your account becomes read-only and your data stays safe and exportable.` },
  { q: "Can we cancel, and is there a refund?", a: "Cancel any time from the billing page. Every payment has our 30-day money-back guarantee: if Harborline isn't working for you, email us within 30 days of paying and we'll refund that payment." },
  { q: "Can we use our own wording on the Bill of Lading?", a: "Yes. Your company details and legal terms are set once in Settings and printed on every document." },
  { q: "Does it file customs declarations?", a: "No. It produces the commercial invoice and packing list with HS codes and values, which you then use with your customs broker or system." },
  { q: "Is our data kept separate from other companies?", a: "Yes. Separation is enforced inside the database itself, not just in the app, so one company can never see another's shipments." },
  { q: "Can we bring in our existing jobs, and get our data out?", a: "Yes. Import shipments from a spreadsheet, and export shipments and inquiries to CSV whenever you like." },
  { q: "Does it work with our currency and time zone?", a: "Yes. Each company sets its own currency and time zone when it signs up." },
];
