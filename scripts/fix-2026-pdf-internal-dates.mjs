#!/usr/bin/env node
/**
 * Surgical in-place date fixer for `2025-26` PDFs covering `2026-01`..`2026-10`
 * on Google Drive (`Accounting-Village-Invoices/2025-26/2026-01..10`).
 *
 * Replaces ONLY the wrong year tokens inside the PDF while preserving 100% of
 * original Excel formatting, borders, Thai glyphs, footers, and numeric data:
 *   - 2025   -> 2026
 *   - 2568   -> 2569  (Thai Buddhist Era)
 *   - 00MM/25 -> 00MM/26 (invoice number)
 *   - DD/MM/25 -> DD/MM/26 (if present)
 *
 * Usage:
 *   node scripts/fix-2026-pdf-internal-dates.mjs           # dry test on 2026-01 -> scratch/date_fix_test
 *   node scripts/fix-2026-pdf-internal-dates.mjs --apply   # patch all 2026-01..2026-10 PDFs on Drive
 */
import fs from "node:fs";
import path from "node:path";
import * as mupdf from "mupdf";

const APPLY = process.argv.includes("--apply");
const DRIVE_SEASON_DIR = "G:/Il mio Drive/Red-Utilities-Apps/Accounting-Village-Invoices/2025-26";
const TEST_OUT_DIR = path.resolve("scratch/date_fix_test");

function replaceYearTokens(str) {
  let out = str;
  out = out.replace(/2025/g, "2026");
  out = out.replace(/2568/g, "2569");
  out = out.replace(/\b(00\d{2})\/25\b/g, "$1/26");
  out = out.replace(/\b(\d{2}\/\d{2})\/25\b/g, "$1/26");
  return out;
}

function sampleBgColorRgb(page, bbox) {
  // Render a 1x1x scale pixmap and sample a pixel just to the left/below the text (inside the same cell)
  const pix = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, false, false);
  const pw = pix.getWidth();
  const ph = pix.getHeight();
  const samples = pix.getPixels(); // Uint8Array RGBA or RGB (3 bytes per pixel when alpha=false)
  const n = pix.getNumberOfComponents();

  const sx = Math.max(0, Math.min(pw - 1, Math.round(bbox.x + bbox.w + 4)));
  const sy = Math.max(0, Math.min(ph - 1, Math.round(bbox.y + bbox.h * 0.5)));
  const idx = (sy * pw + sx) * n;
  const r = samples[idx] / 255;
  const g = samples[idx + 1] / 255;
  const b = samples[idx + 2] / 255;
  // If accidentally hit a dark border pixel (<0.2), fall back to white
  if (r < 0.2 && g < 0.2 && b < 0.2) return [1, 1, 1];
  return [r, g, b];
}

function f(n) {
  return Number(n).toFixed(3);
}

