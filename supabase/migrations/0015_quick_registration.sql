-- =====================================================================
-- 0015: Quick registration before prices (client request, Nov 2026)
--   Stage 1 (before any price): name + mobile (the WhatsApp number) → saved as a lead
--   Stage 2 (on «إكمال الطلب»): the full registration we already have (address, national address…)
-- =====================================================================
alter table customers
  add column if not exists lead_at              timestamptz,   -- finished the quick registration
  add column if not exists marketing_consent_at timestamptz;   -- agreed to receive offers (PDPL)

-- Customers who already gave their name count as leads
update customers set lead_at = coalesce(lead_at, created_at) where full_name is not null and lead_at is null;
