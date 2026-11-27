// Данные сайта Chikkenoff: комбо, меню, точки, тексты. Один источник для всех секций.
// Сверено: меню и цены по карточкам меню от владельца (получены 22.10.2026), точки по подписям постов Instagram 14.10.2026 и taplink.cc/chikke.

export const verifiedAt = '2026-10-22';

export const brand = {
  name: 'Chikkenoff',
  nameRu: 'Чиккенофф',
  slogan: 'Очченнь вкусно!',
  instagram: 'https://www.instagram.com/chikkenoff/',
  taplink: 'https://taplink.cc/chikke',
  yandexEats: 'https://eda.yandex.kg/',
  city: 'Бишкек',
  creator: { handle: '@aarisswoll', url: 'https://www.instagram.com/aarisswoll/' },
};

/** Точки: телефон в формате для tel: и wa.me (код Кыргызстана +996) */
export const branches = [
  { id: 'orto-sai', name: 'Орто-Сай', place: 'рынок Орто-Сай', address: '8 мкр, 8/2', hours: '09:00–01:00', open: [9, 25], phone: '0504 33 88 33', gis: 'https://2gis.kg/bishkek/firm/70000001099664438' },
  { id: 'bishkek-park', name: 'Бишкек Парк', place: 'ТЦ Бишкек Парк, 2 этаж, фуд-корт', address: 'Киевская, 148', hours: '10:00–22:00', open: [10, 22], phone: '0704 33 88 33', gis: 'https://2gis.kg/bishkek/firm/70000001110669435', note: 'Здесь пробуют Чикен ролл' },
  { id: 'tsum', name: 'ЦУМ', place: 'ТЦ ЦУМ-2, 5 этаж, фуд-корт', address: 'Шопокова, 91', hours: '10:00–22:00', open: [10, 22], phone: '0709 33 88 33', gis: 'https://2gis.kg/bishkek/firm/70000001080874103' },
  { id: 'asia-mall', name: 'Азия Молл', place: 'ТЦ Азия Молл, 3 этаж, фуд-корт', address: 'пр. Чынгыза Айтматова, 3', hours: '10:00–22:00', open: [10, 22], phone: '0702 33 88 33', gis: 'https://2gis.kg/bishkek/firm/70000001092720871' },
  { id: 'vefa', name: 'Вефа', place: 'ТЦ Вефа Центр, 3 этаж, фуд-корт', address: '', hours: '10:00–22:00', open: [10, 22], phone: '0700 33 88 38', gis: 'https://2gis.kg/bishkek/firm/70000001117679343' },
  { id: 'ak-ordo', name: 'Ак-Ордо', place: '', address: 'ул. Кызыл-Суу, 14', hours: '09:00–00:00', open: [9, 24], phone: '0509 33 88 33', gis: 'https://2gis.kg/bishkek/firm/70000001113628849' },
  { id: 'kok-jar', name: 'Көк-Жар', place: 'мкр. Көк-Жар', address: 'ул. Көк-Жаңгак, 47а/1', hours: '09:00–00:00', open: [9, 24], phone: '0507 33 88 33', gis: 'https://2gis.kg/bishkek/firm/70000001097226361' },
  { id: 'tunguch', name: 'Тунгуч', place: 'мкр. Тунгуч', address: '27а', hours: '09:00–23:00', open: [9, 23], phone: '0506 33 88 33', gis: '' },
];