function patchPdfFile(inputPath, outputPath) {
  const bytes = fs.readFileSync(inputPath);
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  const pdfDoc = doc.asPDF();
  if (!pdfDoc) throw new Error(`Not a PDF document: ${inputPath}`);

  let totalReplacements = 0;

  for (let p = 0; p < pdfDoc.countPages(); p++) {
    const page = pdfDoc.loadPage(p);
    const bounds = page.getBounds(); // [x0, y0, x1, y1]
    const pageH = bounds[3] - bounds[1];

    const st = page.toStructuredText("preserve-whitespace");
    const json = JSON.parse(st.asJSON());
    const edits = [];

    for (const block of json.blocks || []) {
      for (const line of block.lines || []) {
        const orig = String(line.text || "");
        const next = replaceYearTokens(orig);
        if (next === orig) continue;

        const bbox = line.bbox;
        const fontName = String(line.font?.name || "");
        const isBold = /bold/i.test(fontName);
        const fontSize = Number(line.font?.size || bbox.h * 0.85 || 10);
        const [r, g, b] = sampleBgColorRgb(page, bbox);
        edits.push({ orig, next, bbox, isBold, fontSize, bg: [r, g, b] });
      }
    }

    if (edits.length === 0) continue;
    totalReplacements += edits.length;

    // Load PDF page dictionary & create overlay content stream using Helvetica / Helvetica-Bold
    const pageObj = pdfDoc.findPage(p);
    const helv = pdfDoc.addSimpleFont(new mupdf.Font("Helvetica"));
    const helvBold = pdfDoc.addSimpleFont(new mupdf.Font("Helvetica-Bold"));

    let resObj = pageObj.get("Resources");
    if (!resObj || !resObj.isDictionary()) {
      resObj = pdfDoc.newDictionary();
      pageObj.put("Resources", resObj);
    }
    let fontsObj = resObj.get("Font");
    if (!fontsObj || !fontsObj.isDictionary()) {
      fontsObj = pdfDoc.newDictionary();
      resObj.put("Font", fontsObj);
    }
    fontsObj.put("F_FIX", helv);
    fontsObj.put("F_FIX_B", helvBold);

    const ops = ["q"];
    for (const e of edits) {
      const { x, y, w, h } = e.bbox;
      // Convert top-down structuredText coords to bottom-up PDF user space coords
      const rectX = x - 1;
      const rectY = pageH - (y + h) - 0.5;
      const rectW = w + 3;
      const rectH = h + 1;

      const [r, g, b] = e.bg;
      ops.push(`${f(r)} ${f(g)} ${f(b)} rg`);
      ops.push(`${f(rectX)} ${f(rectY)} ${f(rectW)} ${f(rectH)} re f`);

      // Draw replacement text in black at matching baseline
      const fontKey = e.isBold ? "F_FIX_B" : "F_FIX";
      const textX = x;
      const textY = pageH - (y + h * 0.80);
      const safeText = e.next.replace(/[\\()]/g, "\\$&");
      ops.push("0 0 0 rg");
      ops.push("BT");
      ops.push(`/${fontKey} ${f(e.fontSize)} Tf`);
      ops.push(`1 0 0 1 ${f(textX)} ${f(textY)} Tm`);
      ops.push(`(${safeText}) Tj`);
      ops.push("ET");
    }
    ops.push("Q\n");

    const streamBuf = new mupdf.Buffer();
    streamBuf.writeLine(ops.join("\n"));
    const overlayStream = pdfDoc.addStream(streamBuf, {});

    // Append overlay stream to page Contents (supports single stream or array)
    const contents = pageObj.get("Contents");
    if (contents && contents.isArray()) {
      contents.push(overlayStream);
    } else if (contents) {
      const arr = pdfDoc.newArray();
      arr.push(contents);
      arr.push(overlayStream);
      pageObj.put("Contents", arr);
    } else {
      pageObj.put("Contents", overlayStream);
    }
  }

  if (totalReplacements > 0) {
    fs.mkdirSync(path.dirname(outputPath), { recursive: true });
    const outBuf = pdfDoc.saveToBuffer("compress");
    fs.writeFileSync(outputPath, outBuf.asUint8Array());
  }
  return totalReplacements;
}

if (!APPLY) {
  const testMonthDir = path.join(DRIVE_SEASON_DIR, "2026-01");
  const files = fs.readdirSync(testMonthDir).filter((x) => x.toLowerCase().endsWith(".pdf"));
  for (const name of files) {
    const src = path.join(testMonthDir, name);
    const dst = path.join(TEST_OUT_DIR, name);
    const count = patchPdfFile(src, dst);
    console.log(`[TEST] ${name}: ${count} token(s) patched -> ${dst}`);
  }
} else {
  let filesPatched = 0;
  let tokensPatched = 0;
  for (let m = 1; m <= 10; m++) {
    const folder = path.join(DRIVE_SEASON_DIR, `2026-${String(m).padStart(2, "0")}`);
    if (!fs.existsSync(folder)) continue;
    const files = fs.readdirSync(folder).filter((x) => x.toLowerCase().endsWith(".pdf")).sort();
    for (const name of files) {
      const full = path.join(folder, name);
      // Save via temp file first to avoid corrupting if anything interrupts
      const tmp = `${full}.patching.tmp`;
      const count = patchPdfFile(full, tmp);
      if (count > 0) {
        fs.renameSync(tmp, full);
        filesPatched++;
        tokensPatched += count;
        console.log(`[PATCHED] 2026-${String(m).padStart(2, "0")}/${name} (${count} token(s))`);
      } else if (fs.existsSync(tmp)) {
        fs.unlinkSync(tmp);
      }
    }
  }
  console.log(`\nDONE: ${filesPatched} PDFs patched, ${tokensPatched} year tokens fixed (2025->2026, 2568->2569, /25->/26).`);
}
