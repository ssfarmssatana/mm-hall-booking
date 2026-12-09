"use client";

import { useActionState, useState, useTransition } from "react";
import { toast } from "sonner";
import { CalendarClock, CheckCircle2, MoreHorizontal, Pencil, Plus, Trash2, XCircle, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { LABELS, type Booking, type BookingCharge, type Hall, type PaymentDue, type RatePlan } from "@/lib/types";
import { inr, splitISO } from "@/lib/format";
import { BookingForm } from "../booking-form";
import { PaymentForm } from "@/components/app/payment-form";
import { addCharge, addDue, cancelBooking, deleteCharge, deleteDue, extendHold, rescheduleBooking, setBookingStatus, toggleDue } from "../actions";
import type { ActionState } from "../../enquiries/actions";

function useFormAction(fn: (p: ActionState, fd: FormData) => Promise<ActionState>, onOk: () => void) {
  return useActionState(async (p: ActionState, fd: FormData) => {
    const r = await fn(p, fd);
    if (r?.ok) { onOk(); toast.success("Saved"); }
    return r;
  }, null);
}

export function BookingActions({ booking, halls, plans, gstRate, canAccounts, isAdmin, balance, attendants }: { booking: Booking; halls: Hall[]; plans: RatePlan[]; gstRate: number; canAccounts: boolean; isAdmin: boolean; balance: number; attendants: string[] }) {
  const [edit, setEdit] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [resch, setResch] = useState(false);
  const [hold, setHold] = useState(false);
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<ActionState>) => start(async () => { const r = await fn(); if (r?.error) toast.error(r.error); else toast.success("Updated"); });
  const live = booking.status !== "cancelled";

  return (
    <>
      {booking.status === "tentative" && (balance <= 0 || isAdmin) && (
        <Button variant="ok" size="sm" disabled={pending} title={balance > 0 ? "Admin override – balance still pending" : "Full payment received"} onClick={() => run(() => setBookingStatus(booking.id, "confirmed"))}><CheckCircle2 /> Confirm</Button>
      )}
      {booking.status === "tentative" && balance > 0 && !isAdmin && (
        <span className="text-xs text-muted">Confirm = full payment · balance {inr(balance)}</span>
      )}
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button variant="secondary" size="icon" aria-label="More"><MoreHorizontal /></Button></DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {live && <DropdownMenuItem onSelect={() => setEdit(true)}><Pencil /> Edit booking</DropdownMenuItem>}
          {live && <DropdownMenuItem onSelect={() => setResch(true)}><CalendarClock /> Reschedule</DropdownMenuItem>}
          {booking.status === "tentative" && <DropdownMenuItem onSelect={() => setHold(true)}><Clock /> Change block-until date</DropdownMenuItem>}
          {booking.status === "confirmed" && canAccounts && <DropdownMenuItem onSelect={() => run(() => setBookingStatus(booking.id, "tentative"))}><Clock /> Revert to Blocked</DropdownMenuItem>}
          {live && canAccounts && <><DropdownMenuSeparator /><DropdownMenuItem className="text-danger" onSelect={() => setCancel(true)}><XCircle /> Cancel booking</DropdownMenuItem></>}
          {!live && canAccounts && <DropdownMenuItem onSelect={() => run(() => setBookingStatus(booking.id, "tentative"))}>Restore as Blocked</DropdownMenuItem>}
        </DropdownMenuContent>
      </DropdownMenu>

      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent title={`Edit booking #${booking.booking_no}`} className="max-w-3xl">
          <BookingForm halls={halls} plans={plans} booking={booking} gstRate={gstRate} canDiscount={canAccounts} attendants={attendants} onDone={() => setEdit(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={cancel} onOpenChange={setCancel}>
        <DialogContent title="Cancel booking" description="The record is kept; the hall slot is released.">
          <CancelForm id={booking.id} onDone={() => setCancel(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={hold} onOpenChange={setHold}>
        <DialogContent title="Block the date until" description="The date stays held for this prospect until then; after that it shows as expired.">
          <HoldForm booking={booking} onDone={() => setHold(false)} />
        </DialogContent>
      </Dialog>
      <Dialog open={resch} onOpenChange={setResch}>
        <DialogContent title="Reschedule" description="The original slot is remembered in the change history.">
          <RescheduleForm booking={booking} halls={halls} onDone={() => setResch(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function HoldForm({ booking, onDone }: { booking: Booking; onDone: () => void }) {
  const [pending, start] = useTransition();
  const p = (n: number) => String(n).padStart(2, "0");
  const [value, setValue] = useState(() => { const d = booking.tentative_expires_at ? new Date(booking.tentative_expires_at) : new Date(Date.now() + 3 * 86400e3); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
  const quick = [["+1 day", 1], ["+3 days", 3], ["+7 days", 7]] as const;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {quick.map(([l, n]) => <button key={l} type="button" className="rounded-full border border-line-2 px-3 py-1 text-xs font-medium hover:bg-surface-2 cursor-pointer" onClick={() => { const x = new Date(Date.now() + n * 86400e3); setValue(`${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}T${p(x.getHours())}:${p(x.getMinutes())}`); }}>{l}</button>)}
      </div>
      <Field label="Blocked until" required><Input type="datetime-local" value={value} onChange={(e) => setValue(e.target.value)} required /></Field>
      <div className="flex justify-end"><Button disabled={pending} onClick={() => start(async () => { const r = await extendHold(booking.id, value); if (r?.error) toast.error(r.error); else { toast.success("Hold updated"); onDone(); } })}>Save</Button></div>
    </div>
  );
}

function CancelForm({ id, onDone }: { id: number; onDone: () => void }) {
  const [state, action, pending] = useFormAction(cancelBooking.bind(null, id), onDone);
  return (
    <form action={action} className="space-y-3">
      <Field label="Reason" required><Textarea name="reason" rows={2} required autoFocus /></Field>
      <Field label="Cancellation charge (₹)" hint="Amount the Mandal retains. Anything paid above this is refundable."><Input name="cancellation_charge" type="number" min={0} defaultValue={0} /></Field>
      {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end"><Button variant="danger" type="submit" disabled={pending}>Cancel booking</Button></div>
    </form>
  );
}

function RescheduleForm({ booking, halls, onDone }: { booking: Booking; halls: Hall[]; onDone: () => void }) {
  const [state, action, pending] = useFormAction(rescheduleBooking.bind(null, booking.id), onDone);
  const s = splitISO(booking.start_at), e = splitISO(booking.end_at);
  return (
    <form action={action} className="space-y-3">
      <Field label="Hall"><Select name="hall_id" defaultValue={booking.hall_id}>{halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}</Select></Field>
      <Field label="New date" required><Input name="date" type="date" defaultValue={s.date} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" required><Input name="start_time" type="time" defaultValue={s.time} required /></Field>
        <Field label="To" required><Input name="end_time" type="time" defaultValue={e.time} required /></Field>
      </div>
      {s.date !== e.date && <Field label="End date"><Input name="end_date" type="date" defaultValue={e.date} /></Field>}
      <Field label="Note"><Input name="note" placeholder="Reason for change" /></Field>
      {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>Move booking</Button></div>
    </form>
  );
}

export function ChargeActions({ bookingId, charges, canDelete, acRate = 2500, timeRate = 3000 }: { bookingId: number; charges: BookingCharge[]; canDelete: boolean; acRate?: number; timeRate?: number }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState("time_extension");
  const [hours, setHours] = useState("1");
  const perHour = kind === "ac_extension" ? acRate : kind === "time_extension" ? timeRate : 0;
  const preset = perHour ? perHour * (Number(hours) || 0) : undefined;
  const [state, action, pending] = useFormAction(addCharge.bind(null, bookingId), () => setOpen(false));
  return (
    <>
      <div className="flex items-center gap-1">
        {canDelete && charges.length > 0 && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="ghost" size="sm">Remove…</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {charges.map((c) => <DropdownMenuItem key={c.id} onSelect={() => deleteCharge(bookingId, c.id)}><Trash2 /> {LABELS.chargeKind[c.kind]} {inr(c.amount)}</DropdownMenuItem>)}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
        <Button variant="secondary" size="sm" onClick={() => setOpen(true)}><Plus /> Charge</Button>
      </div>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Add charge" description="Overtime, cleaning, equipment, catering royalty…">
          <form action={action} className="space-y-3">
            <Field label="Type"><Select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>{Object.entries(LABELS.chargeKind).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></Field>
            {perHour > 0 && (
              <Field label="Hours" hint={`${inr(perHour)} per hour as per rate card`}><Input type="number" min={0.5} step={0.5} inputMode="decimal" value={hours} onChange={(e) => setHours(e.target.value)} /></Field>
            )}
            <Field label="Description"><Input name="description" key={kind + hours} defaultValue={perHour ? `${hours} hr × ${inr(perHour)}` : ""} placeholder="e.g. extra chairs" /></Field>
            <Field label="Amount (₹)" required><Input name="amount" key={"a" + kind + hours} type="number" min={0} inputMode="numeric" defaultValue={preset ?? ""} placeholder="0" required /></Field>
            {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Add charge</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function DueActions({ bookingId, canEdit, due }: { bookingId: number; canEdit: boolean; due?: PaymentDue }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useFormAction(addDue.bind(null, bookingId), () => setOpen(false));
  if (due) {
    return (
      <span className="flex items-center gap-1">
        <input type="checkbox" checked={due.settled} disabled={!canEdit} onChange={(e) => toggleDue(bookingId, due.id, e.target.checked)} aria-label="Settled" />
        {canEdit && <button type="button" className="text-muted hover:text-danger" onClick={() => deleteDue(bookingId, due.id)} aria-label="Remove"><Trash2 className="size-3.5" /></button>}
      </span>
    );
  }
  if (!canEdit) return null;
  return (
    <>
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}><Plus /> Due date</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Add instalment due date">
          <form action={action} className="space-y-3">
            <Field label="Due date" required><Input name="due_date" type="date" required autoFocus /></Field>
            <Field label="Amount (₹)" required><Input name="amount" type="number" min={0} required /></Field>
            <Field label="Note"><Input name="note" placeholder="e.g. Balance before event" /></Field>
            {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
            <div className="flex justify-end"><Button type="submit" disabled={pending}>Add</Button></div>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PaymentActions({ booking, canEdit, suggestedAmount, depositDue }: { booking: Booking; canEdit: boolean; suggestedAmount: number; depositDue: number }) {
  const [open, setOpen] = useState(false);
  if (!canEdit) return null;
  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}><Plus /> Record payment</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent title="Record payment" description="A receipt number is assigned automatically for money received.">
          <PaymentForm targets={[{ id: booking.id, booking_no: booking.booking_no, customer_name: booking.customer_name, status: booking.status, balance: suggestedAmount, depositDue }]} initialId={booking.id} onDone={() => setOpen(false)} />
        </DialogContent>
      </Dialog>
    </>
  );
}
