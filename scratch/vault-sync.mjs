import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execSync } from 'child_process';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

// Configuration
const REPORT_PATH = path.resolve(process.cwd(), '.secret_docs/api_credentials_report.md');
const ENC_PATH = path.resolve(process.cwd(), '.secret_docs/api_credentials_report.md.enc');
const ENV_PATH = path.resolve(process.cwd(), '.env');
const ENV_LOCAL_PATH = path.resolve(process.cwd(), '.env.local');

// Get master vault key from env or fallback default key
function getMasterKey() {
  let key = process.env.MASTER_VAULT_KEY;
  if (!key && fs.existsSync(ENV_PATH)) {
    const envContent = fs.readFileSync(ENV_PATH, 'utf8');
    for (const line of envContent.split('\n')) {
      if (line.startsWith('MASTER_VAULT_KEY=')) {
        key = line.split('=')[1]?.trim();
        break;
      }
    }
  }
  return key || 'FlowerPower_Phayam_Ranong_2026_VaultKey';
}

function deriveKey(password, salt) {
  return crypto.pbkdf2Sync(password, salt, 100000, 32, 'sha256');
}

export function encryptVault() {
  const masterKey = getMasterKey();
  if (!fs.existsSync(REPORT_PATH)) {
    throw new Error(`File non trovato per la cifratura: ${REPORT_PATH}`);
  }
  const plainText = fs.readFileSync(REPORT_PATH, 'utf8');
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const derivedKey = deriveKey(masterKey, salt);

  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv);
  let ciphertext = cipher.update(plainText, 'utf8', 'hex');
  ciphertext += cipher.final('hex');
  const tag = cipher.getAuthTag();

  const payload = {
    version: 1,
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    tag: tag.toString('hex'),
    ciphertext: ciphertext,
    updatedAt: new Date().toISOString()
  };

  fs.writeFileSync(ENC_PATH, JSON.stringify(payload, null, 2), 'utf8');
  console.log(`🔒 Vault cifrato con successo in: ${ENC_PATH}`);
  syncEnvFromReport(plainText);
  return true;
}

export function decryptVault() {
  const masterKey = getMasterKey();
  if (!fs.existsSync(ENC_PATH)) {
    throw new Error(`File cifrato non trovato: ${ENC_PATH}`);
  }
  const rawPayload = fs.readFileSync(ENC_PATH, 'utf8');
  const payload = JSON.parse(rawPayload);

  const salt = Buffer.from(payload.salt, 'hex');
  const iv = Buffer.from(payload.iv, 'hex');
  const tag = Buffer.from(payload.tag, 'hex');
  const derivedKey = deriveKey(masterKey, salt);

  const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv);
  decipher.setAuthTag(tag);
  let decrypted = decipher.update(payload.ciphertext, 'hex', 'utf8');
  decrypted += decipher.final('utf8');

  // Write decoded report
  const dir = path.dirname(REPORT_PATH);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(REPORT_PATH, decrypted, 'utf8');
  console.log(`🔓 Vault decifrato con successo in: ${REPORT_PATH}`);

  // Generate / update .env & .env.local
  syncEnvFromReport(decrypted);

  // Allineamento automatico pacchetti npm (solo in locale se non in CI o con flag --no-deps)
  if (!process.env.CI && !process.argv.includes('--no-deps')) {
    syncDependencies();
  }
  return true;
}

