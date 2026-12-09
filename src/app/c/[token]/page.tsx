import { notFound } from "next/navigation";
import { createClient } from "@supabase/supabase-js";
import { fmtDate, fmtRange, inr } from "@/lib/format";
import { LABELS, type BookingSession, type BookingStatus, type PaymentKind, type PaymentMode, type ProgrammeCategory } from "@/lib/types";
import { PrintButton } from "@/app/print/[id]/print-button";

export const metadata = { title: "Booking confirmation" };
export const dynamic = "force-dynamic";

interface PublicBooking {
  booking_no: number; booking_date: string; status: BookingStatus; customer_name: string; mobile: string; programme: string;
  category: ProgrammeCategory | null; guest_slab: string | null; session: BookingSession; start_at: string; end_at: string;
  package: string | null; package_mr: string | null; floors: string | null; hall_charges: number; extra_charges: number; member_discount: number;
  gst_rate: number; gst_amount: number; total_payable: number; paid: number; balance: number; deposit_amount: number; deposit_received: number;
  tentative_expires_at: string | null; cancelled_at: string | null;
  payments: { receipt_no: number | null; paid_on: string; kind: PaymentKind; amount: number; mode: PaymentMode }[];
  org: Record<string, string>;
}

/** Customer-facing page opened from the WhatsApp/SMS link. No login; the token is the only key. */
export default async function PublicConfirmation({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[a-f0-9]{24,40}$/i.test(token)) notFound();
  const anon = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data } = await anon.rpc("public_booking", { p_token: token });
  if (!data) notFound();
  const b = data as PublicBooking;
  const org = b.org ?? {};
  const statusText = b.status === "confirmed" ? { en: "CONFIRMED – full payment received", mr: "आरक्षण निश्चित – संपूर्ण रक्कम जमा", cls: "bg-ok-soft text-ok border-ok" }
    : b.status === "tentative" ? { en: "BLOCKED – date held, payment pending", mr: "तारीख राखीव – रक्कम बाकी", cls: "bg-warn-soft text-warn border-warn" }
    : b.status === "cancelled" ? { en: "CANCELLED", mr: "रद्द", cls: "bg-danger-soft text-danger border-danger" }
    : { en: b.status.toUpperCase(), mr: "", cls: "bg-info-soft text-info border-info" };

  return (
    <main className="min-h-dvh bg-surface-2 p-4 print:bg-white print:p-0">
      <div className="no-print mx-auto mb-3 flex max-w-xl justify-end"><PrintButton /></div>
      <article className="print-page mx-auto max-w-xl rounded-lg border border-line bg-white p-6 text-sm shadow-sm print:border-0 print:shadow-none">
        <header className="border-b-2 border-accent pb-3">
          <div className="text-lg font-bold text-accent">{org.org_name_mr}</div>
          <div className="text-base font-semibold">{org.org_name}</div>
          <div className="text-xs text-muted">{org.org_address}{org.org_phone ? ` · ${org.org_phone}` : ""}{org.gstin ? ` · GSTIN ${org.gstin}` : ""}</div>
        </header>

        <div className={`mt-4 rounded-md border px-3 py-2 text-center text-sm font-semibold ${statusText.cls}`}>{statusText.en}{statusText.mr ? <div className="text-xs font-normal">{statusText.mr}</div> : null}</div>

        <h1 className="mt-4 text-base font-semibold">Hall booking · सभागृह आरक्षण — No. {b.booking_no}</h1>
        <dl className="mt-2 divide-y divide-line">
          {([
            ["Name / नाव", b.customer_name],
            ["Mobile", `•••••• ${b.mobile}`],
            ["Programme / कार्यक्रम", `${b.category ? LABELS.category[b.category] : ""}${b.programme ? ` · ${b.programme}` : ""}` || "—"],
            ["Guests / उपस्थिती", b.guest_slab ? `${b.guest_slab}` : "—"],
            ["Hall / सभागृह", b.package ? `${b.package}${b.package_mr ? ` (${b.package_mr})` : ""}` : b.floors ?? "—"],
            ["Date & time / दिनांक व वेळ", `${fmtRange(b.start_at, b.end_at)} · ${LABELS.sessionShort[b.session ?? "custom"]}`],
            ["Booked on", fmtDate(b.booking_date)],
          ] as [string, string][]).map(([k, v]) => (
            <div key={k} className="grid grid-cols-5 gap-2 py-1.5"><dt className="col-span-2 text-muted">{k}</dt><dd className="col-span-3 font-medium">{v}</dd></div>
          ))}
        </dl>

        <table className="mt-4 w-full border-collapse text-sm">
          <tbody>
            <tr><td className="border border-line px-2 py-1">Hall charges / सभागृह भाडे</td><td className="num border border-line px-2 py-1 text-right">{inr(b.hall_charges)}</td></tr>
            {Number(b.extra_charges) > 0 && <tr><td className="border border-line px-2 py-1">Additional charges</td><td className="num border border-line px-2 py-1 text-right">{inr(b.extra_charges)}</td></tr>}
            {Number(b.member_discount) > 0 && <tr><td className="border border-line px-2 py-1">Member discount</td><td className="num border border-line px-2 py-1 text-right">− {inr(b.member_discount)}</td></tr>}
            <tr><td className="border border-line px-2 py-1">GST {b.gst_rate}% (CGST {b.gst_rate / 2}% + SGST {b.gst_rate / 2}%)</td><td className="num border border-line px-2 py-1 text-right">{inr(b.gst_amount, { decimals: true })}</td></tr>
            <tr className="font-semibold"><td className="border border-line px-2 py-1">Total / एकूण</td><td className="num border border-line px-2 py-1 text-right">{inr(b.total_payable)}</td></tr>
            <tr><td className="border border-line px-2 py-1">Received / जमा</td><td className="num border border-line px-2 py-1 text-right">{inr(b.paid)}</td></tr>
            <tr className={`font-semibold ${Number(b.balance) > 0 ? "text-danger" : "text-ok"}`}><td className="border border-line px-2 py-1">Balance / शिल्लक</td><td className="num border border-line px-2 py-1 text-right">{inr(Math.max(0, Number(b.balance)))}</td></tr>
            <tr><td className="border border-line px-2 py-1">Refundable deposit / अनामत (agreed · received)</td><td className="num border border-line px-2 py-1 text-right">{inr(b.deposit_amount)} · {inr(b.deposit_received)}</td></tr>
          </tbody>
        </table>

        {b.payments?.length > 0 && (
          <div className="mt-3 text-xs text-muted">
            Payments: {b.payments.map((p) => `Rct ${p.receipt_no ?? "—"} · ${fmtDate(p.paid_on)} · ${inr(p.amount)} (${LABELS.paymentMode[p.mode]}${p.kind === "deposit" ? ", deposit" : ""})`).join("; ")}
          </div>
        )}
        {b.status === "tentative" && b.tentative_expires_at && (
          <p className="mt-3 rounded-md bg-warn-soft px-3 py-2 text-xs text-warn">The date is held for you until {fmtDate(b.tentative_expires_at, "dd MMM yyyy, h:mm a")}. Please complete the payment at the office before then to confirm. / कृपया तोपर्यंत कार्यालयात रक्कम भरून आरक्षण निश्चित करावे.</p>
        )}

        <section className="mt-5 grid gap-4 text-[11px] text-ink-2 sm:grid-cols-2">
          <pre className="whitespace-pre-wrap font-[inherit]">{org.terms}</pre>
          <pre className="whitespace-pre-wrap font-[inherit]">{org.terms_mr}</pre>
        </section>
        <footer className="mt-4 border-t border-line pt-2 text-[11px] text-muted">This is a system-generated summary from {org.org_name}. For any correction please contact the office{org.org_phone ? ` on ${org.org_phone}` : ""}.</footer>
      </article>
    </main>
  );
}
