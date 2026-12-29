import rawCatalog from './marketingMenuCatalog.json';

export const ALLOWED_AD_CATEGORIES = [
  'Italian Pizza',
  'Pasta e Primi',
  'Salad e Sides',
  'Focacce e Sandwich',
  'Pizza Burgers',
] as const;

export const MAX_AD_PHOTOS = 8;

export type AllowedAdCategory = (typeof ALLOWED_AD_CATEGORIES)[number];
export type DishPriceTier = 'entry' | 'mid' | 'premium';

export interface CuratedAdPhoto {
  id: string;
  label: string;
  labelTh: string;
  priceThb: number;
  category: AllowedAdCategory;
  url: string;
  defaultSelected: boolean;
}

const FORBIDDEN_AD_TERMS_RE =
  /\b(napoletan[aoe]?|naples|wood[- ]?fired|wood[- ]?oven|forno a legna|holzofen)\b|เนเปิลส์|เตาฟืน/i;

export function getDishPriceTier(priceThb: number): DishPriceTier {
  if (priceThb <= 190) return 'entry';
  if (priceThb <= 260) return 'mid';
  return 'premium';
}

export const OFFICIAL_GOOGLE_ADS_URL =
  'https://www.flowerpowerpizza.com/?promo=GOOGLE10&utm_source=google_ads&utm_medium=cpc&utm_campaign=ranong_unified';

export const CLEAN_AD_NEGATIVES = [
  'hotel',
  'resort',
  'bungalow',
  'koh phayam',
  'ferry',
  'boat',
  'job',
  'jobs',
  'recipe',
  'how to make',
  'free',
  'gratis',
  'โรงแรม',
  'รีสอร์ท',
  'เกาะพยาม',
  'เรือเฟอร์รี่',
  'ตั๋วเรือ',
  'สมัครงาน',
  'หางาน',
  'สูตร',
  'วิธีทำ',
  'แจกฟรี',
];

export interface TargetedKeywordDef {
  text: string;
  matchType: 'EXACT' | 'PHRASE';
}

export const AD_SCHEDULE_SUMMARY = {
  openTime: '11:00',
  closeTime: '21:30',
  activeStart: '10:30',
  activeEnd: '21:00',
  daysLabel: 'Lun–Dom · orario continuato (senza pausa pomeridiana)',
} as const;