export function cleanOrphanLocalBranches() {
  const protectedBranches = ['main', 'staging'];
  try {
    const rawLocal = execSync('git branch --format="%(refname:short)"', { encoding: 'utf8', cwd: process.cwd() });
    const localBranches = rawLocal.split('\n').map(b => b.trim()).filter(Boolean);

    const rawRemote = execSync('git branch -r --format="%(refname:short)"', { encoding: 'utf8', cwd: process.cwd() });
    const remoteBranches = rawRemote.split('\n').map(b => b.trim().replace(/^origin\//, '')).filter(Boolean);

    let currentBranch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8', cwd: process.cwd() }).trim();

    for (const branch of localBranches) {
      if (protectedBranches.includes(branch)) continue;
      // Se il branch locale non è presente nei rami remoti tracciati su origin
      if (!remoteBranches.includes(branch)) {
        console.log(`🧹 Auto-bonifica: Rilevato ramo locale orfano/fossile [${branch}] non presente su origin.`);
        // Se ci troviamo attualmente su questo ramo, ci spostiamo preventivamente su staging
        if (currentBranch === branch) {
          console.log(`↩️ Spostamento automatico di sicurezza su [staging]...`);
          execSync('git checkout staging', { stdio: 'inherit', cwd: process.cwd() });
          currentBranch = 'staging';
        }
        try {
          execSync(`git branch -D "${branch}"`, { stdio: 'inherit', cwd: process.cwd() });
          console.log(`✅ Ramo locale orfano [${branch}] rimosso con successo.`);
        } catch (e) {
          console.warn(`⚠️ Impossibile eliminare automaticamente il ramo [${branch}]:`, e.message);
        }
      }
    }
  } catch (err) {
    console.warn('⚠️ Avviso durante auto-bonifica branch locali:', err.message);
  }
}

export function syncPullVault() {
  console.log('🔄 Sincronizzazione postazione con GitHub Origin (VAULT-PROJECT)...');
  try {
    console.log('🧹 1. Pulizia rami remoti eliminati (git fetch --all --prune)...');
    execSync('git fetch --all --prune', { stdio: 'inherit', cwd: process.cwd() });

    console.log('🧼 2. Auto-bonifica dei branch locali orfani/fossili...');
    cleanOrphanLocalBranches();

    let currentBranch = execSync('git rev-parse --abbrev-ref HEAD', { encoding: 'utf8', cwd: process.cwd() }).trim();
    if (currentBranch !== 'staging' && currentBranch !== 'main') {
      const rawRemote = execSync('git branch -r --format="%(refname:short)"', { encoding: 'utf8', cwd: process.cwd() });
      const remoteBranches = rawRemote.split('\n').map(b => b.trim().replace(/^origin\//, ''));
      if (!remoteBranches.includes(currentBranch)) {
        console.log(`↩️ Ramo corrente non presente su origin. Spostamento automatico su [staging]...`);
        execSync('git checkout staging', { stdio: 'inherit', cwd: process.cwd() });
        currentBranch = 'staging';
      }
    }

    console.log(`📥 3. Aggiornamento branch locale [${currentBranch}]...`);
    execSync(`git pull origin ${currentBranch}`, { stdio: 'inherit', cwd: process.cwd() });
  } catch (err) {
    console.warn('⚠️ Avviso durante sincronizzazione git:', err.message);
  }

  console.log('🔓 4. Decifratura Vault e allineamento file .env...');
  decryptVault();
}

export function syncDependencies() {
  const pkgPath = path.resolve(process.cwd(), 'package.json');
  if (!fs.existsSync(pkgPath)) return false;

  try {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    const missing = [];

    for (const dep of Object.keys(allDeps)) {
      const depFolder = path.resolve(process.cwd(), 'node_modules', ...dep.split('/'));
      if (!fs.existsSync(depFolder)) {
        missing.push(dep);
      }
    }

    if (missing.length > 0) {
      console.log(`📦 Rilevati pacchetti mancanti in node_modules: ${missing.join(', ')}`);
      console.log(`⏳ Esecuzione automatica di 'npm install' per allineamento dipendenze...`);
      execSync('npm install', { stdio: 'inherit', cwd: process.cwd() });
      console.log(`✅ Dipendenze npm installate e allineate con successo.`);
      return true;
    } else {
      console.log(`✅ Dipendenze npm verificate: tutte le librerie di package.json sono già presenti.`);
      return true;
    }
  } catch (err) {
    console.warn(`⚠️ Avviso durante la sincronizzazione delle dipendenze:`, err.message);
    return false;
  }
}

function syncEnvFromReport(reportText) {
  // Extract values from markdown code blocks or text
  const extract = (pattern) => {
    const match = reportText.match(pattern);
    return match ? match[1].trim() : '';
  };

  const supabaseUrl = extract(/\*\*Project URL:\*\*\s*`([^`]+)`/) || 'https://gjqevgkbjkharczhikcl.supabase.co';
  const supabaseAnonKey = extract(/\*\*Anon \(Public\) Key:\*\*\s*`([^`]+)`/);
  const supabaseServiceKey = extract(/\*\*Service Role Key \(Bypass RLS\):\*\*\s*`([^`]+)`/);

  const stripePublishable = extract(/\*\*Stripe Publishable Key \(TEST\):\*\*\s*`([^`]+)`/);
  const stripeSecret = extract(/\*\*Stripe Secret Key \(TEST\):\*\*\s*`([^`]+)`/);
  const stripeWebhookSecret = extract(/\*\*Stripe Webhook Secret:\*\*\s*`([^`]+)`/);

  const octorateStructureId = extract(/\*\*Structure \(Hotel\) ID:\*\*\s*`([^`]+)`/) || '366879';
  const octorateChannelId = extract(/\*\*Direct Booking Channel ID:\*\*\s*`([^`]+)`/) || '233';
  const octorateClientId = extract(/\*\*Client ID:\*\*\s*`([^`]+)`/);
  const octorateClientSecret = extract(/\*\*Client Secret Key:\*\*\s*`([^`]+)`/);
  const octorateRedirectUri = extract(/\*\*OAuth Redirect URI:\*\*\s*`([^`]+)`/) || 'https://localhost/';
  const octorateAccessToken = extract(/\*\*OAuth Access Token \(Singleton in DB\):\*\*\s*`([^`]+)`/);
  const octorateRefreshToken = extract(/\*\*OAuth Refresh Token \(Singleton in DB\):\*\*\s*`([^`]+)`/);

  const telegramBotToken = extract(/\*\*Bot Token:\*\*\s*`([^`]+)`/);
  const telegramChatId = extract(/\*\*Chat \(Group\) ID:\*\*\s*`([^`]+)`/);

  const telegramVillageBotToken = extract(/\*\*Village Bot Token:\*\*\s*`([^`]+)`/);
  const telegramVillageChatId = extract(/\*\*Village Chat ID:\*\*\s*`([^`]+)`/);

  // SMTP Village
  const villageSmtpMatch = reportText.match(/###\s*5\.1\.\s*Villaggio[\s\S]*?\*\*SMTP User:\*\*\s*`([^`]+)`[\s\S]*?\*\*SMTP App Password \(Gmail\):\*\*\s*`([^`]+)`/i);
  const smtpHost = 'smtp.gmail.com';
  const smtpPort = '465';
  const smtpUser = villageSmtpMatch ? villageSmtpMatch[1].trim() : (extract(/\*\*SMTP User:\*\*\s*`([^`]+)`/));
  const smtpPass = villageSmtpMatch ? villageSmtpMatch[2].trim() : (extract(/\*\*SMTP App Password \(Gmail\):\*\*\s*`([^`]+)`/));

  // SMTP Pizza Delivery
  const pizzaSmtpMatch = reportText.match(/###\s*5\.2\.\s*Pizzeria[\s\S]*?\*\*SMTP User:\*\*\s*`([^`]+)`[\s\S]*?\*\*SMTP App Password \(Gmail\):\*\*\s*`([^`]+)`/i);
  const pizzaSmtpHost = 'smtp.gmail.com';
  const pizzaSmtpPort = '465';
  const pizzaSmtpUser = pizzaSmtpMatch ? pizzaSmtpMatch[1].trim() : '';
  const pizzaSmtpPass = pizzaSmtpMatch ? pizzaSmtpMatch[2].trim() : '';

  const googleMapsKey = extract(/\*\*Google Maps API Key:\*\*\s*`([^`]+)`/);

  // Omise
  const omisePublicKey = extract(/\*\*Public Key \(Client Omise\.js\):\*\*\s*`([^`]+)`/);
  const omiseSecretKey = extract(/\*\*Secret Key \(Serverless \/ Webhook verification\):\*\*\s*`([^`]+)`/);

  // Ksher
  const ksherAppId = extract(/\*\*App ID \/ Merchant ID:\*\*\s*`([^`]*)`/);
  const ksherPrivateKeyMatch = reportText.match(/```text\s*\n([\s\S]*?-----END RSA PRIVATE KEY-----)\s*\n```/);
  let ksherPrivateKey = '';
  if (ksherPrivateKeyMatch) {
    ksherPrivateKey = ksherPrivateKeyMatch[1].trim().replace(/\r\n/g, '\n').replace(/\n/g, '\\n');
  }

  // DeepSeek AI API
  const deepseekApiKey = extract(/DEEPSEEK_API_KEY:\s*([^\s\n\r]+)/) || extract(/\*\*DeepSeek API Key:\*\*\s*`([^`]+)`/);

  // TikTok Content Posting API v2
  const tiktokClientKey = extract(/\*\*TikTok Client Key:\*\*\s*([^]+)/);
  const tiktokClientSecret = extract(/\*\*TikTok Client Secret:\*\*\s*([^]+)/);
  const tiktokRedirectUri = extract(/\*\*TikTok Redirect URI:\*\*\s*([^]+)/) || 'https://flowerpowerpizza.com/api/social-callback';

  // Loyverse POS API (preserve existing .env.local value if not yet added to Vault markdown)
  let existingLoyverseToken = '';
  if (fs.existsSync(ENV_LOCAL_PATH)) {
    const existingLocal = fs.readFileSync(ENV_LOCAL_PATH, 'utf8');
    const lvMatch = existingLocal.match(/^LOYVERSE_API_TOKEN=(.*)$/m);
    if (lvMatch) {
      const candidate = lvMatch[1].trim().replace(/^["']|["']$/g, '');
      if (/^[A-Za-z0-9_-]{16,}$/.test(candidate)) existingLoyverseToken = candidate;
    }
  }
  const loyverseApiToken =
    extract(/\*\*LOYVERSE_API_TOKEN\s*:?\*\*\s*[:=]?\s*`?([A-Za-z0-9_-]{16,})`?/) ||
    extract(/LOYVERSE_API_TOKEN\s*[:=]\s*`?([A-Za-z0-9_-]{16,})`?/) ||
    existingLoyverseToken ||
    '';

  // Pizzeria Gmail Bridge (Google Apps Script for K-Shop, LINE MAN, ShopeeFood)
  const readExistingEnvVal = (keyName) => {
    if (!fs.existsSync(ENV_LOCAL_PATH)) return '';
    const existingLocal = fs.readFileSync(ENV_LOCAL_PATH, 'utf8');
    const m = existingLocal.match(new RegExp(`^${keyName}=(.*)$`, 'm'));
    return m ? m[1].trim().replace(/^["']|["']$/g, '') : '';
  };
  const existingBridgeUrl = readExistingEnvVal('PIZZERIA_GMAIL_BRIDGE_URL');
  const existingBridgeSecret = readExistingEnvVal('PIZZERIA_GMAIL_BRIDGE_SECRET');
  const pizzeriaGmailBridgeUrl =
    extract(/\*\*PIZZERIA_GMAIL_BRIDGE_URL\s*:?\*\*\s*[:=]?\s*`?(https:\/\/[^\s`]+)`?/) ||
    extract(/PIZZERIA_GMAIL_BRIDGE_URL\s*[:=]\s*`?(https:\/\/[^\s`]+)`?/) ||
    (existingBridgeUrl.startsWith('https://') ? existingBridgeUrl : '') ||
    '';
  const pizzeriaGmailBridgeSecret =
    extract(/\*\*PIZZERIA_GMAIL_BRIDGE_SECRET\s*:?\*\*\s*[:=]?\s*`?([A-Za-z0-9_-]{8,})`?/) ||
    extract(/PIZZERIA_GMAIL_BRIDGE_SECRET\s*[:=]\s*`?([A-Za-z0-9_-]{8,})`?/) ||
    (/^[A-Za-z0-9_-]{8,}$/.test(existingBridgeSecret) ? existingBridgeSecret : '') ||
    '';

  // Optional separate KBank Gmail Bridge (e.g. deployed on redflowerpower@gmail.com)
  const existingKbankBridgeUrl = readExistingEnvVal('KBANK_GMAIL_BRIDGE_URL');
  const existingKbankBridgeSecret = readExistingEnvVal('KBANK_GMAIL_BRIDGE_SECRET');
  const kbankGmailBridgeUrl =
    extract(/\*\*KBANK_GMAIL_BRIDGE_URL\s*:?\*\*\s*[:=]?\s*`?(https:\/\/[^\s`]+)`?/) ||
    extract(/KBANK_GMAIL_BRIDGE_URL\s*[:=]\s*`?(https:\/\/[^\s`]+)`?/) ||
    (existingKbankBridgeUrl.startsWith('https://') ? existingKbankBridgeUrl : '') ||
    '';
  const kbankGmailBridgeSecret =
    extract(/\*\*KBANK_GMAIL_BRIDGE_SECRET\s*:?\*\*\s*[:=]?\s*`?([A-Za-z0-9_-]{8,})`?/) ||
    extract(/KBANK_GMAIL_BRIDGE_SECRET\s*[:=]\s*`?([A-Za-z0-9_-]{8,})`?/) ||
    (/^[A-Za-z0-9_-]{8,}$/.test(existingKbankBridgeSecret) ? existingKbankBridgeSecret : '') ||
    '';

  // Local PDF unlock passwords (Pon / Gmail Bridge) — preserved from .env/.env.local or Vault
  const existingKbankPdfPassword = readExistingEnvVal('KBANK_PDF_PASSWORD');
  const existingKshopPdfPassword = readExistingEnvVal('KSHOP_PDF_PASSWORD');
  const kbankPdfPassword =
    extract(/\*\*KBANK_PDF_PASSWORD\s*:?\*\*\s*[:=]?\s*`?([^\s`]+)`?/) ||
    extract(/KBANK_PDF_PASSWORD\s*[:=]\s*`?([^\s`]+)`?/) ||
    existingKbankPdfPassword ||
    '';
  const kshopPdfPassword =
    extract(/\*\*KSHOP_PDF_PASSWORD\s*:?\*\*\s*[:=]?\s*`?([^\s`]+)`?/) ||
    extract(/KSHOP_PDF_PASSWORD\s*[:=]\s*`?([^\s`]+)`?/) ||
    existingKshopPdfPassword ||
    '';

  const masterVaultKey = getMasterKey();

  const envLines = [
    `MASTER_VAULT_KEY=${masterVaultKey}`,
    `VITE_SUPABASE_URL=${supabaseUrl}`,
    `VITE_SUPABASE_ANON_KEY=${supabaseAnonKey}`,
    `SUPABASE_URL=${supabaseUrl}`,
    `SUPABASE_SERVICE_ROLE_KEY=${supabaseServiceKey}`,
    ``,
    `# DeepSeek AI API`,
    `DEEPSEEK_API_KEY=${deepseekApiKey}`,
    `VITE_DEEPSEEK_API_KEY=${deepseekApiKey}`,
    ``,
    `# Octorate Channel Manager - OAuth Credentials`,
    `VITE_OCTORATE_STRUCTURE_ID=${octorateStructureId}`,
    `VITE_OCTORATE_CHANNEL_ID=${octorateChannelId}`,
    `VITE_OCTORATE_CLIENT_ID=${octorateClientId}`,
    `OCTORATE_SECRET_KEY=${octorateClientSecret}`,
    `VITE_OCTORATE_SECRET_KEY=${octorateClientSecret}`,
    `VITE_OCTORATE_REDIRECT_URI=${octorateRedirectUri}`,
    `OCTORATE_ACCESS_TOKEN=${octorateAccessToken}`,
    `OCTORATE_REFRESH_TOKEN=${octorateRefreshToken}`,
    ``,
    `# Stripe Keys`,
    `STRIPE_TARGET=TEST`,
    `VITE_STRIPE_PUBLISHABLE_KEY=${stripePublishable}`,
    `STRIPE_SECRET_KEY=${stripeSecret}`,
    `STRIPE_SECRET_KEY_TEST=${stripeSecret}`,
    `STRIPE_WEBHOOK_SECRET=${stripeWebhookSecret}`,
    ``,
    `# Telegram Bot - Pizza (Ranong)`,
    `TELEGRAM_BOT_TOKEN=${telegramBotToken}`,
    `TELEGRAM_CHAT_ID=${telegramChatId}`,
    ``,
    `# Telegram Bot - Village (Koh Phayam)`,
    `TELEGRAM_VILLAGE_BOT_TOKEN=${telegramVillageBotToken}`,
    `TELEGRAM_VILLAGE_CHAT_ID=${telegramVillageChatId}`,
    ``,
    `# Gmail SMTP - Village (Koh Phayam)`,
    `SMTP_HOST=${smtpHost}`,
    `SMTP_PORT=${smtpPort}`,
    `SMTP_USER=${smtpUser}`,
    `SMTP_PASS=${smtpPass}`,
    ``,
    `# Gmail SMTP - Pizza Delivery (Ranong)`,
    `PIZZA_SMTP_HOST=${pizzaSmtpHost}`,
    `PIZZA_SMTP_PORT=${pizzaSmtpPort}`,
    `PIZZA_SMTP_USER=${pizzaSmtpUser}`,
    `PIZZA_SMTP_PASS=${pizzaSmtpPass}`,
    ``,
    `# Google Maps`,
    `VITE_GOOGLE_MAPS_API_KEY=${googleMapsKey}`,
    ``,
    `# Omise / Opn Payments (Pizza Delivery /pizza)`,
    `OMISE_PUBLIC_KEY=${omisePublicKey}`,
    `VITE_OMISE_PUBLIC_KEY=${omisePublicKey}`,
    `OMISE_SECRET_KEY=${omiseSecretKey}`,
    ``,
    `# Ksher Payment Gateway (Thailand)`,
    `KSHER_APP_ID=${ksherAppId}`,
    `KSHER_PRIVATE_KEY="${ksherPrivateKey}"`,
    ``,
    `# Meta Graph API (Facebook & Instagram Social Publisher)`,
    `META_APP_ID=2221982939199938`,
    `META_PIZZA_PAGE_ID=410856732111386`,
    `META_PIZZA_IG_ID=17841468753633265`,
    `META_PIZZA_PAGE_TOKEN=${(reportText.match(/###\s*8\.1\.\s*Pizzeria[\s\S]*?\*\*Page Access Token:\*\*\s*`([^`]+)`/i) || [])[1]?.trim() || ''}`,
    `META_VILLAGE_PAGE_ID=106883044573670`,
    `META_VILLAGE_IG_ID=17841404137072110`,
    `META_VILLAGE_PAGE_TOKEN=${(reportText.match(/###\s*8\.2\.\s*Villaggio[\s\S]*?\*\*Page Access Token:\*\*\s*`([^`]+)`/i) || [])[1]?.trim() || ''}`,
    ``,
    `# Google Gemini Vision (Social Media Studio & Vision OCR)`,
    `GEMINI_API_KEY=${extract(/\*\*Gemini API Key:\*\*\s*`([^`]+)`/) || extract(/GEMINI_API_KEY:\s*([^\s\n\r]+)/) || ''}`,
    `VITE_GEMINI_API_KEY=${extract(/\*\*Gemini API Key:\*\*\s*`([^`]+)`/) || extract(/GEMINI_API_KEY:\s*([^\s\n\r]+)/) || ''}`,
    ``,
    `# Neon PostgreSQL (Social Media Studio Isolato)`,
    `NEON_DATABASE_URL=${extract(/\*\*NEON_DATABASE_URL:\*\*\s*`?([^\`\r\n]+)`?/) || ''}`,
    ``,
    `# Supabase Management Token`,
    `SUPABASE_MANAGEMENT_TOKEN=${extract(/\*\*SUPABASE_MANAGEMENT_TOKEN:\*\*\s*`?([^\`\r\n]+)`?/) || ''}`,
    ``,
    `# TikTok Content Posting API v2`,
    `TIKTOK_CLIENT_KEY=${extract(/\*\*TikTok Client Key:\*\*\s*`([^`]+)`/) || ''}`,
    `TIKTOK_CLIENT_SECRET=${extract(/\*\*TikTok Client Secret:\*\*\s*`([^`]+)`/) || ''}`,
    `TIKTOK_REDIRECT_URI=${extract(/\*\*TikTok Redirect URI:\*\*\s*`([^`]+)`/) || 'https://flowerpowerpizza.com/api/social-callback'}`,
    `VITE_TIKTOK_CLIENT_KEY=${extract(/\*\*TikTok Client Key:\*\*\s*`([^`]+)`/) || ''}`,
    ``,
    `# Loyverse POS API (Local Accounting)`,
    `LOYVERSE_API_TOKEN=${loyverseApiToken}`,
    ``,
    `# Pizzeria Gmail Bridge (K-Shop, LINE MAN, ShopeeFood)`,
    `PIZZERIA_GMAIL_BRIDGE_URL=${pizzeriaGmailBridgeUrl}`,
    `PIZZERIA_GMAIL_BRIDGE_SECRET=${pizzeriaGmailBridgeSecret}`,
    ``,
    `# Optional KBank Gmail Bridge (FPP & FPV E-Statements on redflowerpower@gmail.com)`,
    `KBANK_GMAIL_BRIDGE_URL=${kbankGmailBridgeUrl}`,
    `KBANK_GMAIL_BRIDGE_SECRET=${kbankGmailBridgeSecret}`,
    ``,
    `# Password PDF Contabilità (Pon / Gmail Bridge)`,
    `KBANK_PDF_PASSWORD=${kbankPdfPassword}`,
    `KSHOP_PDF_PASSWORD=${kshopPdfPassword}`
  ].join('\n');

  fs.writeFileSync(ENV_PATH, envLines, 'utf8');
  console.log(`✅ File .env generato/sincronizzato con successo.`);

  // Write .env.local
  const envLocalContent = `# Created by Vercel CLI & Vault-Sync
INTERNAL_API_SECRET=""
NX_DAEMON="false"
TURBO_CACHE="remote:rw"
TURBO_DOWNLOAD_LOCAL_ENABLED="true"
TURBO_REMOTE_ONLY="true"
TURBO_RUN_SUMMARY="true"

${envLines}
`;
  fs.writeFileSync(ENV_LOCAL_PATH, envLocalContent, 'utf8');
  console.log(`✅ File .env.local generato/sincronizzato con successo.`);
}

// Command execution if called directly
const mode = process.argv[2];
if (mode === 'encrypt' || mode === 'lock') {
  encryptVault();
} else if (mode === 'decrypt' || mode === 'unlock') {
  decryptVault();
} else if (mode === 'sync' || mode === 'pull' || mode === 'project') {
  syncPullVault();
} else if (mode === 'deps') {
  syncDependencies();
} else if (mode) {
  console.log(`Uso: node scratch/vault-sync.mjs [lock|unlock|encrypt|decrypt|sync|pull|project|deps]`);
}
