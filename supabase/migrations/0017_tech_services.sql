-- 0017: Web development & automation services (new menu section "البرمجة والأتمتة")
--   • Two services, priced per request by the team (custom)
--   • A dedicated department so these requests reach the right people

insert into services (key, name_ar, description_ar, pricing, base_price, percentage, credit_eligible, requires_spec_form, menu_group, sort_order) values
 ('web_dev',    'تصميم وبرمجة المواقع',
  'تصميم وبرمجة مواقع الشركات والمتاجر الإلكترونية ولوحات التحكم والأنظمة الإدارية على الويب، متوافقة مع الجوال ومحركات البحث.',
  'custom', null, null, false, false, 'tech', 1),
 ('automation', 'الأتمتة والبوتات الذكية',
  'بوتات واتساب ومحادثة بالذكاء الاصطناعي لخدمة العملاء والمبيعات، وأتمتة المهام المتكررة وربط الأنظمة (المتجر، الفواتير، CRM، جداول البيانات).',
  'custom', null, null, false, false, 'tech', 2)
on conflict (key) do nothing;

insert into departments (key, name_ar, sort_order, description_ar) values
 ('tech', 'قسم البرمجة والأتمتة', 6,
  'تصميم وبرمجة المواقع والمتاجر الإلكترونية، بوتات واتساب والذكاء الاصطناعي، أتمتة الأعمال وربط الأنظمة.')
on conflict (key) do nothing;

notify pgrst, 'reload schema';