export const CLEAN_AD_PREVIEW_GROUPS = {
  en: {
    langLabel: 'Inglese (EN)',
    badgeLabel: 'Sponsorizzato',
    name: 'Ranong Pizza & Italian (EN)',
    path1: 'Ranong',
    path2: 'Pizza',
    keywords: [
      { text: 'pizza ranong', matchType: 'EXACT' },
      { text: 'italian restaurant ranong', matchType: 'EXACT' },
      { text: 'pizza delivery ranong', matchType: 'EXACT' },
      { text: 'flower power pizza ranong', matchType: 'EXACT' },
      { text: 'best pizza ranong', matchType: 'PHRASE' },
      { text: 'italian food ranong', matchType: 'PHRASE' },
      { text: 'pasta ranong', matchType: 'PHRASE' },
      { text: 'pizza near me', matchType: 'PHRASE' },
      { text: 'italian restaurant near me', matchType: 'PHRASE' },
      { text: 'pizza near hot springs ranong', matchType: 'PHRASE' },
      { text: 'food delivery ranong', matchType: 'PHRASE' },
      { text: 'italian pizza ranong', matchType: 'PHRASE' },
    ] as TargetedKeywordDef[],
    headlines: [
      'Flower Power Pizza Ranong',
      'Authentic Italian Pizza',
      'Pizzas From Only 170 THB',
      'Margherita 190 THB · 48h Dough',
      'Fresh Pasta & Italian Food',
      'Free Delivery Over 300 THB',
      '10% Off Online Orders',
      'Near Rak Sawarin Hot Spring',
      'Dine-In or Fast Delivery',
    ],
    descriptions: [
      'Authentic traditional Italian pizza from 170 THB & fresh pasta in Ranong. Open 11-21:30.',
      'Imported Italian flour & toppings, 48h dough. Chicken alternatives available for meats.',
      'Order direct at flowerpowerpizza.com: free delivery over 300 THB & 10% off online.',
    ],
    locationText: 'Near Rak Sawarin Hot Spring · Indicazioni',
    promoText: '-10% ordini online (automatico)',
  },
  th: {
    langLabel: 'Thailandese (TH)',
    badgeLabel: 'โฆษณา',
    name: 'พิซซ่าระนอง & อิตาเลียน (TH)',
    path1: 'Ranong',
    path2: 'Menu',
    keywords: [
      { text: 'พิซซ่าระนอง', matchType: 'EXACT' },
      { text: 'ร้านอาหารอิตาเลียน ระนอง', matchType: 'EXACT' },
      { text: 'สั่งพิซซ่า ระนอง', matchType: 'EXACT' },
      { text: 'ฟลาวเวอร์ พาวเวอร์ พิซซ่า', matchType: 'EXACT' },
      { text: 'พิซซ่า ใกล้ฉัน', matchType: 'PHRASE' },
      { text: 'ร้านพิซซ่า ระนอง', matchType: 'PHRASE' },
      { text: 'พาสต้า ระนอง', matchType: 'PHRASE' },
      { text: 'อาหารอิตาเลียน ระนอง', matchType: 'PHRASE' },
      { text: 'พิซซ่า เดลิเวอรี่ ระนอง', matchType: 'PHRASE' },
      { text: 'พิซซ่า ใกล้บ่อน้ำพุร้อน', matchType: 'PHRASE' },
    ] as TargetedKeywordDef[],
    headlines: [
      'ฟลาวเวอร์ พาวเวอร์ พิซซ่า',
      'พิซซ่าอิตาเลียนแท้ ระนอง',
      'พิซซ่าเริ่มต้นเพียง 170 บาท',
      'มาร์การิต้า 190 บ. แป้ง 48 ชม.',
      'แป้งหมัก 48 ชม. วัตถุดิบอิตาลี',
      'พาสต้าโฮมเมด และอาหารอิตาเลียน',
      'ส่งฟรีเมื่อสั่งครบ 300 บาท',
      'ลด 10% เมื่อสั่งผ่านเว็บ',
      'ใกล้บ่อน้ำพุร้อนรักษะวาริน',
      'ทานที่ร้าน หรือสั่งเดลิเวอรี่',
    ],
    descriptions: [
      'พิซซ่าอิตาเลียนแท้เริ่มต้น 170 บาท และพาสต้าสดใหม่ในบางริ้น ระนอง เปิดทุกวัน 11:00-21:30',
      'แป้งและวัตถุดิบนำเข้าจากอิตาลี หมัก 48 ชม. มีเมนูเนื้อไก่ทดแทนแฮมและซาลามี่',
      'สั่งตรงผ่านเว็บส่งฟรีเมื่อครบ 300 บาท พร้อมส่วนลดพิเศษ 10% อัตโนมัติ',
    ],
    locationText: 'ใกล้บ่อน้ำพุร้อนรักษะวาริน · แผนที่',
    promoText: 'ลด 10% สั่งผ่านเว็บ (อัตโนมัติ)',
  },
} as const;

// All 108 real dishes across ONLY the 5 allowed categories (generated by scripts/sync-marketing-menu-catalog.mjs)
// ZERO bytes added to Supabase DB or Storage — only reuses existing public .webp URLs.
export const CURATED_PIZZA_PASTA_PHOTOS: CuratedAdPhoto[] = rawCatalog as CuratedAdPhoto[];

export function filterEligibleAdDishes(
  dishes: CuratedAdPhoto[],
  soldOutIds: string[] = []
): CuratedAdPhoto[] {
  const allowedSet = new Set<string>(ALLOWED_AD_CATEGORIES);
  const soldOutSet = new Set(soldOutIds.map((id) => id.trim().toLowerCase()).filter(Boolean));
  return dishes.filter((dish) => {
    if (!allowedSet.has(dish.category)) return false;
    if (soldOutSet.has(dish.id.toLowerCase())) return false;
    if (FORBIDDEN_AD_TERMS_RE.test(dish.label) || FORBIDDEN_AD_TERMS_RE.test(dish.labelTh)) {
      return false;
    }
    return true;
  });
}

