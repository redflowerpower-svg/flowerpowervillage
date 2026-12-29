#!/usr/bin/env node
import fs from 'fs';
import path from 'path';

const ROOT = process.cwd();
const MARKETING_SRC_DIR = path.join(ROOT, 'src', 'marketing');
const SRC_DIR = path.join(ROOT, 'src');
const BACKEND_FILES = [
  path.join(ROOT, 'api', '_handlers', 'marketing-api.ts'),
  path.join(ROOT, 'api', '_handlers', 'marketing-attribution.ts'),
];

const ALLOWED_EXTERNAL_IMPORTS = new Set([
  path.resolve(ROOT, 'src', 'lib', 'supabase'),
  path.resolve(ROOT, 'src', 'admin', 'common', 'AdminAuth'),
  path.resolve(ROOT, 'src', 'pizza', 'utils', 'geofence'),
]);

const CODE_EXT_RE = /\.(ts|tsx|js|jsx|mjs|cjs)$/;
const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

function walkFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full));
    } else if (CODE_EXT_RE.test(entry.name)) {
      results.push(full);
    }
  }
  return results;
}

function extractSpecifiers(content) {
  const found = [];
  IMPORT_RE.lastIndex = 0;
  let match;
  while ((match = IMPORT_RE.exec(content)) !== null) {
    const spec = match[1] || match[2];
    if (spec) {
      const line = content.slice(0, match.index).split(/\r?\n/).length;
      found.push({ spec, line });
    }
  }
  return found;
}

function stripExtension(p) {
  return p.replace(/\.(ts|tsx|js|jsx|mjs|cjs)$/, '');
}

const violations = [];
let scannedFiles = 0;

// 1. Check src/marketing/**/* does not import outside allowed read-only bridges
const marketingFiles = walkFiles(MARKETING_SRC_DIR);
for (const file of marketingFiles) {
  scannedFiles += 1;
  const content = fs.readFileSync(file, 'utf8');
  const relFile = path.relative(ROOT, file).replace(/\\/g, '/');
  for (const { spec, line } of extractSpecifiers(content)) {
    if (!spec.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(file), spec);
    if (resolved.startsWith(MARKETING_SRC_DIR + path.sep) || resolved === MARKETING_SRC_DIR) {
      continue;
    }
    const normalized = stripExtension(resolved);
    if (!ALLOWED_EXTERNAL_IMPORTS.has(normalized)) {
      violations.push({
        rule: 'frontend-outbound',
        file: relFile,
        line,
        spec,
        message: 'Import esterno non autorizzato dal reparto /marketing',
      });
    }
  }
}

// 2. Check api/_handlers/marketing-*.ts have ZERO relative imports to other handlers/helpers
for (const file of BACKEND_FILES) {
  if (!fs.existsSync(file)) continue;
  scannedFiles += 1;
  const content = fs.readFileSync(file, 'utf8');
  const relFile = path.relative(ROOT, file).replace(/\\/g, '/');
  for (const { spec, line } of extractSpecifiers(content)) {
    if (spec.startsWith('.')) {
      violations.push({
        rule: 'backend-outbound',
        file: relFile,
        line,
        spec,
        message: 'Gli handler marketing devono avere ZERO import relativi verso altri handler/helper',
      });
    }
  }
}

// 3. Check no other file in src/ (except src/App.tsx) imports from src/marketing/
const allSrcFiles = walkFiles(SRC_DIR);
const appTsxPath = path.resolve(ROOT, 'src', 'App.tsx');
for (const file of allSrcFiles) {
  const absFile = path.resolve(file);
  if (absFile.startsWith(MARKETING_SRC_DIR + path.sep) || absFile === appTsxPath) {
    continue;
  }
  scannedFiles += 1;
  const content = fs.readFileSync(file, 'utf8');
  const relFile = path.relative(ROOT, file).replace(/\\/g, '/');
  for (const { spec, line } of extractSpecifiers(content)) {
    if (!spec.startsWith('.')) continue;
    const resolved = path.resolve(path.dirname(file), spec);
    if (resolved.startsWith(MARKETING_SRC_DIR + path.sep) || resolved === MARKETING_SRC_DIR) {
      violations.push({
        rule: 'frontend-inbound',
        file: relFile,
        line,
        spec,
        message: 'File esterno importa direttamente da src/marketing/ (consentito solo lazy-load in src/App.tsx)',
      });
    }
  }
}

if (violations.length > 0) {
  console.error('❌ [MARKETING ISOLATION CHECK] VIOLAZIONI RILEVATE:');
  for (const v of violations) {
    console.error(`  - [${v.rule}] ${v.file}:${v.line} -> "${v.spec}" (${v.message})`);
  }
  process.exit(1);
}

console.log(
  `✅ [MARKETING ISOLATION CHECK] OK! ${scannedFiles} file controllati: reparto /marketing 100% stagno (0 contaminazioni).`
);
console.log(
  '   Ponti sola-lettura ammessi: lib/supabase, admin/common/AdminAuth, pizza/utils/geofence.'
);
console.log('   Entry point ammesso: src/App.tsx (lazy-load).');
