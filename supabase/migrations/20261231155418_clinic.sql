-- Clinic software: who may do what, patients, fees, bills, stock and expenses.
-- Every row belongs to a clinic, so a second clinic needs no new tables.
-- Money and stock change only through the functions in this file, so a bill, its number,
-- its payment and its stock are always saved together or not at all.

create schema app;
grant usage on schema app to authenticated;

-- Clinic and staff -----------------------------------------------------------

create table public.clinics (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  address text not null default '',
  phone text not null default '',
  email text not null default '',
  bill_prefix text not null check (bill_prefix ~ '^[A-Z]{2,5}$'),
  bill_note text not null default '',
  created_at timestamptz not null default now()
);

-- What each role may do. Policies and functions ask for a permission, never for a role by name.
create table public.role_permissions (
  role text not null,
  permission text not null check (permission in ('bill', 'cancel', 'stock', 'fees', 'money', 'settings')),
  primary key (role, permission)
);
insert into public.role_permissions values
  ('doctor', 'bill'), ('doctor', 'cancel'), ('doctor', 'stock'), ('doctor', 'fees'), ('doctor', 'money'), ('doctor', 'settings'),
  ('receptionist', 'bill'), ('receptionist', 'stock');

create table public.staff (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics,
  user_id uuid unique references auth.users on delete set null,
  email text not null unique check (email = lower(email)),
  name text not null,
  role text not null check (role in ('doctor', 'receptionist')),
  active boolean not null default true,
  created_at timestamptz not null default now()
);
create index on public.staff (clinic_id);

create function app.clinic_id() returns uuid language sql stable security definer set search_path = '' as $$
  select clinic_id from public.staff where user_id = auth.uid() and active
$$;

create function app.can(p_permission text) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.staff s join public.role_permissions r on r.role = s.role
    where s.user_id = auth.uid() and s.active and r.permission = p_permission)
$$;

create function app.today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- A login works only when a doctor has listed that email as staff, whichever is created first.
create function app.link_user() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email_confirmed_at is not null then
    update public.staff set user_id = new.id where email = lower(new.email) and user_id is null;
  end if;
  return new;
end $$;
create trigger link_staff after insert or update of email_confirmed_at on auth.users
  for each row execute function app.link_user();

create function app.link_staff() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.user_id := (select id from auth.users where lower(email) = new.email and email_confirmed_at is not null);
  return new;
end $$;
create trigger link_user before insert on public.staff for each row execute function app.link_staff();

-- Patients and fees ----------------------------------------------------------

create table public.patients (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default app.clinic_id() references public.clinics,
  name text not null check (btrim(name) <> ''),
  phone text not null default '',
  birth_year int check (birth_year between 1900 and 2200),
  place text not null default '',
  search text generated always as (lower(name || ' ' || phone)) stored,
  created_at timestamptz not null default now(),
  unique (clinic_id, id)
);

create table public.items (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default app.clinic_id() references public.clinics,
  kind text not null check (kind in ('service', 'medicine')),
  category text not null default '',
  name text not null check (btrim(name) <> ''),
  unit text not null default '',
  minutes int check (minutes > 0),
  price numeric(12,2) check (price >= 0), -- empty until the clinic sets it
  low_stock numeric(12,2) not null default 0 check (low_stock >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, kind, name),
  unique (clinic_id, id)
);

-- Bills ----------------------------------------------------------------------

create table public.bill_counters (
  clinic_id uuid references public.clinics,
  year text,
  last int not null,
  primary key (clinic_id, year)
);

create table public.bills (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics,
  request_id uuid not null,
  number text not null,
  bill_date date not null,
  patient_id uuid,
  patient_name text not null, -- as printed, even if the patient's details change later
  patient_phone text not null,
  clinic_name text not null,
  clinic_address text not null,
  clinic_contact text not null,
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null check (discount >= 0 and discount <= subtotal),
  total numeric(12,2) generated always as (subtotal - discount) stored,
  paid numeric(12,2) not null default 0 check (paid >= 0),
  cancelled_at timestamptz,
  cancel_reason text,
  due numeric(12,2) generated always as (case when cancelled_at is null then subtotal - discount - paid else 0 end) stored check (due >= 0),
  search text generated always as (lower(number || ' ' || patient_name || ' ' || patient_phone)) stored,
  created_by uuid not null references public.staff,
  created_at timestamptz not null default now(),
  unique (clinic_id, number),
  unique (clinic_id, request_id),
  foreign key (clinic_id, patient_id) references public.patients (clinic_id, id)
);
create index on public.bills (clinic_id, bill_date desc);
create index on public.bills (clinic_id, patient_id);
create index on public.bills (created_by);