const CAROUSEL_CATEGORY_ORDER: AllowedAdCategory[] = [
  'Italian Pizza',
  'Pasta e Primi',
  'Pizza Burgers',
  'Salad e Sides',
  'Focacce e Sandwich',
];

function orderAlternatingCategories(items: CuratedAdPhoto[]): CuratedAdPhoto[] {
  const buckets = new Map<AllowedAdCategory, CuratedAdPhoto[]>();
  for (const cat of CAROUSEL_CATEGORY_ORDER) {
    buckets.set(cat, []);
  }
  for (const item of items) {
    const bucket = buckets.get(item.category);
    if (bucket) bucket.push(item);
    else buckets.set(item.category, [item]);
  }
  for (const bucket of buckets.values()) {
    bucket.sort((a, b) => a.priceThb - b.priceThb);
  }

  const result: CuratedAdPhoto[] = [];
  let added = true;
  while (added) {
    added = false;
    for (const cat of CAROUSEL_CATEGORY_ORDER) {
      const bucket = buckets.get(cat);
      if (bucket && bucket.length > 0) {
        const next = bucket.shift();
        if (next) {
          result.push(next);
          added = true;
        }
      }
    }
  }
  return result;
}

function pickCandidate(
  pool: CuratedAdPhoto[],
  category: AllowedAdCategory,
  preferredTier: DishPriceTier,
  usedIds: Set<string>,
  avoidIds: Set<string> = new Set()
): CuratedAdPhoto | undefined {
  const inCat = pool.filter((d) => d.category === category && !usedIds.has(d.id));
  const rank = (d: CuratedAdPhoto) => {
    const isAvoided = avoidIds.has(d.id) ? 1 : 0;
    const tierMismatch = getDishPriceTier(d.priceThb) === preferredTier ? 0 : 1;
    const notDefault = d.defaultSelected ? 0 : 1;
    return isAvoided * 100 + tierMismatch * 10 + notDefault;
  };
  return [...inCat].sort((a, b) => rank(a) - rank(b) || a.priceThb - b.priceThb)[0];
}

/**
 * Selects 4 eligible dishes enforcing BOTH:
 * 1) 4 DISTINCT categories alternating for carousel variety:
 *    Italian Pizza -> Pasta e Primi -> Pizza Burgers -> Salad e Sides (or Focacce e Sandwich)
 * 2) Balanced price mix: 2 entry (<= 190 ฿) + 1 mid (191–260 ฿) + 1 premium (> 260 ฿)
 */
export function selectBalancedFourDishes(
  dishes: CuratedAdPhoto[],
  soldOutIds: string[] = [],
  avoidIds: string[] = []
): CuratedAdPhoto[] {
  const eligible = filterEligibleAdDishes(dishes, soldOutIds);
  const usedIds = new Set<string>();
  const avoidSet = new Set(avoidIds);
  const picked: CuratedAdPhoto[] = [];

  const add = (item?: CuratedAdPhoto) => {
    if (item && picked.length < 4 && !usedIds.has(item.id)) {
      usedIds.add(item.id);
      picked.push(item);
    }
  };

  // Decide whether slot 4 is Salad e Sides or Focacce e Sandwich (alternate when rotating!)
  const hadSalad = avoidIds.some((id) =>
    eligible.some((d) => d.id === id && d.category === 'Salad e Sides')
  );
  const fourthCategory: AllowedAdCategory = hadSalad ? 'Focacce e Sandwich' : 'Salad e Sides';

  // Target alternating 4-category carousel + balanced prices (2 entry + 1 mid + 1 premium):
  // 1) Italian Pizza (entry, e.g. Margherita 190 ฿)
  add(pickCandidate(eligible, 'Italian Pizza', 'entry', usedIds, avoidSet));
  // 2) Pasta e Primi (premium, e.g. Spaghetti allo Scoglio 290 ฿ or Seafood Lasagna 290 ฿)
  add(pickCandidate(eligible, 'Pasta e Primi', 'premium', usedIds, avoidSet));
  // 3) Pizza Burgers (mid, e.g. Beef Pizza Burger 220 ฿ — or Fish 210 ฿)
  add(pickCandidate(eligible, 'Pizza Burgers', 'mid', usedIds, avoidSet));
  // 4) Salad e Sides / Focacce e Sandwich (entry, e.g. Egg Salad 130 ฿ or Focaccia 190 ฿)
  add(pickCandidate(eligible, fourthCategory, 'entry', usedIds, avoidSet));

  // Fallback if fourthCategory is empty (e.g. sold out)
  if (picked.length < 4) {
    const fallbackCat: AllowedAdCategory =
      fourthCategory === 'Salad e Sides' ? 'Focacce e Sandwich' : 'Salad e Sides';
    add(pickCandidate(eligible, fallbackCat, 'entry', usedIds, avoidSet));
  }

  // Final fallback fill from any remaining eligible dish avoiding duplicate categories first
  if (picked.length < 4) {
    const usedCats = new Set(picked.map((p) => p.category));
    for (const d of eligible) {
      if (!usedCats.has(d.category)) {
        add(d);
        usedCats.add(d.category);
      }
      if (picked.length >= 4) break;
    }
  }
  if (picked.length < 4) {
    for (const d of eligible) {
      add(d);
      if (picked.length >= 4) break;
    }
  }

  return orderAlternatingCategories(picked);
}

