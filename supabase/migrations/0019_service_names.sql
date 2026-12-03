-- 0019: client-approved service names (used in admin, sourcing form/PDF and staff alerts)
update services set name_ar = 'ربط العميل مع مصنع واحد موثوق'              where key = 'factory_1';
update services set name_ar = 'ربط العميل مع 3 مصانع موثوقة'               where key = 'factory_3';
update services set name_ar = 'فحص المصانع والإنتاج داخل مقاطعة غواندونغ' where key = 'inspection_hilal';
notify pgrst, 'reload schema';
