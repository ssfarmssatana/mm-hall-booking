-- =====================================================================
-- Migration 0005: official rate card (effective 01/11/2022)
--   * halls become the 4 physical floors
--   * rate_plans = packages from the printed chart (wedding / other / single floor)
--   * bookings get rate_plan_id, session (full/half day) and floor_ids
--   * double-booking guard now works per floor (a First+Ground booking blocks both)
-- Run once in Supabase SQL Editor after 0001–0004.
-- =====================================================================

-- ---------- 0. Fix: audit trigger must work on tables keyed by "key"/"name" (settings) ----------
create or replace function audit_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  fields text[];
  oldj jsonb; newj jsonb; rid text;
begin
  if tg_op = 'INSERT' then
    newj := to_jsonb(new);
    rid := coalesce(newj->>'id', newj->>'key', newj->>'name', '');
    insert into audit_log (table_name, record_id, action, changed_by, new_data)
      values (tg_table_name, rid, 'insert', auth.uid(), newj);
    return new;
  elsif tg_op = 'UPDATE' then
    oldj := to_jsonb(old); newj := to_jsonb(new);
    rid := coalesce(newj->>'id', newj->>'key', newj->>'name', '');
    fields := array(select key from jsonb_each(newj) where newj->key is distinct from oldj->key and key not in ('updated_at','slot'));
    if array_length(fields, 1) is null then return new; end if;
    insert into audit_log (table_name, record_id, action, changed_by, changed_fields, old_data, new_data)
      values (tg_table_name, rid, 'update', auth.uid(), fields,
              (select jsonb_object_agg(f, oldj->f) from unnest(fields) f),
              (select jsonb_object_agg(f, newj->f) from unnest(fields) f));
    return new;
  else
    oldj := to_jsonb(old);
    rid := coalesce(oldj->>'id', oldj->>'key', oldj->>'name', '');
    insert into audit_log (table_name, record_id, action, changed_by, old_data)
      values (tg_table_name, rid, 'delete', auth.uid(), oldj);
    return old;
  end if;
end $$;

-- ---------- 1. Floors ----------
alter table halls add column if not exists code text;
update halls set name = 'First floor (AC)',  name_mr = 'पहिला मजला (वातानुकूलित)', floor = 'First floor',  is_ac = true,  code = 'first',  color = '#0f766e', sort_order = 2 where id = 1;
update halls set name = 'Second floor',      name_mr = 'दुसरा मजला',              floor = 'Second floor', is_ac = true,  code = 'second', color = '#7c3aed', sort_order = 3 where id = 2;
insert into halls (name, name_mr, floor, capacity, is_ac, base_rate, deposit_default, color, sort_order, code)
select 'Ground floor', 'तळमजला', 'Ground floor', null, false, 16000, 7000, '#b7791f', 1, 'ground'
 where not exists (select 1 from halls where code = 'ground');
insert into halls (name, name_mr, floor, capacity, is_ac, base_rate, deposit_default, color, sort_order, code)
select 'Third floor', 'तिसरा मजला', 'Third floor', null, false, 14000, 7000, '#475569', 4, 'third'
 where not exists (select 1 from halls where code = 'third');
update halls set base_rate = 43000, deposit_default = 10000 where code = 'first';
update halls set base_rate = 38000, deposit_default = 10000 where code = 'second';
create unique index if not exists halls_code_idx on halls (code);

-- ---------- 2. Rate plans (packages) ----------
create type programme_category as enum ('wedding', 'other');
create type booking_session as enum ('full_day', 'half_morning', 'half_evening', 'custom');

create table rate_plans (
  id serial primary key,
  code text unique not null,
  name text not null,
  name_mr text,
  category programme_category,           -- null = any programme (single floors)
  floor_codes text[] not null,           -- physical floors occupied
  is_ac boolean not null default false,
  full_rate numeric(12,2) not null,
  full_deposit numeric(12,2) not null,
  half_rate numeric(12,2),               -- null = half day not offered
  half_deposit numeric(12,2),
  sort_order integer not null default 0,
  active boolean not null default true
);
alter table rate_plans enable row level security;
create policy "rate_plans read" on rate_plans for select to authenticated using (is_staff());
create policy "rate_plans admin" on rate_plans for all to authenticated using (is_admin()) with check (is_admin());
create trigger audit_rate_plans after insert or update or delete on rate_plans for each row execute function audit_trigger();

