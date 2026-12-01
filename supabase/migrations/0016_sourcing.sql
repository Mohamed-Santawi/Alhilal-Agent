-- =====================================================================
-- 0016: Product sourcing (نموذج دراسة وتوريد المنتج)
--   • The customer fills sections 1, 2 and 3 from a web link → PDF of the request on WhatsApp + pay button
--   • The search fee (service factory_1 = 500 / factory_3 = 1000) is paid by bank transfer like any order
--   • Staff fill sections 4, 5 (suppliers + recommendation) → full 2-page report PDF on WhatsApp
--   • Customer approves (section 6) → can continue with the integrated service (5%), the search fee is deducted
-- =====================================================================

create sequence if not exists sourcing_code_seq;

create table if not exists sourcing_requests (
  id                 uuid primary key default gen_random_uuid(),
  code               text unique not null default ('HA-S-' || lpad(nextval('sourcing_code_seq')::text, 6, '0')),
  customer_id        uuid not null references customers(id),
  service_key        text not null references services(key),     -- factory_1 | factory_3
  order_id           uuid references orders(id),                  -- the search-fee order
  status             text not null default 'submitted'
                     check (status in ('submitted', 'in_progress', 'report_sent', 'approved', 'closed', 'cancelled')),
  -- Section 1 (customer)
  client_name        text,
  client_phone       text,
  client_email       text,
  client_location    text,
  -- Section 2 (customer): [{name, description, photos:[path], quantity, budget}]
  products           jsonb not null default '[]'::jsonb,
  customization      text check (customization in ('yes', 'no')),
  quality            text check (quality in ('low', 'medium', 'high')),
  delivery_time      text,
  notes              text,
  -- Section 3 (customer, additional info)
  samples            boolean,
  samples_count      int,
  other_notes        text,
  -- Section 4 (staff, suppliers): [{factory_name, export_years, supplier_type, years_in_business, unit_price, moq,
  --                      lead_time, shipping_cost, total_cif, payment_terms, port, notes}] × up to 3
  suppliers          jsonb not null default '[]'::jsonb,
  -- Section 5 (staff, recommendation)
  recommended        int check (recommended between 1 and 3),
  recommendation_reason text,
  total_estimated    text,
  recommendation_notes text,
  prepared_by        uuid references staff(id),
  report_sent_at     timestamptz,
  -- Section 6 (customer approval on WhatsApp)
  approved_at        timestamptz,
  approved_name      text,
  next_step          text check (next_step in ('integrated', 'samples')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists sourcing_customer_idx on sourcing_requests(customer_id, created_at desc);
create index if not exists sourcing_status_idx on sourcing_requests(status);
create unique index if not exists sourcing_order_uidx on sourcing_requests(order_id) where order_id is not null;
alter table sourcing_requests enable row level security;
create trigger sourcing_touch before update on sourcing_requests for each row execute function touch_updated_at();

alter table tasks add column if not exists sourcing_id uuid references sourcing_requests(id) on delete set null;

-- Department + routing for the new task types
insert into departments (key, name_ar, sort_order, description_ar) values
 ('sourcing', 'قسم التوريد والبحث عن المصانع', 5,
  'البحث عن المصانع والموردين في الصين، دراسات التوريد ومقارنة العروض، طلبات العينات، والخدمة المتكاملة (التفاوض ومتابعة الإنتاج).')
on conflict (key) do nothing;

insert into task_routing (task_type, department_key) values
 ('sourcing_request', 'sourcing'),
 ('sourcing_followup', 'sourcing')
on conflict (task_type) do nothing;

-- Report settings (editable from the pricing page)
alter table shipping_settings
  add column if not exists sourcing_days_ar      text not null default 'من 5 إلى 7 أيام عمل تقريبية',
  add column if not exists sourcing_show_factory boolean not null default true;

notify pgrst, 'reload schema';
