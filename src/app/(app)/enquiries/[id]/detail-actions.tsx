"use client";

import { useActionState, useState } from "react";
import { ArrowRightCircle, Pencil, PhoneForwarded, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/field";
import { LOST_REASONS, type Enquiry, type Hall, type Profile, type RatePlan } from "@/lib/types";
import { PlanPicker, type PlanChoice } from "@/components/app/plan-picker";
import { EnquiryForm } from "../enquiry-form";
import { addFollowup, convertEnquiry, reopenEnquiry, type ActionState } from "../actions";
import { inr, localISO } from "@/lib/format";

export function EnquiryDetailActions({ enquiry, halls, plans, profiles, gstRate }: { enquiry: Enquiry; halls: Hall[]; plans: RatePlan[]; profiles: Profile[]; gstRate: number }) {
  const [edit, setEdit] = useState(false);
  const [fu, setFu] = useState(false);
  const [conv, setConv] = useState(false);
  const closed = enquiry.status === "booked" || enquiry.status === "lost";

  return (
    <>
      {!closed && <Button variant="secondary" onClick={() => setFu(true)}><PhoneForwarded /> Log follow-up</Button>}
      {!closed && <Button onClick={() => setConv(true)}><ArrowRightCircle /> Convert to booking</Button>}
      {enquiry.status === "lost" && <Button variant="secondary" onClick={() => reopenEnquiry(enquiry.id)}><RotateCcw /> Reopen</Button>}
      <Button variant="ghost" size="icon" onClick={() => setEdit(true)} aria-label="Edit"><Pencil /></Button>

      <Dialog open={edit} onOpenChange={setEdit}>
        <DialogContent title="Edit enquiry" className="max-w-2xl">
          <EnquiryForm halls={halls} profiles={profiles} enquiry={enquiry} onDone={() => setEdit(false)} />
        </DialogContent>
      </Dialog>

      <Dialog open={fu} onOpenChange={setFu}>
        <DialogContent title="Log follow-up" description="What happened on this call, and when to call next.">
          <FollowupForm enquiry={enquiry} onDone={() => setFu(false)} />
        </DialogContent>
      </Dialog>

      <Dialog open={conv} onOpenChange={setConv}>
        <DialogContent title="Convert to booking" description="Customer details carry over. Confirm the slot and charges.">
          <ConvertForm enquiry={enquiry} halls={halls} plans={plans} gstRate={gstRate} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function FollowupForm({ enquiry, onDone }: { enquiry: Enquiry; onDone: () => void }) {
  const [outcome, setOutcome] = useState<"follow_up" | "lost">("follow_up");
  const [state, action, pending] = useActionState(async (p: ActionState, fd: FormData) => {
    const r = await addFollowup(enquiry.id, p, fd);
    if (r?.ok) onDone();
    return r;
  }, null);
  const [nextDate] = useState(() => localISO(new Date(Date.now() + 2 * 86400e3)));
  return (
    <form action={action} className="space-y-3">
      <Field label="Note" required><Textarea name="note" rows={3} placeholder="e.g. Spoke to Mr. Patil, will confirm after discussing with family." required autoFocus /></Field>
      <Field label="Outcome">
        <Select name="outcome" value={outcome} onChange={(e) => setOutcome(e.target.value as "follow_up" | "lost")}>
          <option value="follow_up">Still interested – follow up again</option>
          <option value="lost">Lost – close enquiry</option>
        </Select>
      </Field>
      {outcome === "follow_up" ? (
        <Field label="Next follow-up date" required><Input name="next_follow_up" type="date" defaultValue={nextDate} required /></Field>
      ) : (
        <Field label="Reason" required>
          <Select name="lost_reason" required>{LOST_REASONS.map((r) => <option key={r}>{r}</option>)}</Select>
        </Field>
      )}
      {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save follow-up"}</Button></div>
    </form>
  );
}

function ConvertForm({ enquiry, halls, plans, gstRate }: { enquiry: Enquiry; halls: Hall[]; plans: RatePlan[]; gstRate: number }) {
  const [state, action, pending] = useActionState(convertEnquiry.bind(null, enquiry.id), null);
  const [choice, setChoice] = useState<PlanChoice>({ category: "", planId: enquiry.rate_plan_id ?? "", session: enquiry.session ?? "full_day", hallId: enquiry.preferred_hall_id ?? halls[0]?.id ?? "" });
  const [charges, setCharges] = useState<string>(enquiry.quoted_amount ? String(enquiry.quoted_amount) : "");
  const [deposit, setDeposit] = useState<string>("");
  const [startTime, setStartTime] = useState(enquiry.start_time?.slice(0, 5) ?? "07:00");
  const [endTime, setEndTime] = useState(enquiry.end_time?.slice(0, 5) ?? "19:00");
  const [status, setStatus] = useState("tentative");
  const [holdDefault] = useState(() => { const d = new Date(Date.now() + 3 * 86400e3); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; });
  const c = Number(charges) || 0, dep = Number(deposit) || 0;
  const gst = Math.round(c * gstRate) / 100;
  return (
    <form action={action} className="space-y-3">
      <PlanPicker plans={plans} halls={halls} value={choice} onChange={(next, d) => {
        setChoice(next);
        if (d.rate != null) setCharges(String(d.rate));
        if (d.deposit != null) setDeposit(String(d.deposit));
        if (d.times) { setStartTime(d.times.start); setEndTime(d.times.end); }
      }} />
      <Field label="Event date" required><Input name="date" type="date" defaultValue={enquiry.event_date ?? ""} required /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="From" required><Input name="start_time" type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required /></Field>
        <Field label="To" required><Input name="end_time" type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Hall charges (₹)" required><Input name="hall_charges" type="number" min={0} inputMode="numeric" placeholder="0" value={charges} onChange={(e) => setCharges(e.target.value)} required /></Field>
        <Field label="Security deposit (₹)"><Input name="deposit_amount" type="number" min={0} inputMode="numeric" placeholder="0" value={deposit} onChange={(e) => setDeposit(e.target.value)} /></Field>
      </div>
      <p className="text-xs text-muted">GST {gstRate}% = {inr(gst)} · Total with GST {inr(c + gst)} · plus refundable deposit {inr(dep)}</p>
      <Field label="Booking status">
        <Select name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="tentative">Tentative hold</option>
          <option value="confirmed">Confirmed (advance received)</option>
        </Select>
      </Field>
      {status === "tentative" && (
        <Field label="Hold until" hint="Slot is released after this if not confirmed">
          <Input name="tentative_expires_at" type="datetime-local" defaultValue={holdDefault} />
        </Field>
      )}
      {state?.error && <p className="rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">{state.error}</p>}
      <div className="flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create booking"}</Button></div>
    </form>
  );
}
