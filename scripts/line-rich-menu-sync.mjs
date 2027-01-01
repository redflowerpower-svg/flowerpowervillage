#!/usr/bin/env node
/**
 * Generates high-resolution JPEG hero assets for LINE Flex Messages (public/line-assets/)
 * and builds the 2500x1686 Rich Menu artwork combining real Pizza, Pasta, and Focaccia photos.
 *
 * Usage:
 *   node scripts/line-rich-menu-sync.mjs             -> generate local assets only
 *   node scripts/line-rich-menu-sync.mjs --publish   -> generate + upload & set Default Rich Menu via LINE API
 */

import fs from "fs";
import path from "path";
import sharp from "sharp";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "line-assets");
const LOGO_PATH = path.join(ROOT, "public", "flower-power-pizza-logo-512.png");
const RICH_MENU_PATH = path.join(OUT_DIR, "rich-menu-fp-pizza.jpg");

const HERO_SOURCES = [
  {
    file: "hero-pizza-margherita.jpg",
    url: "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/01-Pizza/02-pizza-margherita.webp"
  },
  {
    file: "hero-pasta-scoglio.jpg",
    url: "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/02-Pasta/spaghetti-allo-scoglio.webp"
  },
  {
    file: "hero-focaccia-porchetta.jpg",
    url: "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/05-Pizza-Sandwiches/focaccia-pizza-sandwich-con-porchetta.webp"
  },
  {
    file: "hero-pizza-calabrese.jpg",
    url: "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/01-Pizza/17-pizza-salame-calabrese.webp"
  },
  {
    file: "hero-pasta-ravioli.jpg",
    url: "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/02-Pasta/ravioli-al-sugo-di-noci.webp"
  },
  {
    file: "hero-pizza-4formaggi.jpg",
    url: "https://gjqevgkbjkharczhikcl.supabase.co/storage/v1/object/public/delivery_food/01-Pizza/26-pizza-4-formaggi.webp"
  }
];

function loadEnvToken() {
  if (process.env.LINE_CHANNEL_ACCESS_TOKEN) {
    return process.env.LINE_CHANNEL_ACCESS_TOKEN.trim();
  }
  const envPath = path.join(ROOT, ".env.local");
  if (!fs.existsSync(envPath)) return "";
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    if (k === "LINE_CHANNEL_ACCESS_TOKEN") {
      return trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    }
  }
  return "";
}

async function downloadBuffer(url) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed downloading ${url}: HTTP ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function generateHeroJpegs() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const rawMap = {};

  for (const item of HERO_SOURCES) {
    console.log(`[LINE Assets] Downloading ${item.file}...`);
    const raw = await downloadBuffer(item.url);
    rawMap[item.file] = raw;

    const outPath = path.join(OUT_DIR, item.file);
    await sharp(raw)
      .resize(1200, 750, { fit: "cover", position: "center" })
      .jpeg({ quality: 86, mozjpeg: true })
      .toFile(outPath);
  }

  return rawMap;
}