/** Комбо по карточке меню. group: «combo» (бургерные) и «super» (супер комбо). tile: плитка в видео-сетке 5×2 (0..9) */
export const combos = [
  { id: 'burger-1', group: 'combo', name: 'Бургер комбо 1', price: 299, items: ['бургер', 'кола 0,3 л'], tile: 0 },
  { id: 'burger-2', group: 'combo', name: 'Бургер комбо 2', price: 379, items: ['бургер', 'порция фри', 'кола 0,3 л'], tile: 1 },
  { id: 'burger-3', group: 'combo', name: 'Бургер комбо 3', price: 777, items: ['2 бургера', 'порция фри', '5 крылышек', '2 колы 0,3 л'], tile: 4 },
  { id: 'solo', group: 'super', name: 'Комбо для одного', price: 399, items: ['5 крылышек', 'порция фри', 'кетчуп', 'кола 0,2 л'], tile: 3 },
  { id: 'combo-2', group: 'super', name: 'Комбо 2', price: 1012, items: ['15 крылышек', '6 ножек', 'фирменный компот', 'порция фри', 'чесночный соус и кетчуп'], tile: 9 },
  { id: 'combo-4', group: 'super', name: 'Комбо 4', price: 380, items: ['чизбургер', '3 крылышка', 'кола 0,4 л'], tile: 2 },
  { id: 'combo-5', group: 'super', name: 'Комбо 5', price: 1135, items: ['27 крылышек', '1,5 л на выбор: кола, фанта, спрайт', 'порция фри', 'чесночный соус и кетчуп'], tile: 5 },
  { id: 'combo-7', group: 'super', name: 'Комбо 7', price: 1200, items: ['30 крылышек', 'кола 1 л', 'порция фри', 'чесночный и сырный соус'], tile: 7 },
  { id: 'super', group: 'super', name: 'Супер комбо', price: 1160, items: ['30 крылышек', '2 порции фри', 'фирменный компот', 'чесночный соус и кетчуп'], tile: 6 },
];

/** Остальные карточки ленты (не комбо) */
export const extraCards = [
  { id: 'roll', name: 'Чикен ролл', price: null, badge: 'Новинка', tile: 8 },
];

/** Меню с ценами (сом). variants: [размер, цена]; у позиций без размера один вариант с пустым размером */
export const menu = [
  { id: 'chicken', title: 'Чикен', photo: 'assets/media/wings-doodle.webp', items: [
    { name: 'Чикен', variants: [['900 г', 450], ['450 г', 230]] },
    { name: 'Крылышки', variants: [['30 шт', 999], ['25 шт', 885], ['20 шт', 748], ['10 шт', 440], ['5 шт', 218]] },
    { name: 'Ножки', variants: [['9 шт', 759], ['6 шт', 568], ['3 шт', 342], ['1 шт', 113]] },
    { name: 'Стрипсы', variants: [['9 шт', 432], ['6 шт', 303], ['3 шт', 203]] },
    { name: 'Наггетсы + фри + кетчуп', variants: [['', 365]] },
  ] },
  { id: 'burgers', title: 'Бургеры', photo: 'assets/media/burger-doodle.webp', items: [
    { name: 'Бургер', variants: [['', 249]] },
    { name: 'Чизбургер', variants: [['', 249]] },
    { name: 'Двойной бургер', variants: [['', 299]] },
    { name: 'Двойной чизбургер', variants: [['', 299]] },
    { name: 'Мини бургер', variants: [['', 159]] },
    { name: 'Мини чизбургер', variants: [['', 169]] },
    { name: 'Лонгер', variants: [['', 125]] },
  ] },
  { id: 'drinks', title: 'Холодные напитки', items: [
    { name: 'Fuse Tea', variants: [['1 л', 120]] },
    { name: 'Компот', variants: [['1 л', 97]] },
    { name: 'Coca-Cola, Fanta, Sprite', variants: [['0,3 л / 0,4 л', 60], ['0,5 л', 70], ['1 л', 120]] },
  ] },
  { id: 'sides', title: 'Гарниры', photo: 'assets/media/fries-doodle.webp', items: [
    { name: 'Фри', variants: [['150 г', 99]] },
    { name: 'Дольки', variants: [['150 г', 99]] },
  ] },
  { id: 'sauces', title: 'Соусы', items: [
    { name: 'Чесночный', variants: [['', 80]] },
    { name: 'BBQ', variants: [['', 80]] },
    { name: 'Кисло-сладкий', variants: [['', 80]] },
    { name: 'Сырный', variants: [['', 80]] },
    { name: 'Кетчуп', variants: [['', 35]] },
  ] },
];

export const texts = {
  orderMessage: (combo) => combo
    ? `Здравствуйте! Хочу заказать ${combo.name} за ${combo.price} сом. Самовывоз или доставка?`
    : 'Здравствуйте! Хочу сделать заказ в Чиккенофф.',
};

/** Телефон 0XXX XX XX XX → 996XXXXXXXXX для wa.me и tel: */
export function phoneDigits(phone) {
  return '996' + phone.replace(/\D/g, '').replace(/^0/, '');
}

export function whatsappLink(phone, message) {
  const text = message ? `?text=${encodeURIComponent(message)}` : '';
  return `https://wa.me/${phoneDigits(phone)}${text}`;
}

export const formatPrice = (price) => `${price} сом`;
