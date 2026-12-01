/** Product sourcing request (نموذج دراسة وتوريد المنتج). Shared by the web form, the PDF and the admin panel. */

export type SourcingProduct = { name: string; description: string; photos: string[]; quantity: string; budget: string };

export const SUPPLIER_FIELDS = [
  { key: "factory_name", ar: "اسم المصنع", en: "Factory Name" },
  { key: "export_years", ar: "عدد سنوات خبرة المصنع في التصدير", en: "Export Experience (Years)" },
  { key: "supplier_type", ar: "نوع المورد", en: "Supplier Type" },
  { key: "years_in_business", ar: "سنوات الخبرة في المجال", en: "Years in Business" },
  { key: "unit_price", ar: "سعر الوحدة (FOB)", en: "Unit Price (FOB) USD" },
  { key: "moq", ar: "الحد الأدنى للطلب (MOQ)", en: "Minimum Order Quantity (MOQ)" },
  { key: "lead_time", ar: "وقت الإنتاج (يوم)", en: "Production Lead Time (Days)" },
  { key: "shipping_cost", ar: "تكلفة الشحن التقديرية", en: "Estimated Shipping Cost USD" },
  { key: "total_cif", ar: "إجمالي التكلفة التقديرية (CIF)", en: "Total Estimated Cost (CIF) USD" },
  { key: "payment_terms", ar: "شروط الدفع", en: "Payment Terms" },
  { key: "port", ar: "ميناء الشحن المقترح", en: "Proposed Port of Shipment" },
  { key: "notes", ar: "ملاحظات", en: "Notes" },
] as const;
export type SupplierKey = (typeof SUPPLIER_FIELDS)[number]["key"];
export type Supplier = Partial<Record<SupplierKey, string>>;

export type SourcingStatus = "submitted" | "in_progress" | "report_sent" | "approved" | "closed" | "cancelled";
export const SOURCING_STATUS_AR: Record<SourcingStatus, string> = {
  submitted: "بانتظار دفع رسوم البحث",
  in_progress: "جارٍ البحث عن المصانع",
  report_sent: "تم إرسال التقرير",
  approved: "اعتمده العميل",
  closed: "مغلق",
  cancelled: "ملغي",
};

export const SOURCING_TONE: Record<SourcingStatus, "gray" | "gold" | "green" | "red" | "blue" | "amber"> = {
  submitted: "amber", in_progress: "blue", report_sent: "gold", approved: "green", closed: "gray", cancelled: "red",
};

export type SourcingRequest = {
  id: string; code: string; customer_id: string; service_key: string; order_id: string | null; status: SourcingStatus;
  client_name: string | null; client_phone: string | null; client_email: string | null; client_location: string | null;
  products: SourcingProduct[];
  customization: "yes" | "no" | null; quality: "low" | "medium" | "high" | null; delivery_time: string | null; notes: string | null;
  samples: boolean | null; samples_count: number | null; other_notes: string | null;
  suppliers: Supplier[];
  recommended: number | null; recommendation_reason: string | null; total_estimated: string | null; recommendation_notes: string | null;
  prepared_by: string | null; report_sent_at: string | null;
  approved_at: string | null; approved_name: string | null; next_step: "integrated" | "samples" | null;
  created_at: string; updated_at: string;
};

export const SOURCING_SERVICES = ["factory_1", "factory_3"] as const;
export const isSourcingService = (k: string) => (SOURCING_SERVICES as readonly string[]).includes(k);
export const MAX_PRODUCTS = 5;
export const MAX_SOURCING_PHOTOS = 2;