async function generateRichMenuArtwork(rawMap) {
  const W = 2500;
  const H = 1686;
  const TOP_H = 1000;
  const BOT_H = H - TOP_H; // 686

  // 3-panel real food collage for the top hero area: Pizza | Pasta | Focaccia
  const panel1W = 834;
  const panel2W = 833;
  const panel3W = W - panel1W - panel2W; // 833

  const pizzaPanel = await sharp(rawMap["hero-pizza-margherita.jpg"])
    .resize(panel1W, TOP_H, { fit: "cover", position: "center" })
    .toBuffer();

  const pastaPanel = await sharp(rawMap["hero-pasta-scoglio.jpg"])
    .resize(panel2W, TOP_H, { fit: "cover", position: "center" })
    .toBuffer();

  const focacciaPanel = await sharp(rawMap["hero-focaccia-porchetta.jpg"])
    .resize(panel3W, TOP_H, { fit: "cover", position: "center" })
    .toBuffer();

  let logoBuf = null;
  if (fs.existsSync(LOGO_PATH)) {
    logoBuf = await sharp(LOGO_PATH)
      .resize(170, 170, { fit: "contain" })
      .toBuffer();
  }

  // Dark gradient overlay + crisp typography + clean bottom 3-button grid
  const overlaySvg = `
  <svg width="${W}" height="${H}" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="topGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#09090B" stop-opacity="0.72"/>
        <stop offset="42%" stop-color="#09090B" stop-opacity="0.24"/>
        <stop offset="100%" stop-color="#09090B" stop-opacity="0.86"/>
      </linearGradient>
      <linearGradient id="amberBtn" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#D97706"/>
        <stop offset="100%" stop-color="#F59E0B"/>
      </linearGradient>
      <linearGradient id="botGrad" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#141416"/>
        <stop offset="100%" stop-color="#09090B"/>
      </linearGradient>
    </defs>

    <!-- Subtle dividers between the 3 food panels -->
    <rect x="${panel1W - 2}" y="0" width="4" height="${TOP_H}" fill="#09090B" opacity="0.75"/>
    <rect x="${panel1W + panel2W - 2}" y="0" width="4" height="${TOP_H}" fill="#09090B" opacity="0.75"/>

    <!-- Top dark gradient overlay -->
    <rect x="0" y="0" width="${W}" height="${TOP_H}" fill="url(#topGrad)"/>

    <!-- Brand Title Top-Left (shifted right for logo) -->
    <text x="${logoBuf ? 265 : 80}" y="112" font-family="Segoe UI, Arial, sans-serif" font-size="62" font-weight="900" fill="#FFFFFF" letter-spacing="2">FLOWER POWER PIZZA</text>
    <text x="${logoBuf ? 265 : 80}" y="168" font-family="Segoe UI, Arial, sans-serif" font-size="34" font-weight="600" fill="#FCD34D" letter-spacing="1">Authentic Traditional Italian Pizza • Bang Rin, Ranong</text>

    <!-- Center Hero Call-To-Action Card -->
    <rect x="270" y="380" width="1960" height="500" rx="44" fill="#09090B" fill-opacity="0.72" stroke="#F59E0B" stroke-opacity="0.78" stroke-width="5"/>

    <!-- Badge -->
    <rect x="745" y="424" width="1010" height="72" rx="36" fill="#064E3B"/>
    <text x="1250" y="473" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="35" font-weight="700" fill="#6EE7B7">ลด 10% ออเดอร์แรกเท่านั้น  •  10% OFF 1st Order Only</text>

    <!-- Main Headline -->
    <text x="1250" y="586" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="86" font-weight="900" fill="#FFFFFF">สั่งตรงผ่านเว็บ • ORDER DIRECT</text>
    <text x="1250" y="658" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="39" font-weight="600" fill="#E4E4E7">ราคาหน้าร้าน ไม่มีบวกเพิ่ม 35–40%  •  ส่งฟรีเมื่อครบ 300฿ (Free Delivery &gt; 300฿)</text>

    <!-- Primary Amber Button -->
    <rect x="650" y="712" width="1200" height="118" rx="59" fill="url(#amberBtn)"/>
    <text x="1250" y="788" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="50" font-weight="900" fill="#111111">สั่งเลย / TAP TO ORDER NOW  →</text>

    <!-- Bottom 3-Button Bar Background -->
    <rect x="0" y="${TOP_H}" width="${W}" height="${BOT_H}" fill="url(#botGrad)"/>
    <rect x="0" y="${TOP_H}" width="${W}" height="6" fill="#D97706"/>

    <!-- Vertical dividers -->
    <rect x="833" y="${TOP_H + 55}" width="3" height="${BOT_H - 110}" fill="#27272A"/>
    <rect x="1667" y="${TOP_H + 55}" width="3" height="${BOT_H - 110}" fill="#27272A"/>

    <!-- Bottom Left: Delivery & Promo -->
    <rect x="105" y="${TOP_H + 100}" width="623" height="486" rx="34" fill="#1C1C20" stroke="#3F3F46" stroke-width="3"/>
    <circle cx="416" cy="${TOP_H + 235}" r="74" fill="#451A03"/>
    <text x="416" y="${TOP_H + 258}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="54" font-weight="900" fill="#FCD34D">300฿</text>
    <text x="416" y="${TOP_H + 382}" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="52" font-weight="800" fill="#FFFFFF">ส่งฟรี &amp; ราคา</text>
    <text x="416" y="${TOP_H + 455}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="600" fill="#FCD34D">DELIVERY &amp; PROMO</text>
    <text x="416" y="${TOP_H + 518}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="500" fill="#A1A1AA">No 35–40% app markup</text>

    <!-- Bottom Center: Hours & Maps -->
    <rect x="938" y="${TOP_H + 100}" width="624" height="486" rx="34" fill="#1C1C20" stroke="#3F3F46" stroke-width="3"/>
    <circle cx="1250" cy="${TOP_H + 235}" r="74" fill="#064E3B"/>
    <text x="1250" y="${TOP_H + 258}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="54" font-weight="900" fill="#6EE7B7">MAP</text>
    <text x="1250" y="${TOP_H + 382}" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="52" font-weight="800" fill="#FFFFFF">เปิด-ปิด &amp; แผนที่</text>
    <text x="1250" y="${TOP_H + 455}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="600" fill="#6EE7B7">HOURS &amp; LOCATION</text>
    <text x="1250" y="${TOP_H + 518}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="500" fill="#A1A1AA">Live kitchen status</text>

    <!-- Bottom Right: Call Us -->
    <rect x="1772" y="${TOP_H + 100}" width="623" height="486" rx="34" fill="#1C1C20" stroke="#3F3F46" stroke-width="3"/>
    <circle cx="2084" cy="${TOP_H + 235}" r="74" fill="#1E3A8A"/>
    <text x="2084" y="${TOP_H + 258}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="52" font-weight="900" fill="#93C5FD">TEL</text>
    <text x="2084" y="${TOP_H + 382}" text-anchor="middle" font-family="Tahoma, Segoe UI, Arial, sans-serif" font-size="52" font-weight="800" fill="#FFFFFF">โทรสั่ง / ติดต่อ</text>
    <text x="2084" y="${TOP_H + 455}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="38" font-weight="600" fill="#93C5FD">CALL 094-980-0200</text>
    <text x="2084" y="${TOP_H + 518}" text-anchor="middle" font-family="Segoe UI, Arial, sans-serif" font-size="28" font-weight="500" fill="#A1A1AA">Bang Rin, Ranong</text>
  </svg>
  `;

  const composites = [
    { input: pizzaPanel, left: 0, top: 0 },
    { input: pastaPanel, left: panel1W, top: 0 },
    { input: focacciaPanel, left: panel1W + panel2W, top: 0 },
    { input: Buffer.from(overlaySvg), left: 0, top: 0 }
  ];

  if (logoBuf) {
    composites.push({ input: logoBuf, left: 70, top: 42 });
  }

  await sharp({
    create: {
      width: W,
      height: H,
      channels: 4,
      background: { r: 9, g: 9, b: 11, alpha: 1 }
    }
  })
    .composite(composites)
    .jpeg({ quality: 88, mozjpeg: true })
    .toFile(RICH_MENU_PATH);

  const stat = fs.statSync(RICH_MENU_PATH);
  console.log(`[LINE Rich Menu] Saved ${RICH_MENU_PATH} (${Math.round(stat.size / 1024)} KB)`);
}

