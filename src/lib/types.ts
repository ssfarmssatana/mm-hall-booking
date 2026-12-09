export type UserRole = "admin" | "accounts" | "staff";
export type EnquiryStatus = "new" | "follow_up" | "booked" | "lost";
export type EnquirySource = "phone" | "walk_in" | "whatsapp" | "website" | "referral" | "other";
export type BookingStatus = "tentative" | "confirmed" | "cancelled" | "blocked";
export type PaymentMode = "cash" | "cheque" | "upi" | "bank_transfer" | "card";
export type PaymentKind = "advance" | "instalment" | "deposit" | "refund" | "deposit_refund";
export type ChargeKind = "overtime" | "cleaning" | "equipment" | "catering_royalty" | "ac_extension" | "time_extension" | "other";
export type BookingSession = "full_day" | "half_morning" | "half_evening" | "custom";
export type ProgrammeCategory = "wedding" | "other";

export interface Profile {
  id: string;
  full_name: string;
  email: string | null;
  role: UserRole;
  active: boolean;
  created_at: string;
}

export interface Hall {
  id: number;
  name: string;
  name_mr: string | null;
  floor: string | null;
  capacity: number | null;
  is_ac: boolean;
  base_rate: number;
  deposit_default: number;
  color: string;
  sort_order: number;
  active: boolean;
  code: string | null;
}

export interface RatePlan {
  id: number;
  code: string;
  name: string;
  name_mr: string | null;
  category: ProgrammeCategory | null;
  floor_codes: string[];
  is_ac: boolean;
  full_rate: number;
  full_deposit: number;
  half_rate: number | null;
  half_deposit: number | null;
  sort_order: number;
  active: boolean;
}

