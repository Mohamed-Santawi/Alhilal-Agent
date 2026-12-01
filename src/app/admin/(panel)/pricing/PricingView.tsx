/* eslint-disable @typescript-eslint/no-explicit-any */
import {
  addCities, addSurcharge, deleteCity, deleteSurcharge, saveCategory, saveRatesTable, toggleSurcharge,
  updateService, updateSettings,
} from "../../actions";
import { ActionForm, SaveButton } from "../../ui";

const n = (v: unknown) => Number(v ?? 0);
const sar = (x: number) => x.toLocaleString("en-US", { maximumFractionDigits: 2 });
const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh" }) : "—");

const ACTION_AR: Record<string, string> = {
  "rate.changed": "تغيير سعر شحن", "rate.disabled": "إيقاف طريقة شحن", "fcl.price_changed": "تغيير سعر حاوية",
  "fcl.price_removed": "حاوية «السعر عند الطلب»", "category.created": "إضافة نوع بضاعة", "category.updated": "تعديل نوع بضاعة",
  "surcharge.created": "إضافة رسوم", "surcharge.enabled": "تشغيل رسوم", "surcharge.disabled": "إيقاف رسوم",
  "surcharge.deleted": "حذف رسوم", "service.updated": "تعديل خدمة", "settings.updated": "تعديل الإعدادات",
  "cities.added": "إضافة مدن رئيسية", "city.deleted": "حذف مدينة",
};