create table public.bill_lines (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics,
  bill_id uuid not null references public.bills,
  item_id uuid not null,
  position int not null,
  name text not null,
  kind text not null,
  unit text not null,
  qty numeric(12,2) not null check (qty > 0),
  price numeric(12,2) not null check (price >= 0),
  amount numeric(12,2) not null,
  foreign key (clinic_id, item_id) references public.items (clinic_id, id)
);
create index on public.bill_lines (bill_id);
create index on public.bill_lines (clinic_id, item_id);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics,
  request_id uuid not null,
  bill_id uuid not null references public.bills,
  amount numeric(12,2) not null check (amount <> 0), -- a refund is negative
  mode text not null check (mode in ('cash', 'upi', 'card')),
  paid_on date not null,
  created_by uuid not null references public.staff,
  created_at timestamptz not null default now(),
  unique (clinic_id, request_id)
);
create index on public.payments (clinic_id, paid_on);
create index on public.payments (bill_id);
create index on public.payments (created_by);

-- Stock ----------------------------------------------------------------------

create table public.purchases (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics,
  request_id uuid not null,
  supplier text not null check (btrim(supplier) <> ''),
  invoice_no text not null default '',
  purchase_date date not null,
  total numeric(12,2) not null check (total >= 0),
  paid_on date, -- empty while the supplier is still owed
  mode text check (mode in ('cash', 'upi', 'card', 'bank')),
  void_reason text,
  created_by uuid not null references public.staff,
  created_at timestamptz not null default now(),
  unique (clinic_id, request_id)
);
create index on public.purchases (clinic_id, purchase_date desc);
create index on public.purchases (created_by);

create table public.batches (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null references public.clinics,
  item_id uuid not null,
  purchase_id uuid references public.purchases, -- empty for opening stock
  request_id uuid, -- set for opening stock, so a repeated request is not counted twice
  batch_no text not null default '',
  expiry date,
  received numeric(12,2) not null check (received > 0),
  qty numeric(12,2) not null check (qty >= 0),
  cost numeric(12,2) not null default 0 check (cost >= 0),
  created_at timestamptz not null default now(),
  foreign key (clinic_id, item_id) references public.items (clinic_id, id)
);
create index on public.batches (clinic_id, item_id);
create index on public.batches (purchase_id);

create table public.stock_moves (
  id bigint generated always as identity primary key,
  clinic_id uuid not null references public.clinics,
  batch_id uuid not null references public.batches,
  bill_line_id uuid references public.bill_lines,
  qty numeric(12,2) not null check (qty <> 0), -- in is positive, out is negative
  reason text not null check (reason in ('opening', 'purchase', 'sold', 'used', 'returned', 'count', 'void')),
  note text not null default '',
  moved_on date not null default app.today(),
  created_by uuid not null references public.staff,
  created_at timestamptz not null default now()
);
create index on public.stock_moves (batch_id);
create index on public.stock_moves (bill_line_id);
create index on public.stock_moves (clinic_id, created_at desc);
create index on public.stock_moves (created_by);

create view public.stock_levels with (security_invoker = true) as
  select i.id, i.clinic_id, i.name, i.unit, i.low_stock, i.price, i.active,
    coalesce(sum(b.qty) filter (where b.expiry is null or b.expiry >= app.today()), 0) as qty,
    coalesce(sum(b.qty) filter (where b.expiry < app.today()), 0) as expired,
    min(b.expiry) filter (where b.qty > 0 and b.expiry >= app.today()) as next_expiry
  from public.items i left join public.batches b on b.item_id = i.id
  where i.kind = 'medicine'
  group by i.id;

-- Expenses -------------------------------------------------------------------

