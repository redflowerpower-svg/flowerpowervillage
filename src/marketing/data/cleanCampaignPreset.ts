export const ALLOWED_AD_CATEGORIES = [
  'Italian Pizza',
  'Pasta e Primi',
  'Salad e Sides',
  'Focacce e Sandwich',
  'Pizza Burgers',
] as const;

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

const SUPABASE_FOOD_BASE =
  'https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food';

// Strictly ONLY the 5 allowed categories (zero beverages, zero desserts, zero forbidden brand terms)
export const CURATED_PIZZA_PASTA_PHOTOS: CuratedAdPhoto[] = [
  // --- Italian Pizza ---
  {
    id: 'pizza-marinara',
    label: 'Pizza Marinara (Vegan)',
    labelTh: 'พิซซ่ามารินาร่า (เจ)',
    priceThb: 170,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/01-pizza-marinara-vegan.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-margherita',
    label: 'Pizza Margherita',
    labelTh: 'พิซซ่ามาร์การิต้า',
    priceThb: 190,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/02-pizza-margherita.webp`,
    defaultSelected: true,
  },
  {
    id: 'calzone',
    label: 'Calzone Classico',
    labelTh: 'คัลโซเน่',
    priceThb: 210,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/04-calzone.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-salame',
    label: 'Pizza Salame',
    labelTh: 'พิซซ่าสลามี',
    priceThb: 250,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/16-pizza-salame.webp`,
    defaultSelected: true,
  },
  {
    id: 'pizza-ham-cheese',
    label: 'Pizza Ham & Cheese',
    labelTh: 'พิซซ่าแฮมและชีส',
    priceThb: 250,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/06-pizza-ham-and-cheese.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-capocollo',
    label: 'Pizza Capocollo & Anacardi',
    labelTh: 'พิซซ่าคาโปคอลโล',
    priceThb: 350,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/pizza-capocollo-e-anacardi.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-rustica',
    label: 'Pizza Rustica Salsiccia',
    labelTh: 'พิซซ่าไส้กรอกอิตาเลียน',
    priceThb: 350,
    category: 'Italian Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/pizza-rustica-con-salsiccia-e-stilacci.webp`,
    defaultSelected: false,
  },

  // --- Pasta e Primi ---
  {
    id: 'spaghetti-al-pomodoro',
    label: 'Spaghetti al Pomodoro',
    labelTh: 'สปาเกตตี้ อัล โพโมโดโร่',
    priceThb: 150,
    category: 'Pasta e Primi',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/Tomato%20Sauce/06-spaghetti-al-pomodoro.webp`,
    defaultSelected: true,
  },
  {
    id: 'ravioli-noci',
    label: 'Ravioli al Sugo di Noci',
    labelTh: 'ราวิโอลีซอสครีมวอลนัท',
    priceThb: 260,
    category: 'Pasta e Primi',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/ravioli-al-sugo-di-noci.webp`,
    defaultSelected: false,
  },
  {
    id: 'spaghetti-scoglio',
    label: 'Spaghetti allo Scoglio',
    labelTh: 'สปาเก็ตตี้ซีฟู้ด',
    priceThb: 290,
    category: 'Pasta e Primi',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/spaghetti-allo-scoglio.webp`,
    defaultSelected: true,
  },
  {
    id: 'ravioli-gamberi',
    label: 'Ravioli Crema di Gamberi',
    labelTh: 'ราวิโอลีซอสครีมกุ้ง',
    priceThb: 300,
    category: 'Pasta e Primi',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/ravioli-alla-crema-di-gamberi.webp`,
    defaultSelected: false,
  },

  // --- Salad e Sides ---
  {
    id: 'egg-and-vegetable-salad',
    label: 'Egg & Vegetable Salad',
    labelTh: 'สลัดไข่และผัก',
    priceThb: 130,
    category: 'Salad e Sides',
    url: `${SUPABASE_FOOD_BASE}/04-Italian-Salads/01-egg-and-vegetable-salad.webp`,
    defaultSelected: false,
  },
  {
    id: 'sausages-and-french-fries',
    label: 'French Fries & Sausages',
    labelTh: 'มันฝรั่งทอด & ไส้กรอก',
    priceThb: 160,
    category: 'Salad e Sides',
    url: `${SUPABASE_FOOD_BASE}/07-French-Fries/02-sausages-and-french-fries.webp`,
    defaultSelected: false,
  },
  {
    id: 'chicken-salad',
    label: 'Chicken Salad',
    labelTh: 'สลัดไก่',
    priceThb: 190,
    category: 'Salad e Sides',
    url: `${SUPABASE_FOOD_BASE}/04-Italian-Salads/03-chicken-salad.webp`,
    defaultSelected: false,
  },

  // --- Focacce e Sandwich ---
  {
    id: 'pizza-sandwich-parma-ham',
    label: 'Pizza Sandwich Parma Ham',
    labelTh: 'พิตซ่าแซนด์วิช พาร์ม่าแฮม',
    priceThb: 190,
    category: 'Focacce e Sandwich',
    url: `${SUPABASE_FOOD_BASE}/05-Pizza-Sandwiches/01-pizza-sandwich-parma-ham.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-sandwich-salame',
    label: 'Pizza Sandwich Salame',
    labelTh: 'พิตซ่าแซนด์วิช ซาลามี',
    priceThb: 190,
    category: 'Focacce e Sandwich',
    url: `${SUPABASE_FOOD_BASE}/05-Pizza-Sandwiches/02-pizza-sandwich-salame.webp`,
    defaultSelected: false,
  },

  // --- Pizza Burgers ---
  {
    id: 'chicken-pizza-burger',
    label: 'Chicken Pizza Burger + Fries',
    labelTh: 'พิซซ่าเบอร์เกอร์ไก่พร้อมเฟรนช์ฟรายส์',
    priceThb: 180,
    category: 'Pizza Burgers',
    url: `${SUPABASE_FOOD_BASE}/06-Pizza-Burgers/01-chicken-pizza-burger-with-french-fries.webp`,
    defaultSelected: false,
  },
  {
    id: 'beef-pizza-burger',
    label: 'Beef Pizza Burger + Fries',
    labelTh: 'พิซซ่าเบอร์เกอร์เนื้อพร้อมเฟรนช์ฟรายส์',
    priceThb: 220,
    category: 'Pizza Burgers',
    url: `${SUPABASE_FOOD_BASE}/06-Pizza-Burgers/03-beef-pizza-burger-with-french-fries.webp`,
    defaultSelected: false,
  },
];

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

function preferDefault(items: CuratedAdPhoto[]): CuratedAdPhoto[] {
  return [...items].sort((a, b) => {
    if (a.defaultSelected !== b.defaultSelected) return a.defaultSelected ? -1 : 1;
    return a.priceThb - b.priceThb;
  });
}

/**
 * Selects a balanced mix of 4 eligible dishes (never only expensive dishes):
 * target 2 entry (<= 190 ฿) + 1 mid (191–260 ฿) + 1 premium (> 260 ฿),
 * sorted harmoniously ascending by price.
 */
export function selectBalancedFourDishes(
  dishes: CuratedAdPhoto[],
  soldOutIds: string[] = []
): CuratedAdPhoto[] {
  const eligible = filterEligibleAdDishes(dishes, soldOutIds);
  const entries = preferDefault(eligible.filter((d) => getDishPriceTier(d.priceThb) === 'entry'));
  const mids = preferDefault(eligible.filter((d) => getDishPriceTier(d.priceThb) === 'mid'));
  const premiums = preferDefault(eligible.filter((d) => getDishPriceTier(d.priceThb) === 'premium'));

  const picked: CuratedAdPhoto[] = [];
  const addUnique = (item?: CuratedAdPhoto) => {
    if (item && picked.length < 4 && !picked.some((p) => p.id === item.id)) {
      picked.push(item);
    }
  };

  // Preferred balanced mix: 2 entry + 1 mid + 1 premium
  entries.slice(0, 2).forEach(addUnique);
  addUnique(mids[0]);
  addUnique(premiums[0]);

  // Fallback fill if a tier is short (e.g. sold out)
  if (picked.length < 4) {
    for (const item of [...mids, ...entries, ...premiums]) {
      addUnique(item);
      if (picked.length >= 4) break;
    }
  }

  return picked.sort((a, b) => a.priceThb - b.priceThb);
}

export function evaluatePriceBalance(selected: CuratedAdPhoto[]): {
  isBalanced: boolean;
  entryCount: number;
  midCount: number;
  premiumCount: number;
  message: string;
} {
  let entryCount = 0;
  let midCount = 0;
  let premiumCount = 0;
  for (const d of selected) {
    const tier = getDishPriceTier(d.priceThb);
    if (tier === 'entry') entryCount += 1;
    else if (tier === 'mid') midCount += 1;
    else premiumCount += 1;
  }

  const isBalanced =
    selected.length === 4 &&
    entryCount >= 1 &&
    premiumCount <= 2 &&
    ((entryCount >= 2 && midCount + premiumCount >= 2) ||
      (entryCount >= 1 && midCount >= 2 && premiumCount >= 1));

  let message = 'Mix equilibrato (economici + medi/premium)';
  if (selected.length !== 4) {
    message = `Seleziona 4 piatti (${selected.length}/4) per bilanciare i prezzi`;
  } else if (entryCount === 0) {
    message = 'Troppi piatti costosi: aggiungi almeno 1-2 opzioni economiche (≤ 190 ฿)';
  } else if (premiumCount >= 3) {
    message = 'Troppi piatti premium: bilancia con opzioni economiche o medie';
  } else if (!isBalanced) {
    message = 'Mix sbilanciato: usa almeno 2 economici + 2 medi/premium (o 1+2+1)';
  }

  return { isBalanced, entryCount, midCount, premiumCount, message };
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
  /\b(pizza|pasta|italian|spaghetti|ravioli|calzone|delivery|ranong|restaurant|dinner|lunch|burger)\b|พิซซ่า|พาสต้า|อิตาเลียน|ระนอง|เดลิเวอรี่|สั่ง|ร้านอาหาร/i;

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
  size = 1024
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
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
