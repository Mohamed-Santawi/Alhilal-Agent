-- =====================================================================
-- 0010: Special goods (client rules, Nov 2026)
--   standard : instant price from the rates table (a missing air price = no air shipping for that type)
--   special  : skincare, creams, shampoo, supplements, food, powders, liquids (SFDA-related)
--              → no instant price; becomes a pricing request, staff contacts the customer (documents needed)
--   fcl_only : flammable goods (e.g. charcoal) → dedicated full container only, priced by the team
-- =====================================================================

alter table shipping_categories
  add column if not exists handling text not null default 'standard'
    check (handling in ('standard', 'special', 'fcl_only'));

insert into shipping_categories (key, name_ar, hint_ar, sort_order, handling) values
 ('batteries', 'بطاريات وأجهزة ببطاريات', 'شحن بحري فقط — غير مسموح بالشحن الجوي', 5, 'standard'),
 ('special',   'منتجات خاصة', 'العناية بالبشرة، الكريمات، الشامبو، المكملات الغذائية، المنتجات الغذائية، البودرة والسوائل', 6, 'special'),
 ('flammable', 'مواد قابلة للاشتعال', 'مثل الفحم — تُشحن في حاوية مستقلة فقط', 7, 'fcl_only')
on conflict (key) do update set handling = excluded.handling, hint_ar = excluded.hint_ar;

-- Batteries: sea price only (starts equal to electrical goods; the admin can change it). No air row = no air.
insert into shipping_rates (category_key, mode, unit_price, min_charge, min_qty, created_by)
select 'batteries', 'sea', unit_price, min_charge, min_qty, 'seed'
from shipping_rates
where category_key = 'electrical' and mode = 'sea' and effective_to is null
  and not exists (select 1 from shipping_rates where category_key = 'batteries')
order by effective_from desc
limit 1;