create table public.recurring_expenses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default app.clinic_id() references public.clinics,
  category text not null check (btrim(category) <> ''),
  note text not null default '',
  amount numeric(12,2) not null check (amount > 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (clinic_id, id)
);

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  clinic_id uuid not null default app.clinic_id() references public.clinics,
  category text not null check (btrim(category) <> ''),
  note text not null default '',
  amount numeric(12,2) not null check (amount > 0),
  mode text not null check (mode in ('cash', 'upi', 'card', 'bank')),
  spent_on date not null default app.today(),
  recurring_id uuid,
  recurring_month date check (recurring_month = date_trunc('month', recurring_month)::date),
  removed boolean not null default false, -- hidden and not counted, but kept
  created_at timestamptz not null default now(),
  check ((recurring_id is null) = (recurring_month is null)),
  foreign key (clinic_id, recurring_id) references public.recurring_expenses (clinic_id, id)
);
create index on public.expenses (clinic_id, spent_on desc);
-- A repeating cost can be confirmed once a month.
create unique index on public.expenses (clinic_id, recurring_id, recurring_month) where not removed;

-- Access ---------------------------------------------------------------------

do $$ declare t text; begin
  foreach t in array array['clinics','role_permissions','staff','patients','items','bill_counters','bills','bill_lines','payments','purchases','batches','stock_moves','recurring_expenses','expenses'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
  end loop;
end $$;
revoke all on public.stock_levels from anon, authenticated;

grant select on public.clinics, public.role_permissions, public.staff, public.patients, public.items, public.bills, public.bill_lines,
  public.payments, public.purchases, public.batches, public.stock_moves, public.stock_levels, public.recurring_expenses, public.expenses to authenticated;
grant update (name, address, phone, email, bill_prefix, bill_note) on public.clinics to authenticated;
grant insert (clinic_id, email, name, role), update (name, role, active) on public.staff to authenticated;
grant insert (name, phone, birth_year, place), update (name, phone, birth_year, place) on public.patients to authenticated;
grant insert (kind, category, name, unit, minutes, price, low_stock), update (category, name, unit, minutes, price, low_stock, active) on public.items to authenticated;
grant insert (category, note, amount), update (category, note, amount, active) on public.recurring_expenses to authenticated;
grant insert (category, note, amount, mode, spent_on, recurring_id, recurring_month), update (removed) on public.expenses to authenticated;
alter table public.staff alter column clinic_id set default app.clinic_id();

create policy read on public.role_permissions for select to authenticated using ((select app.clinic_id()) is not null);
create policy read on public.clinics for select to authenticated using (id = (select app.clinic_id()));
create policy edit on public.clinics for update to authenticated using (id = (select app.clinic_id()) and (select app.can('settings')));
create policy read on public.staff for select to authenticated using (clinic_id = (select app.clinic_id()));
create policy add on public.staff for insert to authenticated with check (clinic_id = (select app.clinic_id()) and (select app.can('settings')));
-- Nobody can change their own role or switch themselves off, so a clinic cannot lock itself out.
create policy edit on public.staff for update to authenticated
  using (clinic_id = (select app.clinic_id()) and (select app.can('settings')) and user_id is distinct from (select auth.uid()));

create policy read on public.patients for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('bill')));
create policy add on public.patients for insert to authenticated with check (clinic_id = (select app.clinic_id()) and (select app.can('bill')));
create policy edit on public.patients for update to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('bill')));
create policy read on public.items for select to authenticated using (clinic_id = (select app.clinic_id()));
create policy add on public.items for insert to authenticated with check (clinic_id = (select app.clinic_id()) and (select app.can('fees')));
create policy edit on public.items for update to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('fees')));

create policy read on public.bills for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('bill')));
create policy read on public.bill_lines for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('bill')));
create policy read on public.payments for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('bill')));
create policy read on public.purchases for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('stock')));
create policy read on public.batches for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('stock')));
create policy read on public.stock_moves for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('stock')));

create policy read on public.recurring_expenses for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('money')));
create policy add on public.recurring_expenses for insert to authenticated with check (clinic_id = (select app.clinic_id()) and (select app.can('money')));
create policy edit on public.recurring_expenses for update to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('money')));
create policy read on public.expenses for select to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('money')));
create policy add on public.expenses for insert to authenticated with check (clinic_id = (select app.clinic_id()) and (select app.can('money')));
create policy edit on public.expenses for update to authenticated using (clinic_id = (select app.clinic_id()) and (select app.can('money')));