/**
 * Selects 8 eligible dishes covering ALL 5 allowed categories with round-robin alternating order
 * and a balanced price mix (entry + mid + premium).
 */
export function selectBalancedEightDishes(
  dishes: CuratedAdPhoto[],
  soldOutIds: string[] = [],
  avoidIds: string[] = []
): CuratedAdPhoto[] {
  const eligible = filterEligibleAdDishes(dishes, soldOutIds);
  const usedIds = new Set<string>();
  const avoidSet = new Set(avoidIds);
  const picked: CuratedAdPhoto[] = [];

  const add = (item?: CuratedAdPhoto) => {
    if (item && picked.length < MAX_AD_PHOTOS && !usedIds.has(item.id)) {
      usedIds.add(item.id);
      picked.push(item);
    }
  };

  // Round 1: cover all 5 categories with balanced prices
  add(pickCandidate(eligible, 'Italian Pizza', 'entry', usedIds, avoidSet));
  add(pickCandidate(eligible, 'Pasta e Primi', 'premium', usedIds, avoidSet));
  add(pickCandidate(eligible, 'Pizza Burgers', 'mid', usedIds, avoidSet));
  add(pickCandidate(eligible, 'Salad e Sides', 'entry', usedIds, avoidSet));
  add(pickCandidate(eligible, 'Focacce e Sandwich', 'entry', usedIds, avoidSet));

  // Round 2: deepen variety across core categories with mid-range dishes
  add(pickCandidate(eligible, 'Italian Pizza', 'mid', usedIds, avoidSet));
  add(pickCandidate(eligible, 'Pasta e Primi', 'mid', usedIds, avoidSet));
  add(pickCandidate(eligible, 'Focacce e Sandwich', 'mid', usedIds, avoidSet));

  // Fallback fill up to MAX_AD_PHOTOS, preferring underrepresented categories first
  if (picked.length < MAX_AD_PHOTOS) {
    const catCounts = new Map<AllowedAdCategory, number>();
    for (const cat of CAROUSEL_CATEGORY_ORDER) catCounts.set(cat, 0);
    for (const p of picked) catCounts.set(p.category, (catCounts.get(p.category) || 0) + 1);

    const remaining = [...eligible]
      .filter((d) => !usedIds.has(d.id))
      .sort((a, b) => {
        const diffCount = (catCounts.get(a.category) || 0) - (catCounts.get(b.category) || 0);
        if (diffCount !== 0) return diffCount;
        const diffAvoid = (avoidSet.has(a.id) ? 1 : 0) - (avoidSet.has(b.id) ? 1 : 0);
        if (diffAvoid !== 0) return diffAvoid;
        return a.priceThb - b.priceThb;
      });

    for (const d of remaining) {
      add(d);
      if (picked.length >= MAX_AD_PHOTOS) break;
    }
  }

  return orderAlternatingCategories(picked);
}

