import { Fragment } from "react";
import { getHalls, getRatePlans, getSession, getSettings } from "@/lib/data";
import { inr } from "@/lib/format";
import type { RatePlan } from "@/lib/types";
import { PageHeader } from "@/components/app/page-header";
import { PrintButton } from "@/app/print/[id]/print-button";

export const metadata = { title: "Rate card" };

export default async function RatesPage() {
  await getSession();
  const [plans, halls, s] = await Promise.all([getRatePlans(), getHalls(), getSettings()]);
  const gst = Number(s.gst_rate ?? 18);
  const g = (v: number) => Math.round(v * gst / 100);
  const wedding = plans.filter((p) => p.category === "wedding");
  const other = plans.filter((p) => p.category === "other");
  const single = plans.filter((p) => p.category === null);
  const floorName = (c: string) => halls.find((h) => h.code === c)?.name ?? c;

  const row = (p: RatePlan, half?: boolean) => {
    const rate = half ? Number(p.half_rate) : Number(p.full_rate);
    const dep = half ? Number(p.half_deposit) : Number(p.full_deposit);
    return (
      <>
        <td className="num border border-line px-2 py-1.5 text-right">{inr(rate)}</td>
        <td className="num border border-line px-2 py-1.5 text-right text-muted">{inr(g(rate))}</td>
        <td className="num border border-line px-2 py-1.5 text-right font-medium">{inr(rate + g(rate))}</td>
        <td className="num border border-line px-2 py-1.5 text-right text-muted">{inr(dep)}</td>
        <td className="num border border-line px-2 py-1.5 text-right font-semibold">{inr(rate + g(rate) + dep)}</td>
      </>
    );
  };
  const head = (label: string, withHalf: boolean) => (
    <thead>
      <tr className="bg-surface-2 text-xs">
        <th rowSpan={2} className="border border-line px-2 py-1.5 text-left">{label}</th>
        <th colSpan={5} className="border border-line px-2 py-1 text-center">Full day · पूर्ण दिवस</th>
        {withHalf && <th colSpan={5} className="border border-line px-2 py-1 text-center">Half day · अर्धा दिवस</th>}
      </tr>
      <tr className="bg-surface-2 text-[11px] text-ink-2">
        {[...Array(withHalf ? 2 : 1)].map((_, i) => (
          <Fragment key={i}>
            <th className="border border-line px-2 py-1 text-right">Hall charges</th><th className="border border-line px-2 py-1 text-right">GST {gst}%</th><th className="border border-line px-2 py-1 text-right">With GST</th><th className="border border-line px-2 py-1 text-right">Deposit</th><th className="border border-line px-2 py-1 text-right">Total</th>
          </Fragment>
        ))}
      </tr>
    </thead>
  );
  const name = (p: RatePlan) => (
    <td className="border border-line px-2 py-1.5">
      <div className="font-medium">{p.name}</div>
      <div className="text-xs text-muted">{p.name_mr} · {p.floor_codes.map(floorName).join(" + ")}</div>
    </td>
  );

  return (
    <>
      <PageHeader title="Rate card · सभागृह आकार" subtitle={`Effective ${String(s.rate_card_effective ?? "01/11/2022")} · GST ${gst}% (CGST ${gst / 2}% + SGST ${gst / 2}%) · deposits refundable`}>
        <div className="no-print"><PrintButton /></div>
      </PageHeader>

      <div className="print-page space-y-5 rounded-lg border border-line bg-surface p-4 text-sm">
        <div className="hidden print:block">
          <div className="text-lg font-bold">{String(s.org_name_mr ?? "")} · {String(s.org_name ?? "")}</div>
          <div className="text-xs text-muted">Reg. no. {String(s.registration_no ?? "")} · {String(s.org_address ?? "")} · {String(s.org_phone ?? "")}</div>
        </div>

        <section className="overflow-x-auto">
          <table className="w-full border-collapse">
            {head("Wedding / Munj · मंगलकार्य (लग्न / मुंज) — full day only", false)}
            <tbody>{wedding.map((p) => <tr key={p.id}>{name(p)}{row(p)}</tr>)}</tbody>
          </table>
        </section>
        <section className="overflow-x-auto">
          <table className="w-full border-collapse">
            {head("Other programmes · इतर कार्यक्रम", true)}
            <tbody>{other.map((p) => <tr key={p.id}>{name(p)}{row(p)}{p.half_rate != null ? row(p, true) : <td colSpan={5} className="border border-line px-2 text-center text-muted">—</td>}</tr>)}</tbody>
          </table>
        </section>
        <section className="overflow-x-auto">
          <table className="w-full border-collapse">
            {head("Single floor · एक मजला (any programme)", true)}
            <tbody>{single.map((p) => <tr key={p.id}>{name(p)}{row(p)}{p.half_rate != null ? row(p, true) : <td colSpan={5} className="border border-line px-2 text-center text-muted">—</td>}</tr>)}</tbody>
          </table>
        </section>

        <section className="grid gap-4 text-xs md:grid-cols-2">
          <div>
            <h3 className="mb-1 font-semibold">Timings & extras</h3>
            <ul className="list-disc space-y-0.5 pl-4">
              <li>Full day: 7.00 am – 7.00 pm · Half day: 7.00 am – 2.00 pm or 3.30 – 9.30 pm</li>
              <li>AC runs 5 continuous hours on a full day, 3 on a half day</li>
              <li>AC beyond that: {inr(Number(s.ac_extension_rate ?? 2500))} per hour (first & second floor)</li>
              <li>Time beyond the booked slot: {inr(Number(s.time_extension_rate ?? 3000))} per hour</li>
              <li>Up to 3 consecutive days: one day&apos;s deposit; more than 3: two days&apos; deposit</li>
            </ul>
          </div>
          <div>
            <h3 className="mb-1 font-semibold">विशेष सूचना</h3>
            <pre className="whitespace-pre-wrap font-[inherit]">{String(s.terms_mr ?? "")}</pre>
          </div>
        </section>
      </div>
    </>
  );
}


