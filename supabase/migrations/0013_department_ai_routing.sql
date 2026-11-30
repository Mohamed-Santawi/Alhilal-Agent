-- =====================================================================
-- 0013: The AI routes "talk to staff" to the right department by itself
--   Each department gets a short description of what it handles; the AI reads these
--   descriptions to choose the department (the admin edits them, and can add departments).
-- =====================================================================
alter table departments add column if not exists description_ar text;

update departments set description_ar = 'أسعار الشحن، الحاويات، متابعة الشحنات ومواعيد الوصول، المستودع في الصين' where key = 'shipping' and description_ar is null;
update departments set description_ar = 'شهادات سابر، هيئة الغذاء والدواء، التخليص الجمركي، الفحص، التوريد، الخدمات القانونية' where key = 'services' and description_ar is null;
update departments set description_ar = 'الدفع والتحويلات البنكية، الإيصالات، الفواتير، المبالغ المستردة' where key = 'finance' and description_ar is null;
update departments set description_ar = 'الاستفسارات العامة، الشكاوى، الاقتراحات، العلاقات العامة، وأي موضوع لا يخص الأقسام الأخرى' where key = 'support' and description_ar is null;
