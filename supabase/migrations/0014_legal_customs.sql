-- 0014: Legal services are customs legal consulting (client wording, Nov 2026)
-- The services themselves stay as they are; only the section definition (shown under its title) and
-- the department description used by the AI mention the customs specialty.
update departments set description_ar = 'شهادات سابر، هيئة الغذاء والدواء، التخليص الجمركي، الفحص، التوريد، والخدمات القانونية (الاستشارات الجمركية في قضايا اللجان الجمركية والاعتراض على مخالفات الغذاء والدواء والاستيراد والتصدير)'
where key = 'services';
