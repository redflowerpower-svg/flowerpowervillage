#!/usr/bin/env node
/**
 * Extracts all real dishes belonging strictly to the 5 allowed Marketing categories
 * from src/pizza/data/menuData.ts into a tiny static JSON inside src/marketing/data/.
 *
 * ZERO bytes added to Supabase DB or Storage — only reuses existing public .webp URLs.
 * Keeps /marketing 100% isolated from src/pizza/data/menuData.ts (~1.3 MB).
 */
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const SOURCE_PATH = path.join(ROOT, 'src', 'pizza', 'data', 'menuData.ts');
const OUTPUT_PATH = path.join(ROOT, 'src', 'marketing', 'data', 'marketingMenuCatalog.json');

const SUPABASE_DELIVERY_PREFIX =
  'https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/';

const FOLDER_TO_ALLOWED_CATEGORY = {
  '01-Pizza': 'Italian Pizza',
  '02-Pasta': 'Pasta e Primi',
  '03-Lasagne': 'Pasta e Primi',
  '04-Italian-Salads': 'Salad e Sides',
  '07-French-Fries': 'Salad e Sides',
  '05-Pizza-Sandwiches': 'Focacce e Sandwich',
  '06-Pizza-Burgers': 'Pizza Burgers',
};

const FORBIDDEN_AD_TERMS_RE =
  /\b(napoletan[aoe]?|naples|wood[- ]?fired|wood[- ]?oven|forno a legna|holzofen)\b|เนเปิลส์|เตาฟืน/i;

const SMALL_WORDS = new Set(['e', 'di', 'al', 'alla', 'allo', 'all', 'ai', 'agli', 'con', 'and', 'with', 'of', 'in', 'a', 'da', 'de', 'del', 'della', 'dello', 'sul', 'sulla']);

function cleanLabel(raw) {
  const oneLine = String(raw || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!oneLine) return '';
  // Normalize ALL CAPS English/Italian dish names cleanly to Title Case
  const letters = oneLine.replace(/[^a-zA-Z]/g, '');
  if (letters.length > 3 && letters === letters.toUpperCase()) {
    return oneLine
      .toLowerCase()
      .split(' ')
      .map((word, idx) => {
        if (idx > 0 && SMALL_WORDS.has(word)) return word;
        if (word.startsWith('(') && word.length > 1) {
          return '(' + word[1].toUpperCase() + word.slice(2);
        }
        return word.charAt(0).toUpperCase() + word.slice(1);
      })
      .join(' ');
  }
  return oneLine;
}

function cleanThaiLabel(raw) {
  return String(raw || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function encodeImageUrl(rawUrl) {
  return String(rawUrl || '')
    .trim()
    .replace(/ /g, '%20');
}

const DEFAULT_HERO_IDS = new Set([
  'pizza-margherita',
  'spaghetti-allo-scoglio',
  'chicken-pizza-burger-with-french-fries',
  'beef-pizza-burger-with-french-fries',
  'egg-and-vegetable-salad',
  'spaghetti-al-pomodoro',
  'pizza-salame',
  'pizza-marinara-vegan',
  'pizza-sandwich-parma-ham',
]);

const src = fs.readFileSync(SOURCE_PATH, 'utf8');
const marker = 'export const menuData: MenuCategory[] = ';
const startIdx = src.indexOf(marker);
if (startIdx === -1) {
  console.error('❌ Marker "export const menuData" non trovato in src/pizza/data/menuData.ts');
  process.exit(1);
}

const afterMarker = src.slice(startIdx + marker.length).trim();
// Find matching closing ]; at top level
let endIdx = -1;
let depth = 0;
let inStr = false;
let escape = false;
for (let i = 0; i < afterMarker.length; i++) {
  const ch = afterMarker[i];
  if (escape) {
    escape = false;
    continue;
  }
  if (inStr) {
    if (ch === '\\') escape = true;
    else if (ch === '"') inStr = false;
    continue;
  }
  if (ch === '"') inStr = true;
  else if (ch === '[') depth++;
  else if (ch === ']') {
    depth--;
    if (depth === 0) {
      endIdx = i + 1;
      break;
    }
  }
}

if (endIdx === -1) {
  console.error('❌ Fine array menuData non trovata.');
  process.exit(1);
}

const categories = JSON.parse(afterMarker.slice(0, endIdx));
const seenUrls = new Set();
const seenIds = new Set();
const dishes = [];
const countsByCategory = {
  'Italian Pizza': 0,
  'Pasta e Primi': 0,
  'Salad e Sides': 0,
  'Focacce e Sandwich': 0,
  'Pizza Burgers': 0,
};

for (const cat of categories) {
  const items = Array.isArray(cat?.items) ? cat.items : [];
  for (const item of items) {
    const rawUrl = String(item?.image || '').trim();
    if (!rawUrl.startsWith(SUPABASE_DELIVERY_PREFIX)) continue;

    const relPath = rawUrl.slice(SUPABASE_DELIVERY_PREFIX.length);
    const folder = relPath.split('/')[0];
    const allowedCategory = FOLDER_TO_ALLOWED_CATEGORY[folder];
    if (!allowedCategory) continue;

    const priceThb = Number(item?.price || 0);
    if (!Number.isFinite(priceThb) || priceThb <= 0) continue;

    const label = cleanLabel(item?.name || item?.name_it || '');
    const labelTh = cleanThaiLabel(item?.nameTh || item?.name_th || label);
    if (!label) continue;

    if (FORBIDDEN_AD_TERMS_RE.test(label) || FORBIDDEN_AD_TERMS_RE.test(labelTh)) continue;

    const url = encodeImageUrl(rawUrl);
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);

    let id = String(item?.id || '').trim();
    if (!id || seenIds.has(id)) {
      id = relPath
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9]+/g, '-')
        .toLowerCase();
    }
    seenIds.add(id);

    dishes.push({
      id,
      label,
      labelTh,
      priceThb: Math.round(priceThb),
      category: allowedCategory,
      url,
      defaultSelected: DEFAULT_HERO_IDS.has(id),
    });
    countsByCategory[allowedCategory] += 1;
  }
}

// Sort cleanly by category order then price ascending
const catOrder = ['Italian Pizza', 'Pasta e Primi', 'Salad e Sides', 'Focacce e Sandwich', 'Pizza Burgers'];
dishes.sort((a, b) => {
  const cDiff = catOrder.indexOf(a.category) - catOrder.indexOf(b.category);
  if (cDiff !== 0) return cDiff;
  return a.priceThb - b.priceThb || a.label.localeCompare(b.label);
});

const jsonStr = JSON.stringify(dishes, null, 2) + '\n';
fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
fs.writeFileSync(OUTPUT_PATH, jsonStr, 'utf8');

const kb = (Buffer.byteLength(jsonStr, 'utf8') / 1024).toFixed(1);
console.log(`✅ [MARKETING CATALOG] Estratti ${dishes.length} piatti reali (${kb} KB, 0 byte su Supabase DB/Storage):`);
for (const c of catOrder) {
  console.log(`   - ${c}: ${countsByCategory[c]}`);
}
