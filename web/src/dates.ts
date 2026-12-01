import dayjs from "dayjs";
import "dayjs/locale/fa";
import jalaliday from "jalaliday";

dayjs.extend(jalaliday);

export function formatJalali(iso: string | null | undefined) {
  if (!iso) return "—";
  return (dayjs(iso) as dayjs.Dayjs & { calendar: (c: string) => dayjs.Dayjs })
    .calendar("jalali")
    .locale("fa")
    .format("D MMMM YYYY، HH:mm");
}

export function formatJalaliDay(iso: string | null | undefined) {
  if (!iso) return "—";
  return (dayjs(iso) as dayjs.Dayjs & { calendar: (c: string) => dayjs.Dayjs })
    .calendar("jalali")
    .locale("fa")
    .format("dddd D MMMM");
}

export function toPersianDigits(value: string | number) {
  return String(value).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]);
}
