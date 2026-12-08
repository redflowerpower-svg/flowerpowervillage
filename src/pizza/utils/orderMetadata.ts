import { Language } from '../config/languages';

export type PizzaOrderServiceType = 'delivery' | 'dine_in' | 'takeaway' | 'reservation';

export interface ExtractedOrderMetadata {
  cleanAddress: string;
  customerEmail: string;
  deliveryNotes: string;
  orderLang: Language;
  promoCode?: string;
  discountAmount?: number;
  diningVoucher?: string;
  tableStation?: string;
}

/**
 * Classifies a pizza_orders row into delivery, dine_in, takeaway, or reservation.
 */
export function classifyPizzaOrderType(order: any): PizzaOrderServiceType {
  if (!order) return 'delivery';
  const addr = String(order.address || '');
  const meth = String(order.payment_method || '').toLowerCase();
  const delType = String(order.delivery_type || '').toLowerCase();
  const items = Array.isArray(order.items) ? order.items : [];

  if (
    addr.includes('[TABLE_RESERVATION]') ||
    items.some(
      (it: any) =>
        String(it?.name || '').toLowerCase().includes('prenotazione tavolo') ||
        String(it?.nameTh || '').includes('จองโต๊ะ')
    )
  ) {
    return 'reservation';
  }

  if (
    /\[ORDER_TYPE:\s*TAKEAWAY\]/i.test(addr) ||
    addr.toUpperCase().includes('RITIRO AL LOCALE') ||
    delType === 'takeaway'
  ) {
    return 'takeaway';
  }

  if (/\[ORDER_TYPE:\s*DELIVERY\]/i.test(addr)) {
    return 'delivery';
  }

  if (
    delType === 'dine_in' ||
    /\[DINE-IN\b/i.test(addr) ||
    addr.includes('[DINING_TABLE]') ||
    meth.includes('table') ||
    meth.includes('dining') ||
    Boolean(order.table_number) ||
    addr.toLowerCase().includes('tavolo') ||
    addr.toLowerCase().includes('table')
  ) {
    return 'dine_in';
  }

  return 'delivery';
}

/**
 * Parses embedded bracket tags from the serialized address string safely in both browser and backend:
 * e.g. "Ranong 85000 [ADDR_TH: ...] [COORD: 9.9,98.6] [EMAIL: user@example.com] [NOTE: Ring bell] [LANG: IT] [PROMO: PIZZA2026] [DISCOUNT: 45] [DINING_VOUCHER: DINE10-ABC12]"
 */
export function extractOrderMetadata(rawAddress?: string): ExtractedOrderMetadata {
  if (!rawAddress || typeof rawAddress !== 'string') {
    return { cleanAddress: 'Ranong', customerEmail: '', deliveryNotes: '', orderLang: 'EN', promoCode: '', discountAmount: 0, diningVoucher: '', tableStation: '' };
  }

  const emailMatch = rawAddress.match(/\[EMAIL:\s*([^\]]+)\]/i);
  const noteMatch = rawAddress.match(/\[NOTE:\s*([^\]]+)\]/i);
  const langMatch = rawAddress.match(/\[LANG:\s*([^\]]+)\]/i);
  const promoMatch = rawAddress.match(/\[PROMO:\s*([^\]]+)\]/i);
  const discountMatch = rawAddress.match(/\[DISCOUNT:\s*([^\]]+)\]/i);
  const voucherMatch = rawAddress.match(/\[DINING_VOUCHER:\s*([^\]]+)\]/i);
  const dineInMatch = rawAddress.match(/\[DINE-IN:\s*([^\]]+)\]/i);

  let cleanAddress = rawAddress
    .replace(/\[(COORD|GPS|ADDR_TH|EMAIL|NOTE|LANG|DID|PROMO|DISCOUNT|HOTEL|DINING_VOUCHER|DINE-IN|DINING_TABLE|ORDER_TYPE|TABLE_RESERVATION|INTEGRAZIONE_COMANDA)(?::[^\]]*)?\]/gi, '')
    .trim();

  const customerEmail = emailMatch ? emailMatch[1].trim() : '';
  const deliveryNotes = noteMatch ? noteMatch[1].trim() : '';
  const rawLang = langMatch ? langMatch[1].trim().toUpperCase() : 'EN';
  const validLangs: Language[] = ['IT', 'EN', 'TH', 'MM', 'DE', 'ES', 'FR', 'RU', 'ZH'];
  const orderLang = (validLangs.includes(rawLang as Language) ? rawLang : 'EN') as Language;
  const promoCode = promoMatch ? promoMatch[1].trim().toUpperCase() : '';
  const discountAmount = discountMatch ? parseFloat(discountMatch[1].trim()) || 0 : 0;
  const diningVoucher = voucherMatch ? voucherMatch[1].trim().toUpperCase() : '';
  const tableStation = dineInMatch ? dineInMatch[1].trim() : '';

  return {
    cleanAddress: cleanAddress || 'Ranong, Thailand',
    customerEmail,
    deliveryNotes,
    orderLang,
    promoCode,
    discountAmount,
    diningVoucher,
    tableStation
  };
}