insert into rate_plans (code, name, name_mr, category, floor_codes, is_ac, full_rate, full_deposit, half_rate, half_deposit, sort_order) values
  -- मंगलकार्य (लग्न / मुंज) – full day only
  ('wed_first_ground',  'First floor (AC) + Ground floor',      'पहिला मजला वातानुकुलित व तळमजला',   'wedding', '{first,ground}',  true,  70000, 10000, null,  null, 1),
  ('wed_second_third',  'Second floor (AC) + Third floor',      'दुसरा मजला वातानुकुलित व तिसरा मजला','wedding', '{second,third}',  true,  63000, 10000, null,  null, 2),
  ('wed_second_third_nonac','Second + Third floor (non-AC)',    'दुसरा व तिसरा मजला (विनावातानुकुलित)','wedding', '{second,third}', false, 50000,  7000, null,  null, 3),
  -- इतर कार्यक्रम – full / half day
  ('oth_first_ground',  'First floor (AC) + Ground floor',      'पहिला मजला वातानुकुलित व तळमजला',   'other',   '{first,ground}',  true,  55000, 10000, 37000, 5000, 4),
  ('oth_second_third',  'Second floor (AC) + Third floor',      'दुसरा मजला वातानुकुलित व तिसरा मजला','other',   '{second,third}',  true,  51000, 10000, 34000, 5000, 5),
  ('oth_second_third_nonac','Second + Third floor (non-AC)',    'दुसरा व तिसरा मजला (विनावातानुकुलित)','other',   '{second,third}', false, 38000,  7000, 28000, 5000, 6),
  -- single floors – any programme (second-floor half-day deposit is ₹5,000: the chart's printed totals 34,500 / 27,420 only add up with that)
  ('ground',            'Ground floor',                         'तळमजला',                              null,      '{ground}',        false, 16000,  7000, 12000, 4000, 7),
  ('first_ac',          'First floor (AC)',                     'पहिला मजला (वातानुकुलित)',           null,      '{first}',         true,  43000, 10000, 28000, 4000, 8),
  ('second_ac',         'Second floor (AC)',                    'दुसरा मजला (वातानुकुलित)',           null,      '{second}',        true,  38000, 10000, 25000, 5000, 9),
  ('second_nonac',      'Second floor (non-AC)',                'दुसरा मजला (विनावातानुकुलित)',       null,      '{second}',        false, 28000, 10000, 19000, 5000, 10),
  ('third',             'Third floor',                          'तिसरा मजला',                          null,      '{third}',         false, 14000,  7000, 11000, 4000, 11);

-- ---------- 3. Settings from the chart ----------
insert into settings (key, value) values
  ('ac_extension_rate', '2500'),      -- per hour, first & second floor
  ('time_extension_rate', '3000'),    -- per hour beyond scheduled time
  ('full_day_start', '"07:00"'), ('full_day_end', '"19:00"'),
  ('half_morning_start', '"07:00"'), ('half_morning_end', '"14:00"'),
  ('half_evening_start', '"15:30"'), ('half_evening_end', '"21:30"'),
  ('rate_card_effective', '"01/11/2022"'),
  ('registration_no', '"F-5551 (Mumbai)"')
on conflict (key) do nothing;
update settings set value = '"7045022016"' where key = 'org_phone' and value = '""';
update settings set value = to_jsonb(
'1. Full day: 7.00 am to 7.00 pm. Half day: 7.00 am to 2.00 pm or 3.30 pm to 9.30 pm.
2. Air-conditioning runs for 5 continuous hours on a full day and 3 continuous hours on a half day. AC beyond this: ₹2,500 per hour. Time beyond the booked slot: ₹3,000 per hour.
3. Rates are for the bare hall. Catering, decoration and other services are through the Mandal''s appointed vendors only.
4. GST at 18% is payable on hall charges.
5. Extra time and other charges are deducted from the security deposit. The balance deposit is refunded 8–10 days after the function, within one month.
6. Up to three consecutive days: one day''s deposit; more than three consecutive days: two days'' deposit.
7. The person booking must read and accept all rules and conditions of the Mandal.'::text)
 where key = 'terms';
update settings set value = to_jsonb(
'१. पूर्ण दिवस: सकाळी ७.०० ते संध्याकाळी ७.०० पर्यंत. अर्धा दिवस: सकाळी ७.०० ते दुपारी २.०० व सायं. ३.३० ते रात्री ९.३० पर्यंत.
२. पूर्ण दिवसासाठी वातानुकूलन कालावधी सलगपणे ०५ तास; अर्धा दिवसासाठी ०३ तास. वातानुकूलन वाढल्यास प्रती तास ₹२,५००. नियोजित वेळेपेक्षा वेळ वाढल्यास प्रति तास ₹३,०००.
३. उपरोक्त भाडे आकार हा पूर्णपणे मोकळ्या सभागृहाचा आहे. कॅटरिंग सर्विस, डेकोरेशन व अन्य सुविधांसाठी मोनोपॉली आहे.
४. सभागृह भाड्यावर १८% जीएसटी लागू.
५. अधिक वेळ व अन्य आकार अनामत रकमेतून घेण्यात येतील. अनामत रक्कम समारंभानंतर ८ ते १० दिवसांनी परंतु एक महिन्याच्या आत परत करण्यात येईल.
६. सलग तीन दिवसांपर्यंतच्या आरक्षणासाठी एक दिवसाची अनामत व तीन दिवसांपेक्षा अधिक सलग दिवसांच्या आरक्षणासाठी दोन दिवसांची अनामत रक्कम.
७. कृपया आरक्षण करताना सभागृह आरक्षणासंबंधीचे सर्व नियम/अटी इ. आरक्षणकर्त्याने समजावून घेणे.'::text)
 where key = 'terms_mr';

alter type charge_kind add value if not exists 'ac_extension';
alter type charge_kind add value if not exists 'time_extension';

-- ---------- 4. Bookings: package, session, floors ----------
alter table bookings
  add column if not exists rate_plan_id integer references rate_plans(id),
  add column if not exists session booking_session not null default 'custom',
  add column if not exists category programme_category,
  add column if not exists floor_ids integer[] not null default '{}';

alter table enquiries add column if not exists rate_plan_id integer references rate_plans(id);
alter table enquiries add column if not exists session booking_session;

-- Existing bookings: floor = old hall_id
update bookings set floor_ids = array[hall_id] where floor_ids = '{}';

-- Per-floor occupancy rows (maintained by trigger) carry the exclusion constraint.
alter table bookings drop constraint if exists bookings_no_overlap;
create table booking_floors (
  booking_id integer not null references bookings(id) on delete cascade,
  hall_id integer not null references halls(id),
  slot tstzrange not null,
  primary key (booking_id, hall_id),
  constraint booking_floors_no_overlap exclude using gist (hall_id with =, slot with &&)
);
alter table booking_floors enable row level security;
create policy "booking_floors read" on booking_floors for select to authenticated using (is_staff());

create or replace function sync_booking_floors() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from booking_floors where booking_id = new.id;
  if new.status in ('tentative', 'confirmed', 'blocked') then
    insert into booking_floors (booking_id, hall_id, slot)
      select new.id, f, new.slot from unnest(new.floor_ids) f;
  end if;
  return new;
end $$;

-- Resolve floors from the rate plan before write, then sync occupancy after write.
create or replace function bookings_resolve_floors() returns trigger
language plpgsql security definer set search_path = public as $$
declare codes text[];
begin
  if new.rate_plan_id is not null then
    select floor_codes into codes from rate_plans where id = new.rate_plan_id;
    select coalesce(array_agg(h.id order by h.sort_order), '{}') into new.floor_ids from halls h where h.code = any(codes);
    if array_length(new.floor_ids, 1) is null then raise exception 'Rate plan has no matching floors'; end if;
    new.hall_id := new.floor_ids[1];
  elsif new.floor_ids = '{}' then
    new.floor_ids := array[new.hall_id];
  end if;
  return new;
end $$;
create trigger bookings_floors_bw before insert or update on bookings for each row execute function bookings_resolve_floors();
create trigger bookings_floors_aw after insert or update on bookings for each row execute function sync_booking_floors();

-- Backfill occupancy for existing active bookings
insert into booking_floors (booking_id, hall_id, slot)
  select b.id, f, b.slot from bookings b, unnest(b.floor_ids) f where b.status in ('tentative', 'confirmed', 'blocked')
on conflict do nothing;

-- ---------- 5. Convert enquiry with package ----------
create or replace function convert_enquiry(
  p_enquiry_id integer, p_hall_id integer, p_start_at timestamptz, p_end_at timestamptz,
  p_hall_charges numeric, p_deposit numeric, p_status booking_status default 'tentative',
  p_rate_plan_id integer default null, p_session booking_session default 'custom', p_category programme_category default null
) returns integer
language plpgsql security definer set search_path = public as $$
declare e enquiries%rowtype; bid integer;
begin
  if not is_staff() then raise exception 'Not permitted'; end if;
  select * into e from enquiries where id = p_enquiry_id for update;
  if e.converted_booking_id is not null then raise exception 'Enquiry already converted'; end if;
  insert into bookings (enquiry_id, hall_id, rate_plan_id, session, category, customer_name, mobile, email, address, programme_type,
                        expected_guests, start_at, end_at, status, hall_charges, deposit_amount, gst_rate, created_by)
  values (e.id, coalesce(p_hall_id, 1), p_rate_plan_id, p_session, p_category, e.customer_name, e.mobile, e.email, e.address, e.programme_type,
          e.expected_guests, p_start_at, p_end_at, p_status, p_hall_charges, p_deposit,
          coalesce((select (value->>0)::numeric from settings where key='gst_rate'), 18), auth.uid())
  returning id into bid;
  update enquiries set status = 'booked', converted_booking_id = bid, updated_at = now() where id = e.id;
  return bid;
end $$;
drop function if exists convert_enquiry(integer, integer, timestamptz, timestamptz, numeric, numeric, booking_status);

-- ---------- 6. Reports: hall filter now means "floor is part of the booking" ----------
create or replace function dashboard_stats(p_from date, p_to date, p_hall integer default null, p_basis text default 'booking_date')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  enq_total int; enq_converted int; enq_lost int; enq_open int;
  conf_value numeric; collections numeric; outstanding numeric; dep_held numeric; dep_pending numeric;
  bookings_confirmed int; bookings_tentative int; bookings_cancelled int;
begin
  select count(*), count(*) filter (where status = 'booked'), count(*) filter (where status = 'lost'),
         count(*) filter (where status in ('new', 'follow_up'))
    into enq_total, enq_converted, enq_lost, enq_open
    from enquiries
   where created_at::date between p_from and p_to
     and (p_hall is null or preferred_hall_id = p_hall);

  with bk as (
    select b.*, f.total_payable, f.balance, f.deposit_held, f.paid
      from bookings b join booking_financials f on f.booking_id = b.id
     where (p_hall is null or p_hall = any(b.floor_ids))
       and (case when p_basis = 'event_date' then (b.start_at at time zone 'Asia/Kolkata')::date else b.booking_date end) between p_from and p_to
  )
  select coalesce(sum(total_payable) filter (where status = 'confirmed'), 0),
         coalesce(sum(balance) filter (where status in ('confirmed', 'tentative', 'cancelled') and balance > 0), 0),
         coalesce(sum(deposit_held) filter (where status in ('confirmed', 'tentative')), 0),
         coalesce(sum(deposit_held) filter (where status = 'cancelled' or end_at < now()), 0),
         count(*) filter (where status = 'confirmed'), count(*) filter (where status = 'tentative'), count(*) filter (where status = 'cancelled')
    into conf_value, outstanding, dep_held, dep_pending, bookings_confirmed, bookings_tentative, bookings_cancelled
    from bk;

  select coalesce(sum(case when kind in ('advance', 'instalment') then amount when kind = 'refund' then -amount else 0 end), 0)
    into collections
    from payments p join bookings b on b.id = p.booking_id
   where p.paid_on between p_from and p_to and (p_hall is null or p_hall = any(b.floor_ids));

  return jsonb_build_object(
    'enquiries_total', enq_total, 'enquiries_converted', enq_converted, 'enquiries_lost', enq_lost, 'enquiries_open', enq_open,
    'conversion_pct', case when enq_total = 0 then 0 else round(enq_converted::numeric * 100 / enq_total, 1) end,
    'confirmed_value', conf_value, 'collections', collections, 'outstanding', outstanding,
    'deposits_held', dep_held, 'deposits_refund_pending', dep_pending,
    'bookings_confirmed', bookings_confirmed, 'bookings_tentative', bookings_tentative, 'bookings_cancelled', bookings_cancelled
  );
end $$;

create or replace function monthly_report(p_from date, p_to date, p_hall integer default null)
returns table (month date, enquiries bigint, converted bigint, lost bigint, bookings_confirmed bigint, bookings_cancelled bigint, confirmed_value numeric, collections numeric, events_held bigint)
language sql stable security definer set search_path = public as $$
  with months as (
    select generate_series(date_trunc('month', p_from)::date, date_trunc('month', p_to)::date, interval '1 month')::date as month
  ),
  e as (
    select date_trunc('month', created_at)::date as month, count(*) as enquiries,
           count(*) filter (where status = 'booked') as converted, count(*) filter (where status = 'lost') as lost
      from enquiries where created_at::date between p_from and p_to and (p_hall is null or preferred_hall_id = p_hall) group by 1
  ),
  b as (
    select date_trunc('month', bk.booking_date)::date as month,
           count(*) filter (where bk.status = 'confirmed') as bookings_confirmed,
           count(*) filter (where bk.status = 'cancelled') as bookings_cancelled,
           coalesce(sum(f.total_payable) filter (where bk.status = 'confirmed'), 0) as confirmed_value
      from bookings bk join booking_financials f on f.booking_id = bk.id
     where bk.booking_date between p_from and p_to and (p_hall is null or p_hall = any(bk.floor_ids)) group by 1
  ),
  ev as (
    select date_trunc('month', (start_at at time zone 'Asia/Kolkata'))::date as month, count(*) as events_held
      from bookings where status = 'confirmed' and (start_at at time zone 'Asia/Kolkata')::date between p_from and p_to
       and (p_hall is null or p_hall = any(floor_ids)) group by 1
  ),
  p as (
    select date_trunc('month', pm.paid_on)::date as month,
           coalesce(sum(case when pm.kind in ('advance', 'instalment') then pm.amount when pm.kind = 'refund' then -pm.amount else 0 end), 0) as collections
      from payments pm join bookings bk on bk.id = pm.booking_id
     where pm.paid_on between p_from and p_to and (p_hall is null or p_hall = any(bk.floor_ids)) group by 1
  )
  select m.month, coalesce(e.enquiries, 0), coalesce(e.converted, 0), coalesce(e.lost, 0),
         coalesce(b.bookings_confirmed, 0), coalesce(b.bookings_cancelled, 0), coalesce(b.confirmed_value, 0),
         coalesce(p.collections, 0), coalesce(ev.events_held, 0)
    from months m left join e on e.month = m.month left join b on b.month = m.month left join p on p.month = m.month left join ev on ev.month = m.month
   order by m.month;
$$;

-- ---------- 7. Backup: include rate plans and new columns ----------
create or replace function export_all() returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() and auth.role() <> 'service_role' then raise exception 'Admin only'; end if;
  return jsonb_build_object(
    'exported_at', now(), 'version', 2,
    'settings', (select coalesce(jsonb_agg(to_jsonb(s)), '[]') from settings s),
    'counters', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from counters c),
    'halls', (select coalesce(jsonb_agg(to_jsonb(h)), '[]') from halls h),
    'rate_plans', (select coalesce(jsonb_agg(to_jsonb(r)), '[]') from rate_plans r),
    'profiles', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from profiles p),
    'enquiries', (select coalesce(jsonb_agg(to_jsonb(e)), '[]') from enquiries e),
    'enquiry_followups', (select coalesce(jsonb_agg(to_jsonb(f)), '[]') from enquiry_followups f),
    'bookings', (select coalesce(jsonb_agg(to_jsonb(b) - 'slot'), '[]') from bookings b),
    'booking_charges', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from booking_charges c),
    'payments', (select coalesce(jsonb_agg(to_jsonb(p)), '[]') from payments p),
    'payment_dues', (select coalesce(jsonb_agg(to_jsonb(d)), '[]') from payment_dues d),
    'audit_log', (select coalesce(jsonb_agg(to_jsonb(a)), '[]') from audit_log a)
  );
