-- =====================================================================
-- 0011: Bank transfer payments
--   customer sends the transfer receipt on WhatsApp → payment "pending_review" + staff alert
--   staff confirms → order moves to the next stage (customer notified) | rejects → customer asked to resend
-- =====================================================================

alter type payment_status add value if not exists 'pending_review';
alter type payment_status add value if not exists 'rejected';

alter table payments
  add column if not exists receipt_path  text,
  add column if not exists receipt_mime  text,
  add column if not exists source        text,            -- whatsapp | staff
  add column if not exists reviewed_by   uuid references staff(id),
  add column if not exists reviewed_at   timestamptz,
  add column if not exists reject_reason text,
  add column if not exists note          text;
create index if not exists payments_status_idx on payments(status);

alter table orders add column if not exists paid_at timestamptz;

-- Bank account shown to customers (the admin fills it in the panel)
alter table shipping_settings
  add column if not exists bank_name         text,
  add column if not exists bank_account_name text,
  add column if not exists bank_iban         text,
  add column if not exists bank_note         text;

-- Private bucket for receipts
insert into storage.buckets (id, name, public) values ('payment-receipts', 'payment-receipts', false)
on conflict (id) do nothing;

-- The "awaiting payment" message now comes with the bank details automatically
update order_stages set message_ar = 'تم تأكيد طلبك، وهو الآن بانتظار الدفع.'
where key in ('awaiting_payment', 'svc_awaiting_payment') and message_ar like '%سيتواصل معك فريقنا بتفاصيل الدفع%';
