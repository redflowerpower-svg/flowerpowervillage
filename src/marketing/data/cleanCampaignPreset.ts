export interface CuratedAdPhoto {
  id: string;
  label: string;
  labelTh: string;
  priceThb: number;
  category: 'Pizza' | 'Pasta';
  url: string;
  defaultSelected: boolean;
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
];

export const CLEAN_AD_PREVIEW_GROUPS = {
  en: {
    langLabel: 'Inglese (EN)',
    badgeLabel: 'Sponsorizzato',
    name: 'Ranong Pizza & Italian (EN)',
    path1: 'Ranong',
    path2: 'Pizza',
    keywords: [
      'pizza ranong',
      'italian restaurant ranong',
      'best pizza ranong',
      'pizza delivery ranong',
      'pasta ranong',
      'italian food ranong',
      'pizza near hot springs ranong',
      'flower power pizza ranong',
    ],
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
      'พิซซ่าระนอง',
      'ร้านอาหารอิตาเลียน ระนอง',
      'สั่งพิซซ่า ระนอง',
      'พาสต้า ระนอง',
      'พิซซ่า ใกล้ฉัน',
      'ฟลาวเวอร์ พาวเวอร์ พิซซ่า',
    ],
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

export const CURATED_PIZZA_PASTA_PHOTOS: CuratedAdPhoto[] = [
  {
    id: 'pizza-margherita',
    label: 'Pizza Margherita',
    labelTh: 'พิซซ่ามาร์การิต้า',
    priceThb: 190,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/02-pizza-margherita.webp`,
    defaultSelected: true,
  },
  {
    id: 'pizza-salame',
    label: 'Pizza Salame',
    labelTh: 'พิซซ่าสลามี',
    priceThb: 250,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/16-pizza-salame.webp`,
    defaultSelected: true,
  },
  {
    id: 'spaghetti-scoglio',
    label: 'Spaghetti allo Scoglio',
    labelTh: 'สปาเก็ตตี้ซีฟู้ด',
    priceThb: 290,
    category: 'Pasta',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/spaghetti-allo-scoglio.webp`,
    defaultSelected: true,
  },
  {
    id: 'ravioli-gamberi',
    label: 'Ravioli Crema di Gamberi',
    labelTh: 'ราวิโอลีซอสครีมกุ้ง',
    priceThb: 300,
    category: 'Pasta',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/ravioli-alla-crema-di-gamberi.webp`,
    defaultSelected: true,
  },
  {
    id: 'pizza-capocollo',
    label: 'Pizza Capocollo & Anacardi',
    labelTh: 'พิซซ่าคาโปคอลโล',
    priceThb: 350,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/pizza-capocollo-e-anacardi.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-rustica',
    label: 'Pizza Rustica Salsiccia',
    labelTh: 'พิซซ่าไส้กรอกอิตาเลียน',
    priceThb: 350,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/pizza-rustica-con-salsiccia-e-stilacci.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-granchio',
    label: 'Pizza Polpa di Granchio',
    labelTh: 'พิซซ่าเนื้อปู',
    priceThb: 350,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/pizza-con-polpa-di-granchio.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-marinara',
    label: 'Pizza Marinara (Vegan)',
    labelTh: 'พิซซ่ามารินาร่า (เจ)',
    priceThb: 170,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/01-pizza-marinara-vegan.webp`,
    defaultSelected: false,
  },
  {
    id: 'calzone',
    label: 'Calzone Classico',
    labelTh: 'คัลโซเน่',
    priceThb: 210,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/04-calzone.webp`,
    defaultSelected: false,
  },
  {
    id: 'pizza-ham-cheese',
    label: 'Pizza Ham & Cheese',
    labelTh: 'พิซซ่าแฮมและชีส',
    priceThb: 250,
    category: 'Pizza',
    url: `${SUPABASE_FOOD_BASE}/01-Pizza/06-pizza-ham-and-cheese.webp`,
    defaultSelected: false,
  },
  {
    id: 'ravioli-noci',
    label: 'Ravioli al Sugo di Noci',
    labelTh: 'ราวิโอลีซอสครีมวอลนัท',
    priceThb: 260,
    category: 'Pasta',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/ravioli-al-sugo-di-noci.webp`,
    defaultSelected: false,
  },
  {
    id: 'penne-salmone',
    label: 'Penne al Salmone',
    labelTh: 'เพนเน่ซอสครีมแซลมอน',
    priceThb: 290,
    category: 'Pasta',
    url: `${SUPABASE_FOOD_BASE}/02-Pasta/penne-al-salmone.webp`,
    defaultSelected: false,
  },
];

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