-- Actions --------------------------------------------------------------------
-- Each one checks the permission, then locks the clinic so two people cannot take the same bill number or the same bottle.

create function app.start(p_permission text) returns public.staff language plpgsql security definer set search_path = '' as $$
declare me public.staff;
begin
  if not app.can(p_permission) then raise exception 'Your login does not allow this.'; end if;
  select * into me from public.staff where user_id = auth.uid();
  perform 1 from public.clinics where id = me.clinic_id for no key update;
  return me;
end $$;

-- Takes stock from the batch that expires first. Expired stock is never sold or used.
create function app.take_stock(me public.staff, p_item uuid, p_qty numeric, p_reason text, p_line uuid, p_note text, p_on date) returns void
language plpgsql security definer set search_path = '' as $$
declare b record; need numeric := p_qty; n numeric; i public.items; have numeric;
begin
  select * into i from public.items where id = p_item and clinic_id = me.clinic_id and kind = 'medicine';
  if i.id is null then raise exception 'Medicine not found.'; end if;
  select coalesce(sum(qty), 0) into have from public.batches where item_id = p_item and (expiry is null or expiry >= app.today());
  if have < p_qty then raise exception 'Not enough stock of %: % left, % needed.', i.name, trim_scale(have), trim_scale(p_qty); end if;
  for b in select id, qty from public.batches where item_id = p_item and qty > 0 and (expiry is null or expiry >= app.today())
           order by expiry nulls last, created_at, id loop
    n := least(b.qty, need);
    update public.batches set qty = qty - n where id = b.id;
    insert into public.stock_moves (clinic_id, batch_id, bill_line_id, qty, reason, note, moved_on, created_by)
      values (me.clinic_id, b.id, p_line, -n, p_reason, coalesce(p_note, ''), p_on, me.id);
    need := need - n;
    exit when need = 0;
  end loop;
end $$;

-- p: {request_id, patient_id, bill_date, discount, paid, mode, lines: [{item_id, qty, price}]}
create function public.create_bill(p jsonb) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := app.start('bill');
  c public.clinics; pt public.patients; i public.items; l record;
  v_id uuid; v_line uuid; v_year text; v_seq int; v_sub numeric := 0;
  v_date date := coalesce((p->>'bill_date')::date, app.today());
  v_discount numeric := coalesce((p->>'discount')::numeric, 0);
  v_paid numeric := round(coalesce((p->>'paid')::numeric, 0), 2);
