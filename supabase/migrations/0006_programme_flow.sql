-- =====================================================================
-- Migration 0006: office feedback of 09/12/2026
--   * second floor shows that it has an AC hall
--   * programme type = Marriage/Munj or Birthday/Engagement/Other, guest slabs, attended-by
--   * "Blocked" = prospect hold, "Confirmed" = full payment received
--   * public confirmation link per booking (for WhatsApp / SMS)
-- Run once in Supabase SQL Editor after 0005.
-- =====================================================================

-- 1. Floor naming
update halls set name = 'Second floor (AC hall)', name_mr = 'दुसरा मजला (वातानुकूलित सभागृह)' where code = 'second';

-- 2. New fields
alter table enquiries
  add column if not exists category programme_category,
  add column if not exists guest_slab text,
  add column if not exists attended_by text;

alter table bookings
  add column if not exists guest_slab text,
  add column if not exists attended_by text,
  add column if not exists public_token text unique default replace(gen_random_uuid()::text, '-', '');

update bookings set public_token = replace(gen_random_uuid()::text, '-', '') where public_token is null;

-- 3. Staff who attend customers (editable in Settings)
insert into settings (key, value) values
  ('attendants', '["Manjusha", "Gurunath", "Janavhi"]'),
  ('guest_slabs_other', '["0-50", "51-100", "101-250"]'),
  ('guest_slabs_wedding', '["250-450"]')
on conflict (key) do nothing;

-- 4. Confirmed = full payment. Blocks confirmation while a balance remains (admins may override).
create or replace function bookings_before_write() returns trigger
language plpgsql security definer set search_path = public as $$
declare r user_role := my_role(); bal numeric;
begin
  if tg_op = 'INSERT' then
    if new.booking_no is null or new.booking_no = 0 then
      new.booking_no := next_counter('booking');
    end if;
    if new.buffer_minutes = 0 then
      new.buffer_minutes := coalesce((select (value->>0)::int from settings where key = 'buffer_minutes'), 0);
    end if;
    if new.status = 'tentative' and new.tentative_expires_at is null then
      new.tentative_expires_at := now() + (coalesce((select (value->>0)::int from settings where key = 'tentative_hold_days'), 3) || ' days')::interval;
    end if;
    if new.member_discount <> 0 and r not in ('admin', 'accounts') then
      raise exception 'Only accounts/admin may apply a member discount';
    end if;
    if new.status = 'confirmed' and r <> 'admin' then
      -- a brand-new booking cannot have payments yet; it starts as a block (prospect)
      new.status := 'tentative';
    end if;
  else
    if new.buffer_minutes = 0 then
      new.buffer_minutes := coalesce((select (value->>0)::int from settings where key = 'buffer_minutes'), 0);
    end if;
    if new.member_discount is distinct from old.member_discount and r not in ('admin', 'accounts') then
      raise exception 'Only accounts/admin may change the member discount';
    end if;
    if new.status = 'cancelled' and old.status <> 'cancelled' then
      if r not in ('admin', 'accounts') then
        raise exception 'Only accounts/admin may cancel a booking';
      end if;
      new.cancelled_at := coalesce(new.cancelled_at, now());
    end if;
    if new.status = 'confirmed' and old.status <> 'confirmed' and r <> 'admin' then
      select coalesce(sum(case when kind in ('advance','instalment') then amount when kind = 'refund' then -amount else 0 end), 0)
        into bal from payments where booking_id = new.id;
      bal := round((new.hall_charges + coalesce((select sum(amount) from booking_charges where booking_id = new.id), 0) - new.member_discount) * (1 + new.gst_rate / 100), 2) - bal;
      if bal > 0 then
        raise exception 'Confirmation needs full payment. Balance remaining: Rs. %', bal;
      end if;
    end if;
    if (new.start_at, new.end_at) is distinct from (old.start_at, old.end_at) then
      new.original_start_at := coalesce(old.original_start_at, old.start_at);
      new.original_end_at := coalesce(old.original_end_at, old.end_at);
    end if;
    if new.status = 'confirmed' then new.tentative_expires_at := null; end if;
  end if;
  new.slot := tstzrange(new.start_at - make_interval(mins => new.buffer_minutes),
                        new.end_at + make_interval(mins => new.buffer_minutes), '[)');
  return new;
end $$;

-- Auto-confirm when the balance reaches zero after a payment is recorded.
create or replace function payments_after_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare bal numeric; st booking_status;
begin
  select status into st from bookings where id = new.booking_id;
  if st = 'tentative' and new.kind in ('advance', 'instalment') then
    select balance into bal from booking_financials where booking_id = new.booking_id;
    if bal <= 0 then
      update bookings set status = 'confirmed' where id = new.booking_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists payments_ai on payments;
create trigger payments_ai after insert on payments for each row execute function payments_after_insert();