/**
 * Rotates to a fresh alternating 8-dish + 5-category + balanced-price combo.
 */
export function rotateBalancedEightDishes(
  dishes: CuratedAdPhoto[],
  soldOutIds: string[] = [],
  currentIds: string[] = []
): CuratedAdPhoto[] {
  return selectBalancedEightDishes(dishes, soldOutIds, currentIds);
}

/**
 * Keeps the compact Google SERP price strip clean at 4 balanced representative dishes.
 */
export function pickRepresentativePriceStrip(selected: CuratedAdPhoto[]): CuratedAdPhoto[] {
  if (selected.length <= 4) return orderAlternatingCategories(selected);
  return selectBalancedFourDishes(selected);
}

/**
 * Rotates to a fresh alternating 4-category + balanced-price combo (different dishes from currentIds).
 */
export function rotateBalancedFourDishes(
  dishes: CuratedAdPhoto[],
  soldOutIds: string[] = [],
  currentIds: string[] = []
): CuratedAdPhoto[] {
  return selectBalancedFourDishes(dishes, soldOutIds, currentIds);
}

export function evaluatePriceBalance(
  selected: CuratedAdPhoto[],
  targetCount: number = MAX_AD_PHOTOS
): {
  isBalanced: boolean;
  entryCount: number;
  midCount: number;
  premiumCount: number;
  distinctCategories: number;
  hasCategoryVariety: boolean;
  message: string;
} {
  let entryCount = 0;
  let midCount = 0;
  let premiumCount = 0;
  const catSet = new Set<string>();
  for (const d of selected) {
    catSet.add(d.category);
    const tier = getDishPriceTier(d.priceThb);
    if (tier === 'entry') entryCount += 1;
    else if (tier === 'mid') midCount += 1;
    else premiumCount += 1;
  }

  const distinctCategories = catSet.size;
  const targetCats = targetCount >= 5 ? 5 : 4;
  const hasCategoryVariety = distinctCategories >= Math.min(targetCats, selected.length);

  const isPriceOk =
    targetCount === 8
      ? selected.length === 8 &&
        entryCount >= 2 &&
        premiumCount <= 3 &&
        midCount + premiumCount >= 3
      : selected.length === 4 &&
        entryCount >= 1 &&
        premiumCount <= 2 &&
        ((entryCount >= 2 && midCount + premiumCount >= 2) ||
          (entryCount >= 1 && midCount >= 2 && premiumCount >= 1));

  const isBalanced = isPriceOk && hasCategoryVariety;

  let message =
    targetCount >= 5
      ? 'Mix equilibrato (8 piatti su 5 categorie alternate + prezzi bilanciati)'
      : 'Mix equilibrato (4 categorie alternate + prezzi bilanciati)';
  if (selected.length !== targetCount) {
    message = `Seleziona ${targetCount} piatti (${selected.length}/${targetCount}) per completare il carosello`;
  } else if (entryCount === 0 || (targetCount === 8 && entryCount < 2)) {
    message = `Troppi piatti costosi: aggiungi almeno ${targetCount === 8 ? '2' : '1-2'} opzioni economiche (≤ 190 ฿)`;
  } else if ((targetCount === 8 && premiumCount > 3) || (targetCount === 4 && premiumCount >= 3)) {
    message = 'Troppi piatti premium: bilancia con opzioni economiche o medie';
  } else if (!isPriceOk) {
    message =
      targetCount === 8
        ? 'Mix prezzi sbilanciato: usa almeno 2 economici + 3 medi/premium (max 3 premium)'
        : 'Mix prezzi sbilanciato: usa almeno 2 economici + 2 medi/premium (o 1+2+1)';
  } else if (!hasCategoryVariety) {
    message = `Ripetizione di categoria: copri tutte le ${targetCats} categorie diverse`;
  }

  return {
    isBalanced,
    entryCount,
    midCount,
    premiumCount,
    distinctCategories,
    hasCategoryVariety,
    message,
  };
}

/**
 * Preserves alternating category display order for a list of chosen dishes.
 */
export function sortAlternatingCategories(dishes: CuratedAdPhoto[]): CuratedAdPhoto[] {
  return orderAlternatingCategories(dishes);
}