begin
  -- The same request sent twice, for example on a weak connection, returns the first bill.
  select id into v_id from public.bills where clinic_id = me.clinic_id and request_id = (p->>'request_id')::uuid;
  if v_id is not null then return v_id; end if;
  if v_date > app.today() then raise exception 'The bill date cannot be in the future.'; end if;
  if coalesce(jsonb_array_length(p->'lines'), 0) = 0 then raise exception 'Add at least one service or medicine.'; end if;
  if v_paid < 0 then raise exception 'The amount paid cannot be negative.'; end if;

  select * into c from public.clinics where id = me.clinic_id;
  if p->>'patient_id' is not null then
    select * into pt from public.patients where id = (p->>'patient_id')::uuid and clinic_id = me.clinic_id;
    if pt.id is null then raise exception 'Patient not found.'; end if;
  end if;
  select sum(round((x->>'qty')::numeric * (x->>'price')::numeric, 2)) into v_sub from jsonb_array_elements(p->'lines') x;
  if v_sub is null then raise exception 'Every line needs a quantity and a price.'; end if;
  if v_discount < 0 or v_discount > v_sub then raise exception 'The discount must be between 0 and the bill amount.'; end if;
  if v_paid > v_sub - v_discount then raise exception 'The amount paid is more than the bill total.'; end if;
  if pt.id is null and v_paid < v_sub - v_discount then raise exception 'Choose a patient to leave a balance due.'; end if;

  -- The Indian financial year starts in April. Numbers run in order with no gaps.
  v_year := to_char(v_date - interval '3 months', 'YY') || '-' || to_char(v_date + interval '9 months', 'YY');
  insert into public.bill_counters values (me.clinic_id, v_year, 1)
    on conflict (clinic_id, year) do update set last = public.bill_counters.last + 1 returning last into v_seq;
  insert into public.bills (clinic_id, request_id, number, bill_date, patient_id, patient_name, patient_phone, clinic_name, clinic_address, clinic_contact, subtotal, discount, paid, created_by)
    values (me.clinic_id, (p->>'request_id')::uuid, c.bill_prefix || '/' || v_year || '/' || lpad(v_seq::text, greatest(4, length(v_seq::text)), '0'), v_date,
      pt.id, coalesce(pt.name, 'Walk-in'), coalesce(pt.phone, ''), c.name, c.address, concat_ws(' · ', nullif(c.phone, ''), nullif(c.email, '')),
      v_sub, v_discount, v_paid, me.id)
    returning id into v_id;

  for l in select (x->>'item_id')::uuid item, (x->>'qty')::numeric qty, (x->>'price')::numeric price, n from jsonb_array_elements(p->'lines') with ordinality t(x, n) loop
    select * into i from public.items where id = l.item and clinic_id = me.clinic_id and active;
    if i.id is null then raise exception 'A service or medicine on this bill is no longer available.'; end if;
    if l.qty is null or l.qty <= 0 or l.qty <> round(l.qty, 2) then raise exception 'Check the quantity of %.', i.name; end if;
    if l.price is null or l.price < 0 then raise exception 'Enter a price for %.', i.name; end if;
    insert into public.bill_lines (clinic_id, bill_id, item_id, position, name, kind, unit, qty, price, amount)
      values (me.clinic_id, v_id, i.id, l.n, i.name, i.kind, i.unit, l.qty, l.price, round(l.qty * l.price, 2)) returning id into v_line;
    if i.kind = 'medicine' then perform app.take_stock(me, i.id, l.qty, 'sold', v_line, '', v_date); end if;
  end loop;

  if v_paid > 0 then
    insert into public.payments (clinic_id, request_id, bill_id, amount, mode, paid_on, created_by)
      values (me.clinic_id, (p->>'request_id')::uuid, v_id, v_paid, p->>'mode', v_date, me.id);
  end if;
  return v_id;
end $$;