const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-[#D4AF5A] focus:ring-2 focus:ring-[#D4AF5A]/30";

export type PricingData = {
  cats: any[]; rates: any[]; cities: any[]; surcharges: any[]; services: any[];
  settings: any; staff: { id: string; full_name: string }[]; log: any[]; t: string;
};

export default function PricingView({ data }: { data: PricingData }) {
  const { t } = data;
  const cats = { data: data.cats }, surcharges = { data: data.surcharges };
  const services = { data: data.services }, log = { data: data.log };
  const rateOf = (cat: string, mode: string) => data.rates.find((r) => r.category_key === cat && r.mode === mode);
  const minOf = (mode: string, fallback: number) => {
    const r = data.rates.find((x) => x.mode === mode);
    return r ? n(r.min_qty) : fallback;
  };
  const who = (id: string) => data.staff.find((s) => s.id === id)?.full_name ?? id;
  const s = data.settings;

  return (
    <div className="space-y-6">
      {s.prices_are_samples && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          ⚠️ تعرض الحاسبة للعملاء عبارة «الأسعار المعروضة حالياً تجريبية». بعد إدخال أسعارك الحقيقية، ألغِ هذا الخيار من <b>الإعدادات</b> تحت.
        </div>
      )}

      {/* ---------------- Air / LCL — one table ---------------- */}
      <Card title="أسعار الشحن الجوي والبحري الجزئي LCL" hint="الأسعار قبل الضريبة، وشاملة التخليص والتوصيل إلى الباب. الخانة الفارغة تعني أن طريقة الشحن غير متاحة لهذا النوع (مثال: البطاريات بدون سعر جوي). «منتجات خاصة» لا يظهر لها سعر فوري وتصل كطلب تسعير. «حاوية مستقلة فقط» تظهر في الحاويات فقط. التسعيرات المرسلة سابقاً للعملاء لا تتغير.">
        <ActionForm action={saveRatesTable} className="space-y-4">
          <div className="flex flex-wrap items-center gap-6 rounded-xl bg-[#FBF6EA] px-4 py-3">
            <span className="text-sm font-bold text-[#0B1B3A]">الحد الأدنى للشحنة:</span>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm">جوي ✈️
              <input name="min_qty_air" inputMode="decimal" dir="ltr" defaultValue={minOf("air", 20)} className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm outline-none focus:border-[#D4AF5A] focus:ring-2 focus:ring-[#D4AF5A]/30" /> كجم</label>
            <label className="flex items-center gap-2 whitespace-nowrap text-sm">بحري LCL 🚢
              <input name="min_qty_sea" inputMode="decimal" dir="ltr" defaultValue={minOf("sea", 1)} className="w-20 rounded-lg border border-slate-300 bg-white px-2 py-2 text-center text-sm outline-none focus:border-[#D4AF5A] focus:ring-2 focus:ring-[#D4AF5A]/30" /> CBM</label>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="px-3 py-2 text-right font-medium">نوع البضاعة</th>
                  <th className="px-3 py-2 text-right font-medium">الوصف (يظهر للعميل)</th>
                  <th className="w-40 px-3 py-2 text-right font-medium">طريقة التسعير</th>
                  <th className="w-32 px-3 py-2 text-center font-medium">جوي ✈️<br />ريال / كجم</th>
                  <th className="w-32 px-3 py-2 text-center font-medium">بحري LCL 🚢<br />ريال / CBM</th>
                  <th className="w-16 px-3 py-2 text-center font-medium">ظاهر</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cats.data?.map((c) => {
                  const air = rateOf(c.key, "air"), sea = rateOf(c.key, "sea");
                  return (
                    <tr key={c.key} className={c.active ? "" : "bg-slate-50 text-slate-400"}>
                      <td className="px-3 py-2"><input name={`name_${c.key}`} defaultValue={c.name_ar} className={`${input} font-bold`} /></td>
                      <td className="px-3 py-2"><input name={`hint_${c.key}`} defaultValue={c.hint_ar ?? ""} className={input} /></td>
                      <td className="px-3 py-2">
                        <select name={`handling_${c.key}`} defaultValue={c.handling ?? "standard"} className={input}>
                          <option value="standard">سعر فوري</option>
                          <option value="special">منتجات خاصة (طلب تسعير)</option>
                          <option value="fcl_only">حاوية مستقلة فقط</option>
                        </select>
                      </td>
                      <td className="px-3 py-2"><input name={`price_${c.key}_air`} inputMode="decimal" dir="ltr" defaultValue={air ? n(air.unit_price) : ""} placeholder="—" className={`${input} text-center`} /></td>
                      <td className="px-3 py-2"><input name={`price_${c.key}_sea`} inputMode="decimal" dir="ltr" defaultValue={sea ? n(sea.unit_price) : ""} placeholder="—" className={`${input} text-center`} /></td>
                      <td className="px-3 py-2 text-center"><input type="checkbox" name={`active_${c.key}`} defaultChecked={c.active} className="h-4 w-4 accent-[#B8923B]" /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex justify-end"><SaveButton label="حفظ كل التغييرات" /></div>
        </ActionForm>

        <ActionForm action={saveCategory} className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border-2 border-dashed border-[#D4AF5A] p-4">
          <label className="min-w-40 flex-1"><span className="mb-1 block text-xs text-slate-500">نوع بضاعة جديد</span><input name="name_ar" placeholder="مثال: أثاث" className={input} /></label>
          <label className="min-w-48 flex-[2]"><span className="mb-1 block text-xs text-slate-500">وصف قصير</span><input name="hint_ar" placeholder="مثال: كنب، طاولات، كراسي" className={input} /></label>
          <SaveButton label="+ إضافة" />
          <p className="basis-full text-xs text-slate-500">بعد الإضافة سيظهر في الجدول، أدخل أسعاره ثم اضغط «حفظ كل التغييرات».</p>
        </ActionForm>
      </Card>

      {/* ---------------- Cities ---------------- */}
      <Card title="المدن الرئيسية (بدون رسوم توصيل إضافية)"
        hint={`أي مدينة خارج هذه القائمة تُعتبر منطقة نائية، ويُضاف عليها ${s.remote_fee_per_carton ? `${sar(n(s.remote_fee_per_carton))} ريال لكل كرتون` : "رسوم يحددها الفريق (حدد المبلغ من الإعدادات)"}. إذا كانت القائمة فارغة فلا توجد رسوم للمدن، ويكتب العميل مدينته يدوياً.`}>
        <div className="flex flex-wrap gap-2">
          {data.cities.length === 0 && <p className="text-sm text-slate-500">لم تُضف مدن بعد.</p>}
          {data.cities.map((c) => (
            <ActionForm key={c.id} action={deleteCity} confirm={`حذف «${c.name_ar}» من المدن الرئيسية؟`} className="flex items-center gap-1 rounded-full bg-slate-100 py-1 pl-1 pr-3 text-sm">
              <input type="hidden" name="id" value={c.id} />
              <span>{c.name_ar}</span>
              <button type="submit" className="grid h-6 w-6 place-items-center rounded-full text-slate-500 hover:bg-red-100 hover:text-red-600" aria-label="حذف">✕</button>
            </ActionForm>
          ))}
        </div>
        <ActionForm action={addCities} className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border-2 border-dashed border-[#D4AF5A] p-4">
          <label className="min-w-60 flex-1"><span className="mb-1 block text-xs text-slate-500">أضف مدينة أو أكثر (افصل بينها بفاصلة)</span><input name="names" placeholder="الرياض، جدة، الدمام" className={input} /></label>
          <SaveButton label="+ إضافة" />
        </ActionForm>
      </Card>

      {/* ---------------- Surcharges ---------------- */}
      <Card title="رسوم الظروف (حرب، موسم ذروة...)" hint="تُضاف إلى سعر الشحن تلقائياً ما دامت مفعّلة وضمن مدتها.">
        <div className="space-y-2">
          {surcharges.data?.length === 0 && <p className="text-sm text-slate-500">لا توجد رسوم إضافية حالياً.</p>}
          {surcharges.data?.map((x) => {
            const live = x.active && x.starts_at <= t && (!x.ends_at || x.ends_at > t);
            return (
              <div key={x.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2">
                <div>
                  <p className="font-bold">{x.name_ar} <span className="text-sm font-normal text-slate-500">· {x.mode === "air" ? "جوي" : x.mode === "sea" ? "بحري LCL" : "الكل"} · {x.kind === "percent" ? `${n(x.amount)}%` : `${sar(n(x.amount))} ريال`}</span></p>
                  <p className="text-xs text-slate-500">من {day(x.starts_at)} إلى {day(x.ends_at)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-0.5 text-xs ${live ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{live ? "مفعّلة الآن" : x.active ? "خارج مدتها" : "متوقفة"}</span>
                  <ActionForm action={toggleSurcharge}>
                    <input type="hidden" name="id" value={x.id} />
                    <input type="hidden" name="active" value={String(!x.active)} />
                    <SaveButton label={x.active ? "إيقاف" : "تشغيل"} variant="ghost" />
                  </ActionForm>
                  <ActionForm action={deleteSurcharge} confirm={`حذف «${x.name_ar}»؟`}>
                    <input type="hidden" name="id" value={x.id} />
                    <SaveButton label="حذف" variant="danger" />
                  </ActionForm>
                </div>
              </div>
            );
          })}
        </div>
        <ActionForm action={addSurcharge} className="mt-4 flex flex-wrap items-end gap-2 rounded-xl border-2 border-dashed border-[#D4AF5A] p-4">
          <label className="min-w-40 flex-1"><span className="mb-1 block text-xs text-slate-500">اسم الرسوم</span><input name="name_ar" placeholder="رسوم مخاطر حرب" className={input} /></label>
          <label className="w-36"><span className="mb-1 block text-xs text-slate-500">على</span>
            <select name="mode" className={input}><option value="">كل الشحن</option><option value="sea">بحري LCL</option><option value="air">جوي</option></select></label>
          <label className="w-28"><span className="mb-1 block text-xs text-slate-500">النوع</span>
            <select name="kind" className={input}><option value="percent">نسبة %</option><option value="fixed">مبلغ ثابت</option></select></label>
          <label className="w-24"><span className="mb-1 block text-xs text-slate-500">القيمة</span><input name="amount" inputMode="decimal" dir="ltr" className={input} /></label>
          <label className="w-36"><span className="mb-1 block text-xs text-slate-500">من (اختياري)</span><input type="date" name="starts_at" className={input} /></label>
          <label className="w-36"><span className="mb-1 block text-xs text-slate-500">إلى (اختياري)</span><input type="date" name="ends_at" className={input} /></label>
          <SaveButton label="+ إضافة" />
        </ActionForm>
      </Card>

      {/* ---------------- Other services ---------------- */}
      <Card title="أسعار الخدمات الأخرى" hint="الأسعار الثابتة قبل الضريبة. الخدمات «حسب الطلب» يسعّرها الموظف لكل عميل.">
        <div className="grid gap-2 md:grid-cols-2">
          {services.data?.map((sv) => (
            <ActionForm key={sv.key} action={updateService} className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-3">
              <input type="hidden" name="key" value={sv.key} />
              <p className="basis-full font-bold text-[#0B1B3A]">{sv.name_ar}</p>
              {sv.pricing === "fixed" && <label className="w-32"><span className="mb-1 block text-xs text-slate-500">ريال</span><input name="base_price" inputMode="decimal" dir="ltr" defaultValue={n(sv.base_price)} className={input} /></label>}
              {sv.pricing === "percentage" && <label className="w-32"><span className="mb-1 block text-xs text-slate-500">نسبة %</span><input name="percentage" inputMode="decimal" dir="ltr" defaultValue={n(sv.percentage)} className={input} /></label>}
              {sv.pricing === "custom" && <p className="pb-2 text-sm text-slate-500">حسب الطلب</p>}
              <label className="flex items-center gap-2 pb-2 text-sm"><input type="checkbox" name="active" defaultChecked={sv.active} className="h-4 w-4 accent-[#B8923B]" /> ظاهرة</label>
              <SaveButton />
            </ActionForm>
          ))}
        </div>
      </Card>

      {/* ---------------- Settings ---------------- */}
      <Card title="الإعدادات">
        <ActionForm action={updateSettings} className="space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="w-36"><span className="mb-1 block text-xs text-slate-500">ضريبة القيمة المضافة %</span><input name="vat_rate" inputMode="decimal" dir="ltr" defaultValue={n(s.vat_rate)} className={input} /></label>
            <label className="w-36"><span className="mb-1 block text-xs text-slate-500">صلاحية التسعيرة (أيام)</span><input name="quote_validity_days" inputMode="numeric" dir="ltr" defaultValue={n(s.quote_validity_days)} className={input} /></label>
            <label className="w-40"><span className="mb-1 block text-xs text-slate-500">معامل الوزن الحجمي (جوي)</span><input name="air_volumetric_divisor" inputMode="numeric" dir="ltr" defaultValue={n(s.air_volumetric_divisor)} className={input} /></label>
            <label className="w-44"><span className="mb-1 block text-xs text-slate-500">رسوم المناطق النائية (ريال / كرتون)</span><input name="remote_fee_per_carton" inputMode="decimal" dir="ltr" defaultValue={s.remote_fee_per_carton ?? ""} placeholder="يحددها الفريق" className={input} /></label>
            <label className="w-64"><span className="mb-1 block text-xs text-slate-500">الشحنة التي فيها أكثر من نوع بضاعة</span>
              <select name="mixed_pricing" defaultValue={s.mixed_pricing ?? "highest"} className={input}>
                <option value="highest">تُحسب كلها بسعر النوع الأعلى</option>
                <option value="per_item">كل منتج بسعر نوعه</option>
              </select></label>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <label><span className="mb-1 block text-xs text-slate-500">مدة الوصول — جوي (تظهر للعميل)</span><input name="transit_air_ar" defaultValue={s.transit_air_ar ?? ""} className={input} /></label>
            <label><span className="mb-1 block text-xs text-slate-500">مدة الوصول — بحري (تظهر للعميل)</span><input name="transit_sea_ar" defaultValue={s.transit_sea_ar ?? ""} className={input} /></label>
            <label className="md:col-span-2"><span className="mb-1 block text-xs text-slate-500">تنبيه الجمارك (يظهر مع كل تسعيرة)</span><input name="customs_notice_ar" defaultValue={s.customs_notice_ar ?? ""} className={input} /></label>
            <label><span className="mb-1 block text-xs text-slate-500">مدة إعداد تقرير التوريد (تظهر في نموذج التوريد)</span><input name="sourcing_days_ar" defaultValue={s.sourcing_days_ar ?? "من 5 إلى 7 أيام عمل تقريبية"} className={input} /></label>
            <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" name="sourcing_show_factory" defaultChecked={s.sourcing_show_factory !== false} className="h-4 w-4 accent-[#B8923B]" />إظهار أسماء المصانع للعميل في تقرير التوريد قبل الاعتماد</label>
          </div>
          <div className="rounded-xl bg-[#FBF6EA] p-3">
            <p className="mb-2 text-sm font-bold text-[#0B1B3A]">💳 الحساب البنكي (يظهر للعميل مع كل طلب بانتظار الدفع)</p>
            <div className="grid gap-3 md:grid-cols-2">
              <label><span className="mb-1 block text-xs text-slate-500">اسم البنك</span><input name="bank_name" defaultValue={s.bank_name ?? ""} placeholder="مثال: مصرف الراجحي" className={input} /></label>
              <label><span className="mb-1 block text-xs text-slate-500">اسم صاحب الحساب</span><input name="bank_account_name" defaultValue={s.bank_account_name ?? ""} className={input} /></label>
              <label><span className="mb-1 block text-xs text-slate-500">الآيبان</span><input name="bank_iban" defaultValue={s.bank_iban ?? ""} dir="ltr" placeholder="SA0000000000000000000000" className={input} /></label>
              <label><span className="mb-1 block text-xs text-slate-500">ملاحظة (اختياري)</span><input name="bank_note" defaultValue={s.bank_note ?? ""} placeholder="مثال: التحويل خلال 48 ساعة من الطلب" className={input} /></label>
            </div>
            <p className="mt-2 text-xs text-slate-500">إذا تُرك الآيبان فارغاً، تصل للعميل رسالة «سيتواصل معك فريقنا بتفاصيل الدفع».</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="prices_are_samples" defaultChecked={s.prices_are_samples} className="h-4 w-4 accent-[#B8923B]" /> إظهار «أسعار تجريبية» للعملاء</label>
            <SaveButton />
          </div>
        </ActionForm>
      </Card>

      {/* ---------------- Audit ---------------- */}
      <Card title="سجل التغييرات" hint="آخر 25 تعديل على الأسعار">
        {log.data?.length === 0 && <p className="text-sm text-slate-500">لا توجد تعديلات حتى الآن.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {log.data?.map((l) => (
            <li key={l.id} className="flex flex-wrap justify-between gap-2 py-2">
              <span><b>{ACTION_AR[l.action] ?? l.action}</b> <span className="text-slate-500">{summary(l.data)}</span></span>
              <span className="text-xs text-slate-500">{who(l.actor)} · {new Date(l.created_at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", dateStyle: "short", timeStyle: "short" })}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function summary(d: Record<string, unknown> | null): string {
  if (!d) return "";
  const b = d.before as Record<string, unknown> | number | null | undefined;
  const a = d.after as Record<string, unknown> | number | undefined;
  const label = [d.category, d.mode, d.container, d.name_ar].filter(Boolean).join(" · ");
  const fmt = (x: unknown) => (x && typeof x === "object" ? Object.values(x as object).join(" / ") : String(x ?? "—"));
  return `${label}${a !== undefined ? ` — ${fmt(b)} ← ${fmt(a)}` : ""}`;
}

function Card({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-white p-5 shadow-sm">
      <h2 className="text-lg font-extrabold text-[#0B1B3A]">{title}</h2>
      {hint && <p className="mb-4 mt-1 text-sm text-slate-500">{hint}</p>}
      {!hint && <div className="mb-4" />}
      {children}
    </section>
  );
}