-- 5. Public confirmation page (no login). Returns only what the customer needs to see.
create or replace function public_booking(p_token text) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare b bookings%rowtype; f booking_financials%rowtype; out jsonb;
begin
  if p_token is null or length(p_token) < 20 then return null; end if;
  select * into b from bookings where public_token = p_token;
  if not found then return null; end if;
  select * into f from booking_financials where booking_id = b.id;
  out := jsonb_build_object(
    'booking_no', b.booking_no, 'booking_date', b.booking_date, 'status', b.status,
    'customer_name', b.customer_name, 'mobile', right(b.mobile, 4),
    'programme', coalesce(b.programme_type, ''), 'category', b.category, 'guest_slab', b.guest_slab,
    'session', b.session, 'start_at', b.start_at, 'end_at', b.end_at,
    'package', (select name from rate_plans where id = b.rate_plan_id),
    'package_mr', (select name_mr from rate_plans where id = b.rate_plan_id),
    'floors', (select string_agg(h.name, ' + ' order by h.sort_order) from halls h where h.id = any(b.floor_ids)),
    'hall_charges', b.hall_charges, 'extra_charges', f.extra_charges, 'member_discount', b.member_discount,
    'gst_rate', b.gst_rate, 'gst_amount', f.gst_amount, 'total_payable', f.total_payable,
    'paid', f.paid, 'balance', f.balance, 'deposit_amount', b.deposit_amount, 'deposit_received', f.deposit_received,
    'tentative_expires_at', b.tentative_expires_at, 'cancelled_at', b.cancelled_at,
    'payments', (select coalesce(jsonb_agg(jsonb_build_object('receipt_no', p.receipt_no, 'paid_on', p.paid_on, 'kind', p.kind, 'amount', p.amount, 'mode', p.mode) order by p.paid_on, p.id), '[]') from payments p where p.booking_id = b.id and p.kind in ('advance','instalment','deposit')),
    'org', (select jsonb_object_agg(key, value) from settings where key in ('org_name','org_name_mr','org_address','org_phone','gstin','terms','terms_mr'))
  );
  return out;
end $$;
revoke all on function public_booking(text) from public;
grant execute on function public_booking(text) to anon, authenticated, service_role;

-- 6. Convert enquiry: carry programme type, guest slab and attended-by across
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
  insert into bookings (enquiry_id, hall_id, rate_plan_id, session, category, guest_slab, attended_by, customer_name, mobile, email, address, programme_type,
                        expected_guests, start_at, end_at, status, hall_charges, deposit_amount, gst_rate, created_by)
  values (e.id, coalesce(p_hall_id, 1), p_rate_plan_id, p_session, coalesce(p_category, e.category), e.guest_slab, e.attended_by, e.customer_name, e.mobile, e.email, e.address, e.programme_type,
          e.expected_guests, p_start_at, p_end_at, p_status, p_hall_charges, p_deposit,
          coalesce((select (value->>0)::numeric from settings where key='gst_rate'), 18), auth.uid())
  returning id into bid;
  update enquiries set status = 'booked', converted_booking_id = bid, updated_at = now() where id = e.id;
  return bid;
end $$;

-- 7. Backup/restore carries the new columns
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
  alter table payments disable trigger payments_ai;

  delete from payment_dues; delete from payments; delete from booking_charges; delete from booking_floors;
  update enquiries set converted_booking_id = null;
  delete from bookings; delete from enquiry_followups; delete from enquiries;
  delete from rate_plans; delete from halls; delete from settings; delete from counters;

  insert into settings select * from jsonb_populate_recordset(null::settings, p->'settings');
  insert into counters select * from jsonb_populate_recordset(null::counters, p->'counters');
  insert into halls select * from jsonb_populate_recordset(null::halls, p->'halls');
  insert into rate_plans select * from jsonb_populate_recordset(null::rate_plans, coalesce(p->'rate_plans', '[]'));
  insert into enquiries (id, enquiry_no, customer_name, mobile, email, address, preferred_hall_id, event_date, start_time, end_time,
     programme_type, expected_guests, quoted_amount, source, status, lost_reason, next_follow_up, notes, assigned_to, created_by, created_at, updated_at, rate_plan_id, session, category, guest_slab, attended_by)
    select id, enquiry_no, customer_name, mobile, email, address, preferred_hall_id, event_date, start_time, end_time,
     programme_type, expected_guests, quoted_amount, source, status, lost_reason, next_follow_up, notes, assigned_to, created_by, created_at, updated_at, rate_plan_id, session, category, guest_slab, attended_by
    from jsonb_populate_recordset(null::enquiries, p->'enquiries');
  insert into enquiry_followups select * from jsonb_populate_recordset(null::enquiry_followups, p->'enquiry_followups');
  insert into bookings (id, booking_no, booking_date, enquiry_id, hall_id, customer_name, mobile, email, address, member_no, programme_type,
     expected_guests, start_at, end_at, buffer_minutes, status, tentative_expires_at, hall_charges, member_discount, gst_rate, deposit_amount,
     cancelled_at, cancellation_reason, cancellation_charge, rescheduled_from_id, original_start_at, original_end_at, terms_accepted, notes, created_by, created_at, updated_at,
     rate_plan_id, session, category, floor_ids, guest_slab, attended_by, public_token)
    select id, booking_no, booking_date, enquiry_id, hall_id, customer_name, mobile, email, address, member_no, programme_type,
     expected_guests, start_at, end_at, buffer_minutes, status, tentative_expires_at, hall_charges, member_discount, gst_rate, deposit_amount,
     cancelled_at, cancellation_reason, cancellation_charge, rescheduled_from_id, original_start_at, original_end_at, terms_accepted, notes, created_by, created_at, updated_at,
     rate_plan_id, coalesce(session, 'custom'), category, coalesce(floor_ids, '{}'), guest_slab, attended_by, coalesce(public_token, replace(gen_random_uuid()::text, '-', ''))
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
  alter table payments enable trigger payments_ai;
  insert into audit_log (table_name, record_id, action, changed_by) values ('system', 'restore', 'restore', auth.uid());
end $$;