create function public.add_payment(p_bill uuid, p_amount numeric, p_mode text, p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.staff := app.start('bill'); b public.bills;
begin
  if exists (select 1 from public.payments where clinic_id = me.clinic_id and request_id = p_request) then return; end if;
  select * into b from public.bills where id = p_bill and clinic_id = me.clinic_id;
  if b.id is null or b.cancelled_at is not null then raise exception 'This bill cannot take a payment.'; end if;
  if p_amount is null or p_amount <= 0 or round(p_amount, 2) > b.due then raise exception 'Enter an amount up to the balance due.'; end if;
  insert into public.payments (clinic_id, request_id, bill_id, amount, mode, paid_on, created_by)
    values (me.clinic_id, p_request, b.id, p_amount, p_mode, app.today(), me.id);
  update public.bills set paid = paid + round(p_amount, 2) where id = b.id;
end $$;

-- Keeps the bill and its number, returns its medicines to stock and records the refund today.
create function public.cancel_bill(p_bill uuid, p_reason text, p_refund_mode text) returns void
language plpgsql security definer set search_path = '' as $$
declare me public.staff := app.start('cancel'); b public.bills; m record;
begin
  select * into b from public.bills where id = p_bill and clinic_id = me.clinic_id;
  if b.id is null or b.cancelled_at is not null then raise exception 'This bill is already cancelled.'; end if;
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Give a reason for cancelling.'; end if;
  for m in select s.batch_id, s.bill_line_id, s.qty from public.stock_moves s join public.bill_lines l on l.id = s.bill_line_id where l.bill_id = b.id loop
    update public.batches set qty = qty - m.qty where id = m.batch_id;
    insert into public.stock_moves (clinic_id, batch_id, bill_line_id, qty, reason, note, created_by)
      values (me.clinic_id, m.batch_id, m.bill_line_id, -m.qty, 'returned', b.number || ' cancelled', me.id);
  end loop;
  if b.paid > 0 then
    insert into public.payments (clinic_id, request_id, bill_id, amount, mode, paid_on, created_by)
      values (me.clinic_id, gen_random_uuid(), b.id, -b.paid, p_refund_mode, app.today(), me.id);
  end if;
  update public.bills set paid = 0, cancelled_at = now(), cancel_reason = btrim(p_reason) where id = b.id;
end $$;

-- p: {request_id, opening, supplier, invoice_no, purchase_date, paid, mode, lines: [{item_id, batch_no, expiry, qty, cost}]}
-- Opening stock is what the clinic already had, so it adds no purchase and no money out.
create function public.add_stock(p jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare
  me public.staff := app.start('stock'); l record; v_purchase uuid; v_batch uuid;
  v_opening boolean := coalesce((p->>'opening')::boolean, false);
  v_date date := coalesce((p->>'purchase_date')::date, app.today());
begin
  if v_date > app.today() then raise exception 'The date cannot be in the future.'; end if;
  if coalesce(jsonb_array_length(p->'lines'), 0) = 0 then raise exception 'Add at least one medicine.'; end if;
  if v_opening then
    if exists (select 1 from public.batches where clinic_id = me.clinic_id and request_id = (p->>'request_id')::uuid) then return; end if;
  else
    if exists (select 1 from public.purchases where clinic_id = me.clinic_id and request_id = (p->>'request_id')::uuid) then return; end if;
    if btrim(coalesce(p->>'supplier', '')) = '' then raise exception 'Enter the supplier.'; end if;
    insert into public.purchases (clinic_id, request_id, supplier, invoice_no, purchase_date, total, paid_on, mode, created_by)
      values (me.clinic_id, (p->>'request_id')::uuid, btrim(p->>'supplier'), coalesce(p->>'invoice_no', ''), v_date,
        (select coalesce(sum(round(coalesce((x->>'cost')::numeric, 0), 2)), 0) from jsonb_array_elements(p->'lines') x),
        case when (p->>'paid')::boolean then v_date end, case when (p->>'paid')::boolean then p->>'mode' end, me.id)
      returning id into v_purchase;
  end if;
  for l in select (x->>'item_id')::uuid item, coalesce(x->>'batch_no', '') batch_no, (x->>'expiry')::date expiry,
             (x->>'qty')::numeric qty, coalesce((x->>'cost')::numeric, 0) cost from jsonb_array_elements(p->'lines') x loop
    if not exists (select 1 from public.items where id = l.item and clinic_id = me.clinic_id and kind = 'medicine') then raise exception 'Choose a medicine on every line.'; end if;
    if l.qty is null or l.qty <= 0 then raise exception 'Enter a quantity on every line.'; end if;
    insert into public.batches (clinic_id, item_id, purchase_id, request_id, batch_no, expiry, received, qty, cost)
      values (me.clinic_id, l.item, v_purchase, case when v_opening then (p->>'request_id')::uuid end, l.batch_no, l.expiry, l.qty, l.qty, l.cost) returning id into v_batch;
    insert into public.stock_moves (clinic_id, batch_id, qty, reason, moved_on, created_by)
      values (me.clinic_id, v_batch, l.qty, case when v_opening then 'opening' else 'purchase' end, v_date, me.id);
  end loop;
end $$;

create function public.use_stock(p_item uuid, p_qty numeric, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.staff := app.start('stock');
begin
  if p_qty is null or p_qty <= 0 or p_qty <> round(p_qty, 2) then raise exception 'Enter the quantity used.'; end if;
  perform app.take_stock(me, p_item, p_qty, 'used', null, p_note, app.today());
end $$;

-- Sets a batch to what is really on the shelf: a count, a breakage or expired stock thrown away.
create function public.count_stock(p_batch uuid, p_qty numeric, p_note text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.staff := app.start('stock'); b public.batches;
begin
  select * into b from public.batches where id = p_batch and clinic_id = me.clinic_id;
  if b.id is null or p_qty is null or p_qty < 0 then raise exception 'Enter the quantity on the shelf.'; end if;
  if btrim(coalesce(p_note, '')) = '' then raise exception 'Give a reason for the change.'; end if;
  if round(p_qty, 2) = b.qty then return; end if;
  update public.batches set qty = p_qty where id = b.id;
  insert into public.stock_moves (clinic_id, batch_id, qty, reason, note, created_by)
    values (me.clinic_id, b.id, round(p_qty, 2) - b.qty, 'count', btrim(p_note), me.id);
end $$;

create function public.pay_purchase(p_purchase uuid, p_mode text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.staff := app.start('stock');
begin
  update public.purchases set paid_on = app.today(), mode = p_mode
    where id = p_purchase and clinic_id = me.clinic_id and paid_on is null and void_reason is null;
  if not found then raise exception 'This purchase is already paid.'; end if;
end $$;

-- For a purchase entered by mistake. Not possible once any of it has been sold or used.
create function public.void_purchase(p_purchase uuid, p_reason text) returns void language plpgsql security definer set search_path = '' as $$
declare me public.staff := app.start('cancel');
begin
  if btrim(coalesce(p_reason, '')) = '' then raise exception 'Give a reason.'; end if;
  if exists (select 1 from public.batches where purchase_id = p_purchase and clinic_id = me.clinic_id and qty <> received) then
    raise exception 'Some of this stock has already been sold, used or counted. Correct the batch count instead.';
  end if;
  update public.purchases set void_reason = btrim(p_reason) where id = p_purchase and clinic_id = me.clinic_id and void_reason is null;
  if not found then raise exception 'Purchase not found.'; end if;
  insert into public.stock_moves (clinic_id, batch_id, qty, reason, note, created_by)
    select clinic_id, id, -qty, 'void', btrim(p_reason), me.id from public.batches where purchase_id = p_purchase;
  update public.batches set qty = 0 where purchase_id = p_purchase;
end $$;

-- Reports --------------------------------------------------------------------
-- These run with the caller's own access, so a login without 'money' cannot read expenses through them.

create function public.today_summary() returns jsonb language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'received', (select coalesce(sum(amount), 0) from public.payments where paid_on = app.today()),
    'bills', (select count(*) from public.bills where bill_date = app.today() and cancelled_at is null),
    'due', (select coalesce(sum(due), 0) from public.bills),
    'due_bills', (select count(*) from public.bills where due > 0),
    'alerts', (select coalesce(jsonb_agg(to_jsonb(s) order by s.name), '[]') from public.stock_levels s
      where (s.active and s.qty <= s.low_stock) or s.expired > 0 or s.next_expiry <= app.today() + 60))
$$;

create function public.month_report(p_month date) returns jsonb language plpgsql stable set search_path = '' as $$
declare a date := date_trunc('month', p_month)::date; z date := (date_trunc('month', p_month) + interval '1 month')::date;
begin
  if not app.can('money') then raise exception 'Your login does not allow this.'; end if;
  return jsonb_build_object(
    'received', (select coalesce(jsonb_object_agg(mode, s), '{}') from (select mode, sum(amount) s from public.payments where paid_on >= a and paid_on < z group by mode) t),
    'refunds', (select coalesce(-sum(amount), 0) from public.payments where paid_on >= a and paid_on < z and amount < 0),
    'expenses', (select coalesce(jsonb_object_agg(category, s), '{}') from (select category, sum(amount) s from public.expenses where not removed and spent_on >= a and spent_on < z group by category) t),
    'purchases', (select coalesce(sum(total), 0) from public.purchases where void_reason is null and paid_on >= a and paid_on < z),
    'owed_suppliers', (select coalesce(sum(total), 0) from public.purchases where void_reason is null and paid_on is null),
    'billed', (select coalesce(sum(total), 0) from public.bills where cancelled_at is null and bill_date >= a and bill_date < z),
    'bills', (select count(*) from public.bills where cancelled_at is null and bill_date >= a and bill_date < z),
    'due', (select coalesce(sum(due), 0) from public.bills),
    'top', (select coalesce(jsonb_agg(t), '[]') from (
      select l.name, l.kind, sum(l.qty) qty, sum(l.amount) amount from public.bill_lines l join public.bills b on b.id = l.bill_id
      where b.cancelled_at is null and b.bill_date >= a and b.bill_date < z group by l.name, l.kind order by sum(l.amount) desc, l.name limit 10) t));
end $$;

revoke execute on all functions in schema app from public, anon, authenticated;
grant execute on function app.clinic_id(), app.can(text), app.today() to authenticated;
do $$ declare f text; begin
  foreach f in array array['create_bill(jsonb)','add_payment(uuid,numeric,text,uuid)','cancel_bill(uuid,text,text)','add_stock(jsonb)','use_stock(uuid,numeric,text)',
      'count_stock(uuid,numeric,text)','pay_purchase(uuid,text)','void_purchase(uuid,text)','today_summary()','month_report(date)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $$;
