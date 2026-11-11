import { LegalShell, contactEmail } from "../legal-shell";

export const metadata = { title: "Terms of service" };

export default function TermsPage() {
  return (
    <LegalShell title="Terms of service" updated="November 2026">
      <p>These terms cover your use of Harborline, software for freight forwarders to manage inquiries, quotes, shipments, shipping documents, tracking and invoices. By creating an account you agree to them on behalf of your business.</p>
      <h2>Your account</h2>
      <ul>
        <li>You are responsible for the people you add and for keeping sign-in links and passwords private.</li>
        <li>You must give accurate details and be allowed to act for the business you sign up.</li>
      </ul>
      <h2>Your data</h2>
      <p>Shipments, customer details, documents and prices you enter belong to you. We use them only to run the service for you. You can export them at any time and ask us to delete them when you leave.</p>
      <h2>Subscriptions and payment</h2>
      <ul>
        <li>Every new account starts with a 14-day free trial. No card is needed. If you don&apos;t subscribe when it ends, the account becomes read-only and your data is kept.</li>
        <li>The Freight plan is $149 per month for your team. Founding customers pay $49 per month for their first 60 days and $149 per month after that, for as long as they stay subscribed. Prices are in US dollars; taxes are added where required.</li>
        <li>Plans renew monthly until cancelled. Cancel any time from the billing page; access continues to the end of the paid period.</li>
        <li>Payments are processed by our payment provider, which acts as the seller of record and may show its own name on your statement.</li>
        <li>If a payment fails we will email you. After a grace period the account becomes read-only, and your data is kept.</li>
      </ul>
      <h2>Refunds</h2>
      <p>Every payment has a 30-day money-back guarantee. If Harborline isn&apos;t working for you, email us within 30 days of the payment and we will refund it in full. After 30 days, payments are not refundable, but you can cancel at any time and will not be charged again. Refunds go back to the original payment method.</p>
      <h2>Your documents and compliance</h2>
      <p>Harborline helps you prepare documents and keep records. You are responsible for the accuracy of what you enter and issue, including Bills of Lading, commercial invoices, HS codes, declared values and dangerous goods information, and for meeting customs, carrier and licensing rules. Harborline does not file customs declarations and does not supply legal terms for your documents.</p>
      <h2>Availability</h2>
      <p>We work to keep the service available, but we cannot promise it will never be interrupted. We are not liable for losses caused by interruptions beyond our reasonable control.</p>
      <h2>Ending the agreement</h2>
      <p>You can stop using the service at any time. We may suspend an account that breaks these terms or is used unlawfully.</p>
      <h2>Contact</h2>
      <p>Questions: <a className="text-brand-700 underline" href={`mailto:${contactEmail()}`}>{contactEmail()}</a></p>
    </LegalShell>
  );
}