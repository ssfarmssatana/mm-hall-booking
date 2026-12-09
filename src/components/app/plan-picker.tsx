"use client";

import { Field, Select } from "@/components/ui/field";
import { LABELS, SESSION_TIMES, type BookingSession, type Hall, type ProgrammeCategory, type RatePlan } from "@/lib/types";
import { inr } from "@/lib/format";

export interface PlanChoice { category: ProgrammeCategory | ""; planId: number | ""; session: BookingSession; hallId: number | "" }

export function planAmounts(plan: RatePlan | undefined, session: BookingSession) {
  if (!plan) return null;
  const half = session === "half_morning" || session === "half_evening";
  if (half && plan.half_rate == null) return null;
  return { rate: half ? Number(plan.half_rate) : Number(plan.full_rate), deposit: half ? Number(plan.half_deposit) : Number(plan.full_deposit) };
}

interface Opt { value: string; label: string; planId: number; session: BookingSession; category: ProgrammeCategory | "" }

/** Every line of the printed rate card as one selectable option. */
function buildOptions(plans: RatePlan[], category: ProgrammeCategory | ""): { group: string; items: Opt[] }[] {
  const mk = (p: RatePlan, session: BookingSession): Opt => {
    const a = planAmounts(p, session)!;
    return { value: `${p.id}:${session}`, planId: p.id, session, category: p.category ?? "", label: `${p.name} · ${LABELS.sessionShort[session]} — ${inr(a.rate)} + deposit ${inr(a.deposit)}` };
  };
  const wedding = plans.filter((p) => p.category === "wedding");
  const other = plans.filter((p) => p.category === "other");
  const single = plans.filter((p) => p.category === null);
  const halfOf = (list: RatePlan[]) => list.filter((p) => p.half_rate != null).flatMap((p) => [mk(p, "half_morning"), mk(p, "half_evening")]);
  // Only the lines of the rate card that apply to the chosen programme type.
  if (category === "wedding") {
    return [
      { group: "Marriage / Munj · मंगलकार्य — full day", items: wedding.map((p) => mk(p, "full_day")) },
      { group: "Single floor · एक मजला — full day", items: single.map((p) => mk(p, "full_day")) },
    ].filter((g) => g.items.length);
  }
  if (category === "other") {
    return [
      { group: "Other programmes · इतर कार्यक्रम — full day", items: other.map((p) => mk(p, "full_day")) },
      { group: "Other programmes · इतर कार्यक्रम — half day", items: halfOf(other) },
      { group: "Single floor · एक मजला — full day", items: single.map((p) => mk(p, "full_day")) },
      { group: "Single floor · एक मजला — half day", items: halfOf(single) },
    ].filter((g) => g.items.length);
  }
  return [];
}

/**
 * One dropdown with every rate-card option (package + full/half day).
 * Picking one sets the package, session, times, charges and deposit; times stay editable.
 */
export function PlanPicker({ plans, halls, value, onChange, showHallFallback = true }: {
  plans: RatePlan[]; halls: Hall[]; value: PlanChoice; showHallFallback?: boolean;
  onChange: (next: PlanChoice, derived: { rate?: number; deposit?: number; times?: { start: string; end: string } }) => void;
}) {
  const groups = buildOptions(plans.filter((p) => p.active), value.category);
  const plan = plans.find((p) => p.id === value.planId);
  const current = value.planId ? `${value.planId}:${value.session}` : "";
  const known = groups.some((g) => g.items.some((i) => i.value === current));
  const setCategory = (c: ProgrammeCategory | "") => onChange({ ...value, category: c, planId: "", session: "full_day" }, {});

  const pick = (v: string) => {
    if (!v) { onChange({ ...value, planId: "", session: "custom", category: "" }, {}); return; }
    const opt = groups.flatMap((g) => g.items).find((i) => i.value === v);
    if (!opt) return;
    const p = plans.find((x) => x.id === opt.planId);
    const amt = planAmounts(p, opt.session);
    onChange({ category: value.category, planId: opt.planId, session: opt.session, hallId: value.hallId }, { rate: amt?.rate, deposit: amt?.deposit, times: opt.session !== "custom" ? SESSION_TIMES[opt.session] : undefined });
  };

  return (
    <>
      <Field label="Programme type · कार्यक्रमाचा प्रकार" required>
        <Select value={value.category} onChange={(e) => setCategory(e.target.value as ProgrammeCategory | "")} required>
          <option value="">Choose…</option>
          <option value="wedding">{LABELS.category.wedding}</option>
          <option value="other">{LABELS.category.other}</option>
        </Select>
      </Field>
      <Field label="Hall / floor option (as per rate card)" required className="sm:col-span-2"
        hint={plan ? `${plan.name_mr ?? ""} · floors blocked: ${plan.floor_codes.map((c) => halls.find((h) => h.code === c)?.name ?? c).join(" + ")} · ${plan.is_ac ? "AC included (5 hrs full day / 3 hrs half day)" : "non-AC"}` : "Full day 7 am – 7 pm · half day 7 am – 2 pm or 3:30 – 9:30 pm. Times can be edited below after choosing."}>
        <Select value={current} onChange={(e) => pick(e.target.value)} required={!showHallFallback} disabled={!value.category}>
          <option value="">{!value.category ? "Choose the programme type first" : showHallFallback ? "Custom (no package – choose a floor below)" : "Choose…"}</option>
          {!known && value.planId && plan && <option value={current}>{plan.name} · custom timing</option>}
          {groups.map((g) => (
            <optgroup key={g.group} label={g.group}>
              {g.items.map((i) => <option key={i.value} value={i.value}>{i.label}</option>)}
            </optgroup>
          ))}
        </Select>
      </Field>
      <input type="hidden" name="rate_plan_id" value={value.planId} />
      <input type="hidden" name="session" value={value.session} />
      <input type="hidden" name="category" value={value.category} />
      {showHallFallback && !value.planId && (
        <Field label="Floor" required>
          <Select name="hall_id" value={value.hallId} onChange={(e) => onChange({ ...value, hallId: Number(e.target.value) }, {})} required>
            {halls.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
          </Select>
        </Field>
      )}
    </>
  );
}
