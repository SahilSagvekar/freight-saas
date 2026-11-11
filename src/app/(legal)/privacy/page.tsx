import { LegalShell, contactEmail } from "../legal-shell";

export const metadata = { title: "Privacy policy" };

export default function PrivacyPage() {
  return (
    <LegalShell title="Privacy policy" updated="November 2026">
      <p>This explains what Harborline stores and why. We keep it short because we collect little.</p>
      <h2>What we store</h2>
      <ul>
        <li><strong>Team members:</strong> name, email, role, and a salted hash of the password (we cannot read it).</li>
        <li><strong>Shipments and documents:</strong> customer, shipper and consignee names and contact details, cargo descriptions, weights, HS codes and values that your staff or customers enter, including through your website inquiry form.</li>
        <li><strong>Records:</strong> an audit trail of who changed what, and basic sign-in throttling counters.</li>
        <li><strong>Payments:</strong> card details go straight to our payment provider and never touch our servers.</li>
      </ul>
      <h2>Who can see it</h2>
      <p>Each company&apos;s data is separated from every other company&apos;s in the database itself. Only people your owner adds can see it. We access it only to fix a problem you ask us to look at.</p>
      <h2>Who we share it with</h2>
      <p>Service providers that run the product for us: hosting, email delivery, payment processing and error reporting. Error reports contain no passwords, cookies or shipment details.</p>
      <h2>How long we keep it</h2>
      <p>While your account is active. After you leave, we delete your data on request, and from backups within 30 days.</p>
      <h2>Your rights</h2>
      <p>You can ask us to export, correct or delete your data. Your own customers should ask you, as you are responsible for the records you keep about them; we will help you respond.</p>
      <h2>Contact</h2>
      <p><a className="text-brand-700 underline" href={`mailto:${contactEmail()}`}>{contactEmail()}</a></p>
    </LegalShell>
  );
}