export interface Enquiry {
  id: number;
  enquiry_no: number;
  customer_name: string;
  mobile: string;
  email: string | null;
  address: string | null;
  preferred_hall_id: number | null;
  event_date: string | null;
  start_time: string | null;
  end_time: string | null;
  programme_type: string | null;
  expected_guests: number | null;
  quoted_amount: number | null;
  source: EnquirySource;
  status: EnquiryStatus;
  lost_reason: string | null;
  next_follow_up: string | null;
  notes: string | null;
  assigned_to: string | null;
  converted_booking_id: number | null;
  rate_plan_id: number | null;
  session: BookingSession | null;
  category: ProgrammeCategory | null;
  guest_slab: string | null;
  attended_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface EnquiryFollowup {
  id: number;
  enquiry_id: number;
  note: string;
  outcome: EnquiryStatus | null;
  next_follow_up: string | null;
  created_by: string | null;
  created_at: string;
}

export interface Booking {
  id: number;
  booking_no: number;
  booking_date: string;
  enquiry_id: number | null;
  hall_id: number;
  customer_name: string;
  mobile: string;
  email: string | null;
  address: string | null;
  member_no: string | null;
  programme_type: string | null;
  expected_guests: number | null;
  start_at: string;
  end_at: string;
  buffer_minutes: number;
  status: BookingStatus;
  tentative_expires_at: string | null;
  hall_charges: number;
  member_discount: number;
  gst_rate: number;
  deposit_amount: number;
  cancelled_at: string | null;
  cancellation_reason: string | null;
  cancellation_charge: number;
  rescheduled_from_id: number | null;
  original_start_at: string | null;
  original_end_at: string | null;
  terms_accepted: boolean;
  notes: string | null;
  rate_plan_id: number | null;
  session: BookingSession;
  category: ProgrammeCategory | null;
  floor_ids: number[];
  guest_slab: string | null;
  attended_by: string | null;
  public_token: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface BookingFinancials {
  booking_id: number;
  hall_charges: number;
  extra_charges: number;
  member_discount: number;
  taxable_amount: number;
  gst_amount: number;
  total_payable: number;
  deposit_amount: number;
  paid: number;
  refunded: number;
  deposit_received: number;
  deposit_refunded: number;
  balance: number;
  deposit_held: number;
}

export interface BookingCharge {
  id: number;
  booking_id: number;
  kind: ChargeKind;
  description: string | null;
  amount: number;
  created_at: string;
}

export interface Payment {
  id: number;
  booking_id: number;
  receipt_no: number | null;
  kind: PaymentKind;
  amount: number;
  mode: PaymentMode;
  reference: string | null;
  paid_on: string;
  notes: string | null;
  created_by: string | null;
  created_at: string;
}

export interface PaymentDue {
  id: number;
  booking_id: number;
  due_date: string;
  amount: number;
  note: string | null;
  settled: boolean;
}

export interface AuditEntry {
  id: number;
  table_name: string;
  record_id: string;
  action: string;
  changed_by: string | null;
  changed_at: string;
  changed_fields: string[] | null;
  old_data: Record<string, unknown> | null;
  new_data: Record<string, unknown> | null;
}

export interface DashboardStats {
  enquiries_total: number;
  enquiries_converted: number;
  enquiries_lost: number;
  enquiries_open: number;
  conversion_pct: number;
  confirmed_value: number;
  collections: number;
  outstanding: number;
  deposits_held: number;
  deposits_refund_pending: number;
  bookings_confirmed: number;
  bookings_tentative: number;
  bookings_cancelled: number;
}

export type Settings = Record<string, string | number | string[]>;

export const LABELS = {
  enquiryStatus: { new: "New", follow_up: "Follow-up", booked: "Booked", lost: "Lost" } as Record<EnquiryStatus, string>,
  enquirySource: { phone: "Phone", walk_in: "Walk-in", whatsapp: "WhatsApp", website: "Website", referral: "Referral", other: "Other" } as Record<EnquirySource, string>,
  // Office vocabulary: Enquiry = information · Blocked = prospect holding the date · Confirmed = full payment received
  bookingStatus: { tentative: "Blocked", confirmed: "Confirmed", cancelled: "Cancelled", blocked: "Mandal use" } as Record<BookingStatus, string>,
  bookingStatusLong: { tentative: "Blocked (prospect – date held, payment pending)", confirmed: "Confirmed (full payment received)", cancelled: "Cancelled", blocked: "Mandal use / maintenance" } as Record<BookingStatus, string>,
  paymentMode: { cash: "Cash", cheque: "Cheque", upi: "UPI", bank_transfer: "Bank transfer", card: "Card" } as Record<PaymentMode, string>,
  paymentKind: { advance: "Advance", instalment: "Instalment", deposit: "Security deposit", refund: "Refund", deposit_refund: "Deposit refund" } as Record<PaymentKind, string>,
  chargeKind: { overtime: "Overtime", ac_extension: "AC extension (per hour)", time_extension: "Time extension (per hour)", cleaning: "Cleaning", equipment: "Equipment", catering_royalty: "Catering royalty", other: "Other" } as Record<ChargeKind, string>,
  session: { full_day: "Full day (7 am – 7 pm)", half_morning: "Half day – morning (7 am – 2 pm)", half_evening: "Half day – evening (3:30 – 9:30 pm)", custom: "Custom timing" } as Record<BookingSession, string>,
  sessionShort: { full_day: "Full day", half_morning: "Half day (morning)", half_evening: "Half day (evening)", custom: "Custom" } as Record<BookingSession, string>,
  category: { wedding: "Marriage / Munj (लग्न / मुंज)", other: "Birthday / Engagement / Other (इतर कार्यक्रम)" } as Record<ProgrammeCategory, string>,
  role: { admin: "Administrator", accounts: "Accounts", staff: "Staff" } as Record<UserRole, string>,
};

export const LOST_REASONS = [
  "Booked elsewhere",
  "Price too high",
  "Date not available",
  "No response from customer",
  "Programme cancelled",
  "Other",
];

export const PROGRAMME_TYPES = [
  "Wedding", "Reception", "Engagement", "Birthday", "Naming ceremony", "Thread ceremony",
  "Religious programme", "Satyanarayan pooja", "Haldi / Mehendi", "Anniversary", "Corporate / Seminar",
  "School / College event", "Exhibition", "Garba / Cultural", "Condolence meet", "Other",
];

export const SESSION_TIMES: Record<Exclude<BookingSession, "custom">, { start: string; end: string }> = {
  full_day: { start: "07:00", end: "19:00" },
  half_morning: { start: "07:00", end: "14:00" },
  half_evening: { start: "15:30", end: "21:30" },
};

/** Plans a programme category may use: its own packages plus the single-floor plans. */
export function plansFor(plans: RatePlan[], category: ProgrammeCategory | null) {
  return plans.filter((p) => p.active && (p.category === null || p.category === category));
}

export function floorNames(halls: Hall[], ids: number[]) {
  return ids.map((id) => halls.find((h) => h.id === id)?.name ?? "").filter(Boolean).join(" + ");
}

export const GUEST_SLABS: Record<ProgrammeCategory, string[]> = {
  other: ["0-50", "51-100", "101-250"],
  wedding: ["250-450"],
};
export const DEFAULT_ATTENDANTS = ["Manjusha", "Gurunath", "Janavhi"];

/** Upper bound of a slab like "51-100" → 100 (used for reporting). */
export function slabMax(slab: string | null | undefined) {
  if (!slab) return null;
  const m = slab.match(/(\d+)\s*$/);
  return m ? Number(m[1]) : null;
}