end $$;

create or replace function restore_all(p jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Admin only'; end if;
  alter table bookings disable trigger audit_bookings;
  alter table payments disable trigger audit_payments;
  alter table booking_charges disable trigger audit_charges;
  alter table enquiries disable trigger audit_enquiries;
  alter table halls disable trigger audit_halls;
  alter table settings disable trigger audit_settings;
  alter table rate_plans disable trigger audit_rate_plans;

  delete from payment_dues; delete from payments; delete from booking_charges; delete from booking_floors;
  update enquiries set converted_booking_id = null;
  delete from bookings; delete from enquiry_followups; delete from enquiries;
  delete from rate_plans; delete from halls; delete from settings; delete from counters;

  insert into settings select * from jsonb_populate_recordset(null::settings, p->'settings');
  insert into counters select * from jsonb_populate_recordset(null::counters, p->'counters');
  insert into halls select * from jsonb_populate_recordset(null::halls, p->'halls');
  insert into rate_plans select * from jsonb_populate_recordset(null::rate_plans, coalesce(p->'rate_plans', '[]'));
  insert into enquiries (id, enquiry_no, customer_name, mobile, email, address, preferred_hall_id, event_date, start_time, end_time,
     programme_type, expected_guests, quoted_amount, source, status, lost_reason, next_follow_up, notes, assigned_to, created_by, created_at, updated_at, rate_plan_id, session)
    select id, enquiry_no, customer_name, mobile, email, address, preferred_hall_id, event_date, start_time, end_time,
     programme_type, expected_guests, quoted_amount, source, status, lost_reason, next_follow_up, notes, assigned_to, created_by, created_at, updated_at, rate_plan_id, session
    from jsonb_populate_recordset(null::enquiries, p->'enquiries');
  insert into enquiry_followups select * from jsonb_populate_recordset(null::enquiry_followups, p->'enquiry_followups');
  insert into bookings (id, booking_no, booking_date, enquiry_id, hall_id, customer_name, mobile, email, address, member_no, programme_type,
     expected_guests, start_at, end_at, buffer_minutes, status, tentative_expires_at, hall_charges, member_discount, gst_rate, deposit_amount,
     cancelled_at, cancellation_reason, cancellation_charge, rescheduled_from_id, original_start_at, original_end_at, terms_accepted, notes, created_by, created_at, updated_at,
     rate_plan_id, session, category, floor_ids)
    select id, booking_no, booking_date, enquiry_id, hall_id, customer_name, mobile, email, address, member_no, programme_type,
     expected_guests, start_at, end_at, buffer_minutes, status, tentative_expires_at, hall_charges, member_discount, gst_rate, deposit_amount,
     cancelled_at, cancellation_reason, cancellation_charge, rescheduled_from_id, original_start_at, original_end_at, terms_accepted, notes, created_by, created_at, updated_at,
     rate_plan_id, coalesce(session, 'custom'), category, coalesce(floor_ids, '{}')
    from jsonb_populate_recordset(null::bookings, p->'bookings');
  update enquiries e set converted_booking_id = (x->>'converted_booking_id')::int
    from jsonb_array_elements(p->'enquiries') x where e.id = (x->>'id')::int and x->>'converted_booking_id' is not null;
  insert into booking_charges select * from jsonb_populate_recordset(null::booking_charges, p->'booking_charges');
  insert into payments select * from jsonb_populate_recordset(null::payments, p->'payments');
  insert into payment_dues select * from jsonb_populate_recordset(null::payment_dues, p->'payment_dues');

  perform setval('enquiries_id_seq', coalesce((select max(id) from enquiries), 0) + 1, false);
  perform setval('enquiry_followups_id_seq', coalesce((select max(id) from enquiry_followups), 0) + 1, false);
  perform setval('bookings_id_seq', coalesce((select max(id) from bookings), 0) + 1, false);
  perform setval('booking_charges_id_seq', coalesce((select max(id) from booking_charges), 0) + 1, false);
  perform setval('payments_id_seq', coalesce((select max(id) from payments), 0) + 1, false);
  perform setval('payment_dues_id_seq', coalesce((select max(id) from payment_dues), 0) + 1, false);
  perform setval('halls_id_seq', coalesce((select max(id) from halls), 0) + 1, false);
  perform setval('rate_plans_id_seq', coalesce((select max(id) from rate_plans), 0) + 1, false);

  alter table bookings enable trigger audit_bookings;
  alter table payments enable trigger audit_payments;
  alter table booking_charges enable trigger audit_charges;
  alter table enquiries enable trigger audit_enquiries;
  alter table halls enable trigger audit_halls;
  alter table settings enable trigger audit_settings;
  alter table rate_plans enable trigger audit_rate_plans;
  insert into audit_log (table_name, record_id, action, changed_by) values ('system', 'restore', 'restore', auth.uid());
end $$;

alter publication supabase_realtime add table rate_plans;
