-- =====================================================================
-- 0012: Departments — route every request to the right team
--   • Each staff member belongs to one or more departments
--   • Each task type goes to a department (editable by the admin)
--   • A new task is auto-assigned to the department member with the fewest open tasks,
--     and only that department is alerted on WhatsApp
--   • "Talk to staff": the customer picks the department
-- =====================================================================

create table if not exists departments (
  key               text primary key,
  name_ar           text not null,
  sort_order        int not null default 0,
  active            boolean not null default true,
  show_to_customer  boolean not null default true   -- appears in the customer's "talk to staff" list
);
alter table departments enable row level security;

insert into departments (key, name_ar, sort_order) values
 ('shipping', 'قسم الشحن', 1),
 ('services', 'الخدمات والتخليص الجمركي', 2),
 ('finance',  'المالية والمدفوعات', 3),
 ('support',  'خدمة العملاء والعلاقات العامة', 4)
on conflict (key) do nothing;

create table if not exists staff_departments (
  staff_id        uuid not null references staff(id) on delete cascade,
  department_key  text not null references departments(key) on delete cascade,
  primary key (staff_id, department_key)
);
alter table staff_departments enable row level security;

create table if not exists task_routing (
  task_type       text primary key,
  department_key  text references departments(key) on delete set null
);
alter table task_routing enable row level security;

insert into task_routing (task_type, department_key) values
 ('handoff', 'support'),
 ('shipping_quote', 'shipping'),
 ('fcl_request', 'shipping'),
 ('special_request', 'shipping'),
 ('service_request', 'services'),
 ('payment_review', 'finance')
on conflict (task_type) do nothing;

alter table tasks add column if not exists department_key text references departments(key) on delete set null;
create index if not exists tasks_department_idx on tasks(department_key, status);
