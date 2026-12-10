import type { FarmType } from "./db.js";

/** Shared care / resource statuses appended after crop-stage presets. */
const CARE_STATUSES: Array<{ key: string; title: string }> = [
  { key: "water", title: "وضعیت آب و آبیاری" },
  { key: "fertilizer", title: "کود و تغذیه" },
  { key: "pest", title: "آفات و بیماری" },
  { key: "weather", title: "وضعیت آب‌وهوا / سرمازدگی" },
  { key: "labor", title: "نیروی کار و پیمان" },
  { key: "equipment", title: "ماشین‌آلات و تجهیزات" },
];

const CROP_PRESETS: Record<FarmType, Array<{ key: string; title: string }>> = {
  rice: [
    { key: "prep", title: "آماده‌سازی زمین و خزانه" },
    { key: "flood", title: "آب‌اندازی کرت" },
    { key: "transplant", title: "نشاکاری" },
    { key: "tillering", title: "پنجه‌زنی و داشت" },
    { key: "heading", title: "خوشه‌دهی" },
    { key: "harvest", title: "برداشت شالی" },
    { key: "post", title: "خشک‌کردن و انبار" },
  ],
  wheat: [
    { key: "seedbed", title: "آماده‌سازی بستر بذر" },
    { key: "sowing", title: "کاشت گندم" },
    { key: "emergence", title: "سبز شدن و استقرار" },
    { key: "tillering", title: "پنجه‌زنی" },
    { key: "stem", title: "ساقه رفتن و خوشه‌دهی" },
    { key: "grain", title: "پر شدن دانه" },
    { key: "harvest", title: "برداشت گندم" },
  ],
  orchard: [
    { key: "dormant", title: "خواب زمستانه و هرس" },
    { key: "bloom", title: "گل‌دهی" },
    { key: "fruit_set", title: "تشکیل میوه" },
    { key: "growth", title: "رشد میوه و داشت" },
    { key: "harvest", title: "برداشت" },
    { key: "post", title: "پس از برداشت و تغذیه" },
  ],
  vegetable: [
    { key: "prep", title: "آماده‌سازی زمین" },
    { key: "nursery", title: "خزانه / نشاء" },
    { key: "plant", title: "کاشت / انتقال نشاء" },
    { key: "grow", title: "داشت" },
    { key: "harvest", title: "برداشت صیفی" },
    { key: "clear", title: "جمع‌آوری و پاکسازی" },
  ],
  greenhouse: [
    { key: "prep", title: "آماده‌سازی گلخانه" },
    { key: "climate", title: "دما، رطوبت و تهویه" },
    { key: "plant", title: "کاشت / نشاء" },
    { key: "vegetative", title: "رشد رویشی" },
    { key: "flower", title: "گل‌دهی و میوه‌دهی" },
    { key: "harvest", title: "برداشت پیوسته" },
    { key: "turn", title: "تعویض دوره / ضدعفونی" },
  ],
  mixed: [
    { key: "plan", title: "برنامه‌ریزی فصل" },
    { key: "prep", title: "آماده‌سازی زمین" },
    { key: "plant", title: "کاشت" },
    { key: "grow", title: "داشت" },
    { key: "harvest", title: "برداشت" },
    { key: "post", title: "پس از برداشت" },
  ],
};

/** Season / crop stage presets (Persian), by farm type — includes water and care. */
export const STATUS_PRESETS: Record<
  FarmType,
  Array<{ key: string; title: string }>
> = Object.fromEntries(
  (Object.keys(CROP_PRESETS) as FarmType[]).map((type) => [
    type,
    [...CROP_PRESETS[type], ...CARE_STATUSES],
  ]),
) as Record<FarmType, Array<{ key: string; title: string }>>;

export const STATUS_STATES = [
  "not_started",
  "in_progress",
  "done",
  "skipped",
] as const;

export type StatusState = (typeof STATUS_STATES)[number];
