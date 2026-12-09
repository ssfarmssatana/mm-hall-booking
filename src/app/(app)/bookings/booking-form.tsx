"use client";

import { useActionState, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { GUEST_SLABS, LABELS, type Booking, type Hall, type RatePlan, type BookingSession } from "@/lib/types";
import { inr, splitISO, todayISO } from "@/lib/format";
import { PlanPicker, type PlanChoice } from "@/components/app/plan-picker";
import { createBooking, updateBooking } from "./actions";
import type { ActionState } from "../enquiries/actions";

function toLocalInput(iso: string) {
  const d = new Date(iso);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function BookingForm({ halls, plans, booking, gstRate, canDiscount, prefill, onDone, holdDays = 3, attendants = [] }: {
  halls: Hall[]; plans: RatePlan[]; booking?: Booking; gstRate: number; canDiscount: boolean;
  prefill?: Partial<Booking> & { enquiry_id?: number }; onDone?: () => void; holdDays?: number; attendants?: string[];
}) {
  const b = booking;
  const src = b ?? prefill;
  const action = b ? updateBooking.bind(null, b.id) : createBooking;
  const [state, formAction, pending] = useActionState(async (p: ActionState, fd: FormData) => {
    const r = await action(p, fd);
    if (r?.ok) onDone?.();
    return r;
  }, null);

  const [choice, setChoice] = useState<PlanChoice>({ category: src?.category ?? "", planId: src?.rate_plan_id ?? "", session: (src?.session as BookingSession) ?? "full_day", hallId: src?.hall_id ?? halls[0]?.id ?? "" });
  // Amounts are kept as strings so a phone keyboard can clear the field (no stuck "0").
  const [charges, setCharges] = useState<string>(src?.hall_charges != null ? String(src.hall_charges) : "");
  const [discount, setDiscount] = useState<string>(src?.member_discount ? String(src.member_discount) : "");
  const [deposit, setDeposit] = useState<string>(src?.deposit_amount != null ? String(src.deposit_amount) : "");
  const [rate, setRate] = useState<string>(String(src?.gst_rate ?? gstRate));
  const [status, setStatus] = useState<string>(b?.status ?? prefill?.status ?? "tentative");
  const [holdDefault] = useState(() => b?.tentative_expires_at ? toLocalInput(b.tentative_expires_at) : toLocalInput(new Date(Date.now() + holdDays * 86400e3).toISOString()));
  const start = b ? splitISO(b.start_at) : prefill?.start_at ? splitISO(prefill.start_at) : { date: "", time: "09:00" };
  const end = b ? splitISO(b.end_at) : prefill?.end_at ? splitISO(prefill.end_at) : { date: "", time: "14:00" };
  const [startDate, setStartDate] = useState(start.date);
  const [startTime, setStartTime] = useState(start.time);
  const [endTime, setEndTime] = useState(end.time);
  const [multiDay, setMultiDay] = useState(start.date !== end.date && !!end.date);
  const [attendedBy, setAttendedBy] = useState<string>(src?.attended_by && attendants.includes(src.attended_by) ? src.attended_by : src?.attended_by ? "__other" : "");
  const slabs = choice.category ? GUEST_SLABS[choice.category] : [];

  const calc = useMemo(() => {
    const c = Number(charges) || 0, d = Number(discount) || 0, r = Number(rate) || 0;
    const taxable = Math.max(0, c - d);
    const gst = Math.round(taxable * r) / 100;
    return { taxable, gst, total: taxable + gst, half: gst / 2, deposit: Number(deposit) || 0 };
  }, [charges, discount, rate, deposit]);

  return (
    <form action={formAction} className="space-y-5">
      {prefill?.enquiry_id && <input type="hidden" name="enquiry_id" value={prefill.enquiry_id} />}
      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="mb-3 text-sm font-semibold">Customer · आरक्षण करणाऱ्याचे नाव व पत्ता</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" required><Input name="customer_name" defaultValue={src?.customer_name} required autoFocus={!b} /></Field>
          <Field label="Mobile" required><Input name="mobile" type="tel" defaultValue={src?.mobile} required /></Field>
          <Field label="Address" className="sm:col-span-2"><Input name="address" defaultValue={src?.address ?? ""} /></Field>
          <Field label="Email"><Input name="email" type="email" defaultValue={src?.email ?? ""} /></Field>
          <Field label="Member no. (सभासद क्रमांक)" hint="Leave blank for non-members"><Input name="member_no" defaultValue={src?.member_no ?? ""} /></Field>
        </div>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="mb-3 text-sm font-semibold">Programme · कार्यक्रम</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <PlanPicker plans={plans} halls={halls} value={choice} onChange={(next, d) => {
            setChoice(next);
            if (d.rate != null) setCharges(String(d.rate));
            if (d.deposit != null) setDeposit(String(d.deposit));
            if (d.times) { setStartTime(d.times.start); setEndTime(d.times.end); }
          }} />
          <Field label="Event date" required><Input name="date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From" required><Input name="start_time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required /></Field>
            <Field label="To" required><Input name="end_time" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm sm:col-span-2">
            <input type="checkbox" checked={multiDay} onChange={(e) => setMultiDay(e.target.checked)} /> Ends on a different day
          </label>
          {multiDay && <Field label="End date"><Input name="end_date" type="date" defaultValue={end.date || startDate} /></Field>}
          <Field label="Number of guests · उपस्थिती" required hint={!choice.category ? "Choose the programme type first" : undefined}>
            <Select name="guest_slab" key={choice.category} defaultValue={src?.guest_slab ?? (slabs.length === 1 ? slabs[0] : "")} required disabled={!choice.category}>
              <option value="">Choose…</option>
              {slabs.map((g) => <option key={g} value={g}>{g} guests</option>)}
            </Select>
          </Field>
          <Field label="Programme details (optional)" hint="e.g. Reception, 1st birthday, Satyanarayan pooja">
            <Input name="programme_type" defaultValue={src?.programme_type ?? ""} />
          </Field>
          <Field label="Attended by · ग्राहकाशी बोलणारे" required>
            <Select value={attendedBy} onChange={(e) => setAttendedBy(e.target.value)} required>
              <option value="">Choose…</option>
              {attendants.map((a) => <option key={a} value={a}>{a}</option>)}
              <option value="__other">Other</option>
            </Select>
            {attendedBy === "__other" ? <Input name="attended_by" className="mt-2" placeholder="Name" defaultValue={src?.attended_by && !attendants.includes(src.attended_by) ? src.attended_by : ""} required /> : <input type="hidden" name="attended_by" value={attendedBy} />}
          </Field>
          <Field label="Booking date (register entry)"><Input name="booking_date" type="date" defaultValue={b?.booking_date ?? todayISO()} /></Field>
          {!b && (
            <Field label="Status">
              <Select name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="tentative">{LABELS.bookingStatusLong.tentative}</option>
                <option value="blocked">{LABELS.bookingStatusLong.blocked}</option>
              </Select>
            </Field>
          )}
          {status === "tentative" && (
            <Field label="Block the date until" hint="The date stays blocked for this prospect till then. It becomes Confirmed automatically when full payment is recorded.">
              <Input name="tentative_expires_at" type="datetime-local" defaultValue={holdDefault} />
            </Field>
          )}
        </div>
      </section>

      <section className="rounded-lg border border-line bg-surface p-4">
        <h3 className="mb-3 text-sm font-semibold">Charges · रक्कम</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Hall charges (₹)" required><Input name="hall_charges" type="number" min={0} inputMode="numeric" placeholder="0" value={charges} onChange={(e) => setCharges(e.target.value)} required /></Field>
          <Field label="Member discount (₹) · सभासद सवलत" hint={canDiscount ? undefined : "Only accounts/admin can apply a discount"}>
            <Input name="member_discount" type="number" min={0} inputMode="numeric" placeholder="0" value={discount} onChange={(e) => setDiscount(e.target.value)} disabled={!canDiscount} />
          </Field>
          <Field label="GST rate (%)"><Input name="gst_rate" type="number" min={0} step="0.01" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
          <Field label="Refundable security deposit (₹) · अनामत रक्कम" hint={multiDay ? "Rule: up to 3 consecutive days – one day's deposit; more than 3 days – two days' deposit" : undefined}><Input name="deposit_amount" type="number" min={0} inputMode="numeric" placeholder="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></Field>
        </div>
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-1 rounded-md bg-surface-2 p-3 text-sm sm:grid-cols-4">
          <dt className="text-muted">Taxable</dt><dd className="num text-right sm:text-left">{inr(calc.taxable)}</dd>
          <dt className="text-muted">CGST {(Number(rate) || 0) / 2}% + SGST {(Number(rate) || 0) / 2}%</dt><dd className="num text-right sm:text-left">{inr(calc.half, { decimals: true })} + {inr(calc.half, { decimals: true })}</dd>
          <dt className="text-muted">Total with GST</dt><dd className="num text-right font-semibold sm:text-left">{inr(calc.total)}</dd>
          <dt className="text-muted">Deposit (separate)</dt><dd className="num text-right sm:text-left">{inr(calc.deposit)}</dd>
        </dl>
      </section>

      <Field label="Notes"><Textarea name="notes" defaultValue={src?.notes ?? ""} rows={2} /></Field>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="terms_accepted" defaultChecked={b?.terms_accepted} /> Customer has read and accepted the booking terms</label>

      {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Saving…" : b ? "Save changes" : "Save booking"}</Button>
      </div>
    </form>
  );
}