async function publishRichMenu() {
  const token = loadEnvToken();
  if (!token) {
    throw new Error("LINE_CHANNEL_ACCESS_TOKEN not found in env or .env.local");
  }

  const richMenuBody = {
    size: { width: 2500, height: 1686 },
    selected: true,
    name: "Flower Power Pizza Main Menu",
    chatBarText: "Order / สั่ง",
    areas: [
      {
        bounds: { x: 0, y: 0, width: 2500, height: 1000 },
        action: {
          type: "uri",
          label: "Order Direct -10%",
          uri: "https://www.flowerpowerpizza.com/?utm_source=line_oa&utm_medium=rich_menu&utm_campaign=direct_order_10"
        }
      },
      {
        bounds: { x: 0, y: 1000, width: 833, height: 686 },
        action: {
          type: "postback",
          label: "Delivery & Promo",
          data: "action=delivery",
          displayText: "ข้อมูลการจัดส่ง / Delivery Info"
        }
      },
      {
        bounds: { x: 833, y: 1000, width: 834, height: 686 },
        action: {
          type: "postback",
          label: "Hours & Maps",
          data: "action=hours",
          displayText: "เวลาทำการและแผนที่ / Hours & Map"
        }
      },
      {
        bounds: { x: 1667, y: 1000, width: 833, height: 686 },
        action: {
          type: "uri",
          label: "Call 094-980-0200",
          uri: "tel:0949800200"
        }
      }
    ]
  };

  // 1. Fetch existing rich menus to delete later
  let oldIds = [];
  const listRes = await fetch("https://api.line.me/v2/bot/richmenu/list", {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (listRes.ok) {
    const listData = await listRes.json();
    oldIds = (listData.richmenus || [])
      .filter((m) => m.name === "Flower Power Pizza Main Menu")
      .map((m) => m.richMenuId);
  }

  // 2. Create new rich menu
  console.log("[LINE Rich Menu API] Creating rich menu...");
  const createRes = await fetch("https://api.line.me/v2/bot/richmenu", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify(richMenuBody)
  });

  if (!createRes.ok) {
    const errText = await createRes.text().catch(() => "");
    throw new Error(`Failed creating rich menu: HTTP ${createRes.status} ${errText}`);
  }

  const { richMenuId } = await createRes.json();
  console.log(`[LINE Rich Menu API] Created richMenuId: ${richMenuId}`);

  // 3. Upload JPEG image
  console.log("[LINE Rich Menu API] Uploading image...");
  const imgBuf = fs.readFileSync(RICH_MENU_PATH);
  const uploadRes = await fetch(`https://api-data.line.me/v2/bot/richmenu/${richMenuId}/content`, {
    method: "POST",
    headers: {
      "Content-Type": "image/jpeg",
      Authorization: `Bearer ${token}`
    },
    body: imgBuf
  });

  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => "");
    throw new Error(`Failed uploading rich menu image: HTTP ${uploadRes.status} ${errText}`);
  }

  // 4. Set as default rich menu for all users
  console.log("[LINE Rich Menu API] Setting as default rich menu...");
  const defaultRes = await fetch(`https://api.line.me/v2/bot/user/all/richmenu/${richMenuId}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` }
  });

  if (!defaultRes.ok) {
    const errText = await defaultRes.text().catch(() => "");
    throw new Error(`Failed setting default rich menu: HTTP ${defaultRes.status} ${errText}`);
  }

  // 5. Clean up old rich menus with the same name
  for (const oldId of oldIds) {
    if (oldId === richMenuId) continue;
    await fetch(`https://api.line.me/v2/bot/richmenu/${oldId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log(`[LINE Rich Menu API] Deleted old rich menu: ${oldId}`);
  }

  console.log("[LINE Rich Menu API] SUCCESS — Default Rich Menu is now live!");
}

async function main() {
  const shouldPublish = process.argv.includes("--publish");
  const rawMap = await generateHeroJpegs();
  await generateRichMenuArtwork(rawMap);

  if (shouldPublish) {
    await publishRichMenu();
  }
}

main().catch((err) => {
  console.error("[LINE Rich Menu Error]", err);
  process.exit(1);
});
