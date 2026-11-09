"use client";

import { useActionState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { SubmitButton } from "@/components/ui/submit-button";
import { FREIGHT_PLAN, PRICING } from "@/lib/plans";
import { manageBillingAction, subscribeAction, type BillingActionState } from "@/server/billing-actions";

export function BillingActions({ hasCustomer, active, founding, locked, configured }: { hasCustomer: boolean; active: boolean; founding: boolean; locked: boolean; configured: boolean }) {
  const [state, action] = useActionState<BillingActionState, FormData>(subscribeAction, {});
  if (!configured && !active) return <Alert tone="info" title="Billing isn't switched on yet">Contact support to subscribe.</Alert>;
  return (
    <>
      {active && hasCustomer && (
        <Card>
          <CardHeader title="Payment details" description="Update your card, download invoices or cancel." />
          <CardBody><form action={manageBillingAction}><Button type="submit" variant="secondary">Manage billing</Button></form></CardBody>
        </Card>
      )}
      {!active && (
        <Card className={locked ? "border-brand-500" : undefined}>
          <CardHeader title={locked ? "Continue with Harborline" : `${FREIGHT_PLAN.name} plan`} description="Monthly. Cancel any time. Your data stays safe either way." />
          <CardBody>
            <form action={action} className="space-y-4">
              {state.error && <Alert tone="error">{state.error}</Alert>}
              <div>
                {founding ? (
                  <>
                    <p className="text-2xl font-semibold">${PRICING.introUsd}<span className="text-base font-normal text-muted">/month for {PRICING.introCycles * 30} days</span></p>
                    <p className="text-sm text-muted">Founding price. Then ${PRICING.standardUsd}/month.</p>
                  </>
                ) : (
                  <p className="text-2xl font-semibold">${PRICING.standardUsd}<span className="text-base font-normal text-muted">/month</span></p>
                )}
              </div>
              <ul className="list-disc space-y-1 pl-5 text-sm">{FREIGHT_PLAN.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <SubmitButton pendingText="Opening checkout…">Continue to payment</SubmitButton>
            </form>
          </CardBody>
        </Card>
      )}
    </>
  );
}
