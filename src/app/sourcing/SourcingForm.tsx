"use client";

import { useState } from "react";

type Service = { key: string; name_ar: string; fee: number };
type Photo = { id: string; preview: string; path?: string; error?: string };
type Product = { id: string; name: string; description: string; quantity: string; budget: string; photos: Photo[] };
export type Initial = {
  id: string | null; code: string | null; service_key: string; locked_service: boolean;
  client_name: string; client_email: string; client_location: string;
  products: { name: string; description: string; photos: string[]; quantity: string; budget: string }[];
  customization: string; quality: string; delivery_time: string; notes: string;
  samples: "" | "yes" | "no"; samples_count: string; other_notes: string;
};

const MAX_PRODUCTS = 5, MAX_PHOTOS = 2;
const uid = () => Math.random().toString(36).slice(2, 10);
const newProduct = (): Product => ({ id: uid(), name: "", description: "", quantity: "", budget: "", photos: [] });
const sar = (x: number) => x.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

async function resizeImage(file: File, max = 1400): Promise<Blob> {
  const img = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(img.width, img.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.width * scale);
  canvas.height = Math.round(img.height * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return new Promise((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", 0.8));
}

export default function SourcingForm(props: {
  token: string; phone: string; services: Service[]; vat: number; days: string; commission: number; initial: Initial;
}) {
  const { token, phone, services, vat, days, commission, initial } = props;
  const [service, setService] = useState(initial.service_key);
  const [name, setName] = useState(initial.client_name);
  const [email, setEmail] = useState(initial.client_email);
  const [location, setLocation] = useState(initial.client_location);
  const [products, setProducts] = useState<Product[]>(
    initial.products.length
      ? initial.products.map((p) => ({ id: uid(), name: p.name, description: p.description, quantity: p.quantity, budget: p.budget,
          photos: p.photos.map((path) => ({ id: uid(), preview: "", path })) }))
      : [newProduct()],
  );
  const [customization, setCustomization] = useState(initial.customization);
  const [quality, setQuality] = useState(initial.quality);
  const [delivery, setDelivery] = useState(initial.delivery_time);
  const [notes, setNotes] = useState(initial.notes);
  const [samples, setSamples] = useState<"" | "yes" | "no">(initial.samples);
  const [samplesCount, setSamplesCount] = useState(initial.samples_count);
  const [otherNotes, setOtherNotes] = useState(initial.other_notes);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState<{ code: string } | null>(null);

  const svc = services.find((s) => s.key === service);
  const total = svc ? svc.fee * (1 + vat / 100) : 0;
  const editing = !!initial.id;

  const upd = (id: string, patch: Partial<Product>) => setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  async function addPhotos(id: string, files: FileList | null) {
    if (!files) return;
    const p = products.find((x) => x.id === id)!;
    const room = MAX_PHOTOS - p.photos.length;
    for (const file of Array.from(files).slice(0, room)) {
      const ph: Photo = { id: uid(), preview: URL.createObjectURL(file) };
      setProducts((ps) => ps.map((x) => (x.id === id ? { ...x, photos: [...x.photos, ph] } : x)));
      try {
        const fd = new FormData();
        fd.set("token", token);
        fd.set("purpose", "sourcing");
        fd.set("photo", await resizeImage(file), "photo.jpg");
        const res = await fetch("/api/quote/photo", { method: "POST", body: fd });
        const json = await res.json().catch(() => ({}));
        const patch = res.ok ? { path: json.path as string } : { error: json.error ?? "تعذّر رفع الصورة" };
        setProducts((ps) => ps.map((x) => (x.id === id ? { ...x, photos: x.photos.map((q) => (q.id === ph.id ? { ...q, ...patch } : q)) } : x)));
      } catch {
        setProducts((ps) => ps.map((x) => (x.id === id ? { ...x, photos: x.photos.map((q) => (q.id === ph.id ? { ...q, error: "تعذّر رفع الصورة" } : q)) } : x)));
      }
    }
  }

  function check(): string {
    if (!svc) return "يرجى اختيار نوع الخدمة";
    if (name.trim().length < 3) return "يرجى كتابة اسم العميل";
    if (email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return "البريد الإلكتروني غير صحيح";
    for (const [i, p] of products.entries()) {
      const l = products.length > 1 ? ` (المنتج ${i + 1})` : "";
      if (p.name.trim().length < 2) return `يرجى كتابة اسم المنتج${l}`;
      if (p.description.trim().length < 5) return `يرجى كتابة وصف مختصر للمنتج${l}`;
      if (!p.quantity.trim()) return `يرجى كتابة الكمية التقريبية${l}`;
      if (p.photos.some((ph) => !ph.path && !ph.error)) return "يرجى الانتظار حتى يكتمل رفع الصور";
    }
    return "";
  }

  async function submit() {
    const msg = check();
    if (msg) { setError(msg); return; }
    setBusy(true); setError("");
    try {
      const res = await fetch("/api/sourcing", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          token, edit_id: initial.id,
          service_key: service, client_name: name, client_email: email, client_location: location,
          products: products.map((p) => ({ name: p.name, description: p.description, quantity: p.quantity, budget: p.budget,
            photos: p.photos.filter((ph) => ph.path).map((ph) => ph.path) })),
          customization, quality, delivery_time: delivery, notes,
          samples: samples === "" ? null : samples === "yes", samples_count: samplesCount, other_notes: otherNotes,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok) setDone({ code: json.code });
      else setError(res.status === 410 ? "انتهت صلاحية الرابط. يرجى العودة إلى الواتساب وطلب رابط جديد." : json.error ?? "حدثت مشكلة، يرجى المحاولة مرة أخرى.");
    } catch { setError("حدثت مشكلة في الاتصال، يرجى المحاولة مرة أخرى."); }
    finally { setBusy(false); }
  }

  if (done) {
    return (
      <div className="space-y-4 text-center py-4">
        <div className="text-5xl">✅</div>
        <h2 className="text-xl font-bold text-[#0B1B3A]">{editing ? "تم تحديث طلبك" : "تم استلام طلبك"}</h2>
        <p className="text-slate-600">رقم الطلب: <b dir="ltr" className="text-[#8A6A22]">{done.code}</b></p>
        <p className="rounded-xl bg-[#FBF6EA] px-4 py-3 leading-7 text-slate-700">
          أرسلنا لك ملف الطلب PDF على الواتساب{editing ? "" : "، ومعه زر «دفع رسوم الخدمة»"}.<br />يبدأ فريقنا البحث فور تأكيد التحويل.
        </p>
        <p className="text-sm text-slate-500">يمكنك إغلاق هذه الصفحة والعودة إلى الواتساب.</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="text-center">
        <h2 className="text-xl font-bold text-[#0B1B3A]">🔎 طلب دراسة وتوريد منتج</h2>
        <p className="mt-1 text-sm text-slate-500">نبحث لك عن أفضل المصانع الموثوقة في الصين ونقارن بينها</p>
        {editing && <p className="mt-2 inline-block rounded-full bg-amber-50 px-3 py-1 text-sm text-amber-800">تعديل الطلب {initial.code}</p>}
      </div>

      {/* Service */}
      <Section n={0} title="نوع الخدمة">
        <div className="grid gap-3">
          {services.map((s) => (
            <button key={s.key} type="button" disabled={initial.locked_service && s.key !== service}
              onClick={() => setService(s.key)} className={`${card(service === s.key)} text-right disabled:opacity-40`}>
              <span className="block font-bold text-[#0B1B3A]">{s.name_ar}</span>
              <span className="text-sm text-[#8A6A22]">{s.fee.toLocaleString("en-US")} ريال + الضريبة</span>
            </button>
          ))}
        </div>
        <p className="mt-3 rounded-xl bg-[#FBF6EA] px-4 py-3 text-sm leading-6 text-slate-700">
          ⏱️ مدة إعداد التقرير: {days}.<br />
          💡 إذا قررت إكمال الطلب معنا (الخدمة المتكاملة {commission}%) تُخصم رسوم البحث بالكامل.
        </p>
      </Section>

      {/* 1. Client */}
      <Section n={1} title="بيانات العميل">
        <Field label="اسم العميل *"><input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={input} /></Field>
        <Field label="رقم الجوال"><input value={phone} readOnly dir="ltr" className={`${input} bg-slate-50 text-slate-500`} /></Field>
        <Field label="البريد الإلكتروني (اختياري)"><input value={email} onChange={(e) => setEmail(e.target.value)} type="email" dir="ltr" maxLength={120} autoComplete="email" className={input} /></Field>
        <Field label="الدولة / المدينة"><input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={80} placeholder="مثال: السعودية / الرياض" className={input} /></Field>
      </Section>

      {/* 2. Products */}
      <Section n={2} title="تفاصيل المنتج المطلوب">
        {products.map((p, i) => (
          <div key={p.id} className="space-y-3 rounded-xl border-2 border-slate-100 p-4">
            {products.length > 1 && (
              <div className="flex items-center justify-between">
                <b className="text-[#0B1B3A]">المنتج {i + 1}</b>
                <button type="button" onClick={() => setProducts((ps) => ps.filter((x) => x.id !== p.id))} className="text-sm text-red-600">حذف</button>
              </div>
            )}
            <Field label="اسم المنتج *"><input value={p.name} onChange={(e) => upd(p.id, { name: e.target.value })} maxLength={120} className={input} /></Field>
            <Field label="وصف مختصر للمنتج *"><textarea value={p.description} onChange={(e) => upd(p.id, { description: e.target.value })} maxLength={1000} rows={3} placeholder="المواصفات، المقاسات، الخامة، اللون…" className={input} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الكمية التقريبية *"><input value={p.quantity} onChange={(e) => upd(p.id, { quantity: e.target.value })} maxLength={60} placeholder="مثال: 1000 قطعة" className={input} /></Field>
              <Field label="الميزانية التقريبية"><input value={p.budget} onChange={(e) => upd(p.id, { budget: e.target.value })} maxLength={60} placeholder="اختياري" className={input} /></Field>
            </div>
            <div>
              <span className="mb-1 block text-sm text-slate-600">صورة مرجعية للمنتج (اختياري، حتى {MAX_PHOTOS})</span>
              <div className="flex flex-wrap gap-2">
                {p.photos.map((ph) => (
                  <div key={ph.id} className="relative h-20 w-20 overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {ph.preview ? <img src={ph.preview} alt="" className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center text-2xl">🖼️</span>}
                    {!ph.path && !ph.error && <span className="absolute inset-0 grid place-items-center bg-white/70 text-xs">جارٍ الرفع…</span>}
                    {ph.error && <span className="absolute inset-0 grid place-items-center bg-red-50/90 p-1 text-center text-[10px] text-red-700">{ph.error}</span>}
                    <button type="button" onClick={() => upd(p.id, { photos: p.photos.filter((x) => x.id !== ph.id) })}
                      className="absolute left-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-black/60 text-xs text-white">×</button>
                  </div>
                ))}
                {p.photos.length < MAX_PHOTOS && (
                  <label className="grid h-20 w-20 cursor-pointer place-items-center rounded-lg border-2 border-dashed border-[#D4AF5A] text-center text-xs text-[#8A6A22]">
                    <span>📷<br />أرفق صورة</span>
                    <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { addPhotos(p.id, e.target.files); e.target.value = ""; }} />
                  </label>
                )}
              </div>
            </div>
          </div>
        ))}
        {products.length < MAX_PRODUCTS && (
          <button type="button" onClick={() => setProducts((ps) => [...ps, newProduct()])} className={btnGhost}>+ إضافة منتج آخر</button>
        )}

        <Choice label="هل يوجد شعار أو تخصيص؟" value={customization} onChange={setCustomization} options={[["yes", "نعم"], ["no", "لا"]]} />
        <Choice label="المستوى المطلوب للجودة" value={quality} onChange={setQuality} options={[["low", "منخفضة"], ["medium", "متوسطة"], ["high", "مرتفعة"]]} />
        <Field label="موعد الاستلام المطلوب"><input value={delivery} onChange={(e) => setDelivery(e.target.value)} maxLength={80} placeholder="مثال: خلال 3 أشهر" className={input} /></Field>
        <Field label="ملاحظات إضافية"><textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={2} className={input} /></Field>
      </Section>

      {/* 6. Additional */}
      <Section n={3} title="معلومات إضافية (اختياري)">
        <Choice label="هل تحتاج عينات؟" value={samples} onChange={(v) => setSamples(v as "" | "yes" | "no")} options={[["yes", "نعم"], ["no", "لا"]]} />
        {samples === "yes" && (
          <Field label="عدد العينات المطلوبة"><input value={samplesCount} onChange={(e) => setSamplesCount(e.target.value.replace(/[^\d٠-٩]/g, ""))} inputMode="numeric" maxLength={3} className={input} /></Field>
        )}
        <Field label="ملاحظات أخرى"><textarea value={otherNotes} onChange={(e) => setOtherNotes(e.target.value)} maxLength={1000} rows={2} className={input} /></Field>
      </Section>

      {svc && !editing && (
        <div className="rounded-xl bg-[#0B1B3A] px-4 py-3 text-white">
          <div className="flex justify-between"><span>رسوم الخدمة</span><b className="text-[#E9C77B]">{sar(total)} ريال</b></div>
          <p className="mt-1 text-xs text-white/70">شامل ضريبة القيمة المضافة {vat}% · الدفع بالتحويل البنكي بعد إرسال الطلب</p>
        </div>
      )}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-red-700">{error}</p>}
      <button type="button" onClick={submit} disabled={busy} className={btnGold}>
        {busy ? "يرجى الانتظار..." : editing ? "حفظ التعديلات" : "إرسال الطلب"}
      </button>
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-2 border-r-4 border-[#D4AF5A] pr-2 font-bold text-[#0B1B3A]">
        {n > 0 && <span className="rounded-md bg-[#0B1B3A] px-2 text-sm text-[#E9C77B]">{n}</span>}{title}
      </h3>
      {children}
    </section>
  );
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm text-slate-600">{label}</span>{children}</label>;
}
function Choice({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][] }) {
  return (
    <div>
      <span className="mb-1 block text-sm text-slate-600">{label}</span>
      <div className="flex flex-wrap gap-2">
        {options.map(([v, t]) => (
          <button key={v} type="button" onClick={() => onChange(value === v ? "" : v)} className={`${card(value === v)} py-2`}>{t}</button>
        ))}
      </div>
    </div>
  );
}

const btnGold = "w-full rounded-xl bg-gradient-to-l from-[#B8923B] to-[#E0BE6E] py-4 text-lg font-bold text-[#0B1B3A] shadow-lg transition active:scale-[0.99] disabled:opacity-60";
const btnGhost = "w-full rounded-xl border-2 border-dashed border-[#D4AF5A] py-3 font-bold text-[#8A6A22]";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-base outline-none focus:border-[#D4AF5A] focus:ring-2 focus:ring-[#D4AF5A]/30";
const card = (on: boolean) => `rounded-xl border-2 px-4 py-3 transition ${on ? "border-[#D4AF5A] bg-[#FBF6EA]" : "border-slate-200"}`;