export interface SearchTermInput {
  term: string;
  campaignId: string;
  impressions: number;
  clicks: number;
  costThb: number;
  conversions: number;
}

export interface SearchTermSuggestion extends SearchTermInput {
  reason: string;
  suggestedMatchType: 'PHRASE';
  lang: 'en' | 'th';
}

const OFF_TOPIC_RE =
  /\b(bangkok|phuket|chiang mai|pattaya|samui|hotel|resort|bungalow|ferry|boat|job|jobs|hiring|recipe|how to make|free|gratis)\b|โรงแรม|รีสอร์ท|เกาะพยาม|เรือ|สมัครงาน|หางาน|สูตร|วิธีทำ|แจกฟรี/i;

const HIGH_INTENT_RE =
  /\b(pizza|pasta|italian|spaghetti|ravioli|calzone|delivery|ranong|restaurant|dinner|lunch|burger|focaccia|lasagna)\b|พิซซ่า|พาสต้า|อิตาเลียน|ระนอง|เดลิเวอรี่|สั่ง|ร้านอาหาร/i;

/**
 * Deterministic Search Terms analyzer (0 AI tokens):
 * - proposes promising terms to add as PHRASE keywords (EN/TH routed automatically)
 * - proposes off-topic or zero-conversion terms to block as negative keywords
 */
export function analyzeSearchTerms(searchTerms: SearchTermInput[]): {
  promoteSuggestions: SearchTermSuggestion[];
  negativeSuggestions: SearchTermSuggestion[];
} {
  const existingSet = new Set([
    ...CLEAN_AD_PREVIEW_GROUPS.en.keywords.map((k) => k.text.toLowerCase()),
    ...CLEAN_AD_PREVIEW_GROUPS.th.keywords.map((k) => k.text.toLowerCase()),
  ]);

  const promoteSuggestions: SearchTermSuggestion[] = [];
  const negativeSuggestions: SearchTermSuggestion[] = [];

  for (const st of searchTerms) {
    const clean = st.term.trim();
    if (!clean) continue;
    const lower = clean.toLowerCase();
    const lang: 'en' | 'th' = /[\u0E00-\u0E7F]/.test(clean) ? 'th' : 'en';

    if (OFF_TOPIC_RE.test(clean) || FORBIDDEN_AD_TERMS_RE.test(clean)) {
      negativeSuggestions.push({
        ...st,
        lang,
        suggestedMatchType: 'PHRASE',
        reason: 'Fuori tema (altra città, hotel, traghetto, ricetta, lavoro o termine non conforme)',
      });
      continue;
    }

    if (st.clicks >= 3 && st.conversions === 0) {
      negativeSuggestions.push({
        ...st,
        lang,
        suggestedMatchType: 'PHRASE',
        reason: `${st.clicks} click con 0 conversioni: valuta se bloccarlo`,
      });
      continue;
    }

    if (
      !existingSet.has(lower) &&
      (st.conversions > 0 || (st.clicks >= 2 && HIGH_INTENT_RE.test(clean)))
    ) {
      promoteSuggestions.push({
        ...st,
        lang,
        suggestedMatchType: 'PHRASE',
        reason:
          st.conversions > 0
            ? `Ha già portato ${st.conversions} conversioni!`
            : `Alta intenzione locale (${st.clicks} click)`,
      });
    }
  }

  return { promoteSuggestions, negativeSuggestions };
}

/**
 * Center-crops an external image URL to a square JPEG and returns raw base64 (without data URI prefix)
 * ready for Google Ads ImageAsset upload. Returns null gracefully if CORS or decoding fails.
 */
export async function convertImageUrlToSquareJpegBase64(
  url: string,
  size = 800,
  quality = 0.85
): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        const natW = img.naturalWidth || size;
        const natH = img.naturalHeight || size;
        const side = Math.min(natW, natH);
        const sx = Math.max(0, (natW - side) / 2);
        const sy = Math.max(0, (natH - side) / 2);
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        const prefix = 'data:image/jpeg;base64,';
        resolve(dataUrl.startsWith(prefix) ? dataUrl.slice(prefix.length) : null);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
