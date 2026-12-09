"use client";

import { useActionState, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/field";
import { LABELS } from "@/lib/types";
import { inr, todayISO } from "@/lib/format";
import { addPayment } from "@/app/(app)/bookings/actions";
import type { ActionState } from "@/app/(app)/enquiries/actions";

export interface PayTarget { id: number; booking_no: number; customer_name: string; balance: number; depositDue: number; status: string }

/** Shared "Record payment" form. Pass one booking (detail page) or a list to choose from (Payments page). */
export function PaymentForm({ targets, initialId, onDone }: { targets: PayTarget[]; initialId?: number; onDone: () => void }) {
  const [bookingId, setBookingId] = useState<number>(initialId ?? targets[0]?.id ?? 0);
  const target = targets.find((t) => t.id === bookingId);
  const [kind, setKind] = useState("instalment");
  const [amount, setAmount] = useState<string>("");
  const [state, action, pending] = useActionState(async (p: ActionState, fd: FormData) => {
    const r = await addPayment(bookingId, p, fd);
    if (r?.ok) { toast.success("Payment recorded"); onDone(); }
    return r;
  }, null);

  const balance = target?.balance ?? 0;
  const depositDue = target?.depositDue ?? 0;
  const quick: { label: string; value: number }[] = [];
  if (kind === "advance" || kind === "instalment") {
    if (balance > 0) quick.push({ label: `Full balance ${inr(balance)}`, value: balance });
    if (balance > 0 && kind === "advance") quick.push({ label: `Half ${inr(Math.round(balance / 2))}`, value: Math.round(balance / 2) });
  }
  if (kind === "deposit" && depositDue > 0) quick.push({ label: `Deposit due ${inr(depositDue)}`, value: depositDue });

  return (
    <form action={action} className="space-y-3">
      {targets.length > 1 ? (
        <Field label="Booking" required>
          <Select value={bookingId} onChange={(e) => { setBookingId(Number(e.target.value)); setAmount(""); }} required>
            {targets.map((t) => <option key={t.id} value={t.id}>#{t.booking_no} · {t.customer_name} · {t.balance > 0 ? `balance ${inr(t.balance)}` : "paid"}</option>)}
          </Select>
        </Field>
      ) : target ? (
        <p className="rounded-md bg-surface-2 px-3 py-2 text-sm">#{target.booking_no} · {target.customer_name} · balance <b className="num">{inr(balance)}</b>{depositDue > 0 ? <> · deposit due <b className="num">{inr(depositDue)}</b></> : null}</p>
      ) : null}
      <Field label="Type">
        <Select name="kind" value={kind} onChange={(e) => { setKind(e.target.value); setAmount(""); }}>
          {Object.entries(LABELS.paymentKind).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Field>
      {quick.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {quick.map((q) => (
            <button key={q.label} type="button" onClick={() => setAmount(String(q.value))} className={`rounded-full border px-3 py-1 text-xs font-medium cursor-pointer ${amount === String(q.value) ? "border-accent bg-accent-soft text-accent" : "border-line-2 hover:bg-surface-2"}`}>{q.label}</button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount (₹)" required><Input name="amount" type="number" min={1} inputMode="numeric" placeholder="0" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus /></Field>
        <Field label="Date" required><Input name="paid_on" type="date" defaultValue={todayISO()} required /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Mode"><Select name="mode" defaultValue="upi">{Object.entries(LABELS.paymentMode).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
        <Field label="Cheque no. / UPI ref / bank"><Input name="reference" /></Field>
      </div>
      <Field label="Notes"><Input name="notes" /></Field>
      {target?.status === "tentative" && (kind === "advance" || kind === "instalment") && <p className="text-xs text-muted">{Number(amount) >= balance && balance > 0 ? "This settles the balance – the booking becomes Confirmed." : "Booking stays Blocked until the full amount is received."}</p>}
      {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end"><Button type="submit" disabled={pending || !bookingId}>{pending ? "Saving…" : "Save payment"}</Button></div>
    </form>
  );
}
