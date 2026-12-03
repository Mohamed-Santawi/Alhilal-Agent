"use client";
import { useState } from "react";

type Svc = { key: string; icon: string; name: string; hint: string };

export default function TechForm({ token, phone, initialName, initialService, services }: {
  token: string; phone: string; initialName: string; initialService: string; services: Svc[];
}) {
  const [service, setService] = useState(initialService);
  const [name, setName] = useState(initialName);
  const [details, setDetails] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const current = services.find((s) => s.key === service) ?? services[0];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (name.trim().length < 3) return setError("يرجى كتابة اسمك");
    if (details.trim().length < 10) return setError("اكتب المطلوب بشكل أوضح (10 أحرف على الأقل)");
    setBusy(true);
    try {
      const r = await fetch("/api/tech", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, service_key: service, name, details }),
      });
      const j = await r.json().catch(() => ({}));
      if (r.status === 410) return setError("انتهت صلاحية الرابط أو تم استخدامه. اطلب رابطاً جديداً من الواتساب.");
      if (!r.ok) return setError(j.error ?? "حدث خطأ، حاول مرة أخرى");
      setDone(true);
    } catch {
      setError("تعذّر الاتصال، تحقق من الإنترنت وحاول مرة أخرى");
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <div className="py-6 text-center">
        <div className="mb-4 text-5xl">✅</div>
        <h2 className="mb-2 text-xl font-bold text-[#0B1B3A]">تم استلام طلبك</h2>
        <p className="leading-7 text-slate-600">وصلتك رسالة تأكيد على الواتساب، وسيتواصل معك فريقنا خلال 24 ساعة. يمكنك إغلاق هذه الصفحة والعودة للمحادثة.</p>
      </div>
    );
  }

  const input = "w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-[15px] outline-none transition focus:border-[#D4AF5A] focus:ring-2 focus:ring-[#D4AF5A]/30";
  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-[#0B1B3A]">💻 طلب خدمة برمجة / أتمتة</h2>
        <p className="mt-1 text-sm leading-6 text-slate-500">نموذج قصير — اسمك والمطلوب فقط، وسيتواصل معك فريقنا لعرض السعر.</p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-bold text-[#0B1B3A]">الخدمة</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {services.map((s) => (
            <label key={s.key} className={`flex cursor-pointer items-center gap-3 rounded-2xl border-2 p-3 transition ${
              service === s.key ? "border-[#D4AF5A] bg-[#FBF6E9]" : "border-slate-200 hover:border-[#E9C77B]"}`}>
              <input type="radio" name="service" value={s.key} checked={service === s.key} onChange={() => setService(s.key)} className="sr-only" />
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#0B1B3A] text-xl">{s.icon}</span>
              <span className="text-sm font-bold text-[#0B1B3A]">{s.name}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="block">
        <span className="mb-1 block text-sm font-bold text-[#0B1B3A]">الاسم <span className="text-red-500">*</span></span>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" className={input} placeholder="اسمك أو اسم الشركة" />
      </label>

      {phone && (
        <div>
          <span className="mb-1 block text-sm font-bold text-[#0B1B3A]">رقم الجوال</span>
          <p className="rounded-xl bg-slate-100 px-3 py-2.5 text-[15px] text-slate-600" dir="ltr" style={{ textAlign: "right" }}>{phone}</p>
          <p className="mt-1 text-xs text-slate-400">رقم الواتساب الذي تراسلنا منه — سنتواصل معك عليه.</p>
        </div>
      )}

      <label className="block">
        <span className="mb-1 block text-sm font-bold text-[#0B1B3A]">المطلوب <span className="text-red-500">*</span></span>
        <textarea value={details} onChange={(e) => setDetails(e.target.value)} rows={6} maxLength={3000}
          className={`${input} resize-y leading-7`} placeholder={current.hint} />
        <span className="mt-1 block text-left text-xs text-slate-400">{details.length} / 3000</span>
      </label>

      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      <button type="submit" disabled={busy}
        className="w-full rounded-xl bg-gradient-to-l from-[#B8923B] to-[#E0BE6E] py-3 text-base font-extrabold text-[#0B1B3A] shadow-lg transition hover:brightness-105 disabled:opacity-60">
        {busy ? "جارٍ الإرسال…" : "إرسال الطلب ✨"}
      </button>
    </form>
  );
}
