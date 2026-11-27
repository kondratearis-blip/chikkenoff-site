// Точки Chikkenoff: статус «открыто / закрыто» по времени Бишкека и ссылки для заказа.
import { branches, whatsappLink, phoneDigits } from './data.js';

/** Текущее время Бишкека (UTC+6) в часах с дробью, без зависимости от часового пояса устройства */
export function bishkekHours(date = new Date()) {
  const utc = date.getTime() + date.getTimezoneOffset() * 60000;
  const local = new Date(utc + 6 * 3600000);
  return local.getHours() + local.getMinutes() / 60;
}

/** Открыта ли точка сейчас. open: [часОткрытия, часЗакрытия], закрытие после полуночи записано как 24 или 25 */
export function isOpen(branch, hours = bishkekHours()) {
  const [start, end] = branch.open;
  if (end <= 24) return hours >= start && hours < end;
  // Работает после полуночи: 09:00–01:00 → открыто с 9 до 24 и с 0 до 1
  return hours >= start || hours < end - 24;
}

/** Сколько точек открыто сейчас и какая работает дольше всех */
export function openSummary(hours = bishkekHours()) {
  const open = branches.filter((branch) => isOpen(branch, hours));
  const latest = [...branches].sort((a, b) => b.open[1] - a.open[1])[0];
  return { open: open.length, total: branches.length, latest };
}

export function branchLinks(branch, message) {
  return {
    whatsapp: whatsappLink(branch.phone, message),
    tel: `tel:+${phoneDigits(branch.phone)}`,
    gis: branch.gis,
  };
}

/** Красивое название точки с местом: «Бишкек Парк, 2 этаж, фуд-корт» */
export function branchLine(branch) {
  return [branch.place, branch.address].filter(Boolean).join(', ');
}
