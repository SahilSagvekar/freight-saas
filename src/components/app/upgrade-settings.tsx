import { ActionForm } from "@/components/app/action-form";
import { LinkActionForm } from "@/components/app/link-action-form";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input } from "@/components/ui/field";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { formatDateTime } from "@/lib/format";
import type { TenantConfig } from "@/server/shared";
import { createApiKeyAction, revokeApiKeyAction, saveEmailIntakeSettingsAction, saveCalculatorSettingsAction, savePortalSettingsAction, savePricingSettingsAction, saveTrackingSettingsAction } from "@/server/upgrade-settings-actions";

type Key = { id: string; name: string; prefix: string; lastUsedAt: Date | null; revokedAt: Date | null; createdAt: Date };

/** Pricing, customer portal, calculator, tracking and API settings for freight workspaces. */
export function UpgradeSettings({ config, base, slug, keys, integrations }: { config: TenantConfig; base: string; slug: string; keys: Key[]; integrations: { inbox: string | null; ai: boolean; tracking: boolean; liveRates: string | null; mail: boolean } }) {
  const calculatorUrl = `${base}/calculate/${slug}`;
  const embed = `<iframe src="${calculatorUrl}" title="Freight price calculator" width="100%" height="900" style="border:0;max-width:720px"></iframe>`;
  return (
    <>
      <Card id="pricing">
        <CardHeader title="Pricing" description="How instant quotes turn your buy rates into sell prices." />
        <CardBody>
          <ActionForm action={savePricingSettingsAction} reset={false} submitLabel="Save">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Default markup (%)" htmlFor="pr-mk" hint="Added to the cost of every line. Offices can have their own."><Input id="pr-mk" name="markup" inputMode="decimal" defaultValue={config.defaultMarkupBp / 100} /></Field>
              <Field label="Minimum margin (%)" htmlFor="pr-min" hint="Quotes below this gross margin can't be sent. 0 turns the check off."><Input id="pr-min" name="minMargin" inputMode="decimal" defaultValue={config.minMarginBp / 100} /></Field>
            </div>
          </ActionForm>
        </CardBody>
      </Card>

      <Card id="email">
        <CardHeader title="Email to quote" description="Turn a customer's email into an inquiry with a draft quote. Paste one under Inquiries → Add from email, or forward it to your own address." />
        <CardBody className="space-y-3">
          {!integrations.ai && <Alert tone="info">AI reading isn&apos;t set up on this server, so details have to be typed in by hand.</Alert>}
          {integrations.inbox ? (
            <>
              <ActionForm action={saveEmailIntakeSettingsAction} reset={false} submitLabel="Save"><Checkbox name="enabled" label="Turn my inquiry address on" defaultChecked={config.emailIntakeEnabled} /></ActionForm>
              {config.emailIntakeEnabled && <p className="text-sm">Forward price requests to <span className="break-all font-medium">{integrations.inbox}</span>. Nobody is answered automatically: you check the draft and send it.</p>}
            </>
          ) : <p className="text-sm text-muted">Forwarding isn&apos;t set up on this server yet. Pasting works.</p>}
        </CardBody>
      </Card>

      <Card id="portal">
        <CardHeader title="Customer portal" description="Customers sign in to see their quotes, shipments and invoices, accept quotes and ask for prices." />
        <CardBody className="space-y-3">
          <ActionForm action={savePortalSettingsAction} reset={false} submitLabel="Save" className="space-y-2">
            <Checkbox name="enabled" label="Turn the customer portal on" defaultChecked={config.portalEnabled} />
            <Checkbox name="prices" label="Let customers see instant prices from my rates (sell prices only)" defaultChecked={config.portalShowPrices} />
          </ActionForm>
          {config.portalEnabled && <p className="text-sm">Portal: <a className="break-all font-medium text-brand-700 underline" href={`${base}/portal/${slug}`}>{`${base}/portal/${slug}`}</a> · invite customers under <a href="/app/customers" className="underline">Customer portal</a>.</p>}
        </CardBody>
      </Card>

      <Card id="calculator">
        <CardHeader title="Website price calculator" description="A free calculator for your website: visitors get an instant estimate from your rates and leave their details. Requests land in Inquiries." />
        <CardBody className="space-y-3">
          <ActionForm action={saveCalculatorSettingsAction} reset={false} submitLabel="Save"><Checkbox name="enabled" label="Turn the calculator on" defaultChecked={config.calculatorEnabled} /></ActionForm>
          {config.calculatorEnabled && (
            <div className="space-y-2 border-t border-line pt-3 text-sm">
              <p>Calculator: <a className="break-all font-medium text-brand-700 underline" href={calculatorUrl}>{calculatorUrl}</a></p>
              <pre className="overflow-x-auto rounded-lg bg-canvas p-3 text-xs"><code>{embed}</code></pre>
            </div>
          )}
        </CardBody>
      </Card>

      <Card id="tracking">
        <CardHeader title="Live tracking" description="Container tracking from the shipping lines, on ocean shipments." />
        <CardBody className="space-y-3">
          {!integrations.tracking && <Alert tone="info">Live tracking isn&apos;t switched on for this server yet. Your provider adds it with a Terminal49 key.</Alert>}
          <ActionForm action={saveTrackingSettingsAction} reset={false} submitLabel="Save">
            <Field label="Numbers tracked per month" htmlFor="tr-lim" hint="Each tracked number costs money with the provider. Tracking stops starting new numbers above this." className="max-w-xs"><Input id="tr-lim" name="limit" type="number" min={0} defaultValue={config.trackingMonthlyLimit} /></Field>
          </ActionForm>
        </CardBody>
      </Card>

      <Card id="api">
        <CardHeader title="API keys" description="Connect your own systems: read shipments, quotes and invoices, look up prices, and send in quote requests. Keys act for the whole workspace." />
        <CardBody className="space-y-4">
          <LinkActionForm action={createApiKeyAction} submitLabel="Create key">
            <Field label="Name" htmlFor="ak-n" hint="What it's for, e.g. Website or Accounting sync." className="max-w-sm"><Input id="ak-n" name="name" maxLength={80} required /></Field>
          </LinkActionForm>
          <p className="text-sm text-muted">Endpoints (send <code>Authorization: Bearer &lt;key&gt;</code>): <code>GET /api/v1/shipments</code>, <code>GET /api/v1/shipments/:id</code>, <code>GET /api/v1/quotes</code>, <code>GET /api/v1/invoices</code>, <code>GET /api/v1/rates</code>, <code>GET /api/v1/prices</code>, <code>POST /api/v1/inquiries</code>. Money is in minor units (cents). 600 requests a minute per key.</p>
        </CardBody>
        {keys.length > 0 && (
          <Table>
            <thead><tr><Th>Name</Th><Th>Key</Th><Th>Last used</Th><Th /></tr></thead>
            <tbody>
              {keys.map((k) => (
                <Tr key={k.id} className={k.revokedAt ? "opacity-60" : undefined}>
                  <Td>{k.name}</Td>
                  <Td><code className="text-xs">{k.prefix}…</code></Td>
                  <Td className="text-sm text-muted">{k.lastUsedAt ? formatDateTime(k.lastUsedAt) : "Never"}</Td>
                  <Td>{k.revokedAt ? <Badge>Revoked</Badge> : (
                    <ActionForm action={revokeApiKeyAction} reset={false} submitLabel="Revoke" className="[&>button]:mt-0 [&>button]:px-2 [&>button]:py-1 [&>button]:text-xs"><input type="hidden" name="id" value={k.id} /></ActionForm>
                  )}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>

      <Card>
        <CardHeader title="Connections on this server" description="Set by whoever runs Harborline for you." />
        <CardBody className="grid gap-2 text-sm sm:grid-cols-2">
          <span>AI rate-sheet reading: <Badge tone={integrations.ai ? "ok" : "neutral"}>{integrations.ai ? "On" : "Off"}</Badge></span>
          <span>Live tracking: <Badge tone={integrations.tracking ? "ok" : "neutral"}>{integrations.tracking ? "On" : "Off"}</Badge></span>
          <span>Live rates: <Badge tone={integrations.liveRates ? "ok" : "neutral"}>{integrations.liveRates ?? "Off"}</Badge></span>
          <span>Email: <Badge tone={integrations.mail ? "ok" : "neutral"}>{integrations.mail ? "On" : "Off"}</Badge></span>
        </CardBody>
      </Card>
    </>
  );
}
