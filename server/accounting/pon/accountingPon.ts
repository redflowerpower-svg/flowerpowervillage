import fs from "fs";
import path from "path";
import { getAccountingEnv } from "../envLoader";
import { resolveDriveSubpath } from "../drive/resolveDriveRoot";
import {
  formatEnglishMonthYear,
  getArchiveBaseName,
  resolveArchivePeriodFolder,
} from "../drive/archiveOutput";

export type PonUploadSlot = "fpp_bank" | "fpv_bank" | "ksher" | "kpsr";
export type PonTicketSlot = "village_tickets" | "pizza_tickets";
export type PonSlotId = PonUploadSlot | PonTicketSlot;

export interface PonTicketFileStatus {
  fileName: string;
  ponFileName: string;
  existsInSource: boolean;
  existsInPon: boolean;
  needsRename?: boolean;
  sourceSize?: number;
  ponSize?: number;
}

export interface PonSlotStatus {
  id: PonSlotId;
  label: string;
  description: string;
  kind: "upload" | "sync";
  ready: boolean;
  filesInPon: string[];
  targetFileName?: string;
  needsRename?: boolean;
  passwordProtected?: boolean;
  expectedPattern?: string;
  sourceSyncFileName?: string;
  sourceSyncExists?: boolean;
  ticketFiles?: PonTicketFileStatus[];
}

export interface PonMonthStatus {
  year: number;
  month: number;
  period: string;
  ponFolderName: string;
  ponPeriodFolder: string;
  driveMounted: boolean;
  folderExists: boolean;
  completedCount: number;
  totalCount: number;
  allReady: boolean;
  hasLegacyNames: boolean;
  slots: PonSlotStatus[];
  otherFilesInPon: string[];
}

const MONTH_ABBR_EN = [
  "JAN",
  "FEB",
  "MAR",
  "APR",
  "MAY",
  "JUN",
  "JUL",
  "AUG",
  "SEP",
  "OCT",
  "NOV",
  "DEC",
];

export function formatPonFolderName(year: number, month: number): string {
  const mm = String(month).padStart(2, "0");
  const abbr = MONTH_ABBR_EN[month - 1] || "JAN";
  return `${year} ${mm} ${abbr}`;
}

export function getPonTargetFileName(slot: PonUploadSlot, year: number, month: number): string {
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const monthEn = formatEnglishMonthYear(period);

  switch (slot) {
    case "fpp_bank":
      return `01 - Bank Statement KBank - Flower Power Pizza ${monthEn}.pdf`;
    case "fpv_bank":
      return `02 - Bank Statement KBank - Flower Power Village ${monthEn}.pdf`;
    case "ksher":
      return `03 - Ksher Online Payments - ONLY PON ${monthEn}.pdf`;
    case "kpsr":
      return `04 - Kshop QR Payments - Flower Power Pizza ${monthEn}.pdf`;
  }
}

function getPonTicketMappings(
  app: "village" | "pizza",
  period: string
): Array<{ sourceFileName: string; ponFileName: string }> {
  const baseName = getArchiveBaseName(app, period);
  const monthEn = formatEnglishMonthYear(period);

  if (app === "village") {
    return [
      {
        sourceFileName: `${baseName} - Summary.pdf`,
        ponFileName: `05 - Summary - Flower Power Village ${monthEn}.pdf`,
      },
      {
        sourceFileName: `${baseName}.pdf`,
        ponFileName: `06 - Tickets - Flower Power Village ${monthEn}.pdf`,
      },
    ];
  }

  return [
    {
      sourceFileName: `${baseName} - Summary.pdf`,
      ponFileName: `07 - Summary - Flower Power Pizza ${monthEn}.pdf`,
    },
    {
      sourceFileName: `${baseName}.pdf`,
      ponFileName: `08 - Tickets - Flower Power Pizza ${monthEn}.pdf`,
    },
  ];
}

export function resolvePonPeriodFolder(year: number, month: number): {
  period: string;
  ponFolderName: string;
  ponRoot: string;
  ponPeriodFolder: string;
  driveMounted: boolean;
} {
  const mm = String(month).padStart(2, "0");
  const period = `${year}-${mm}`;
  const ponFolderName = formatPonFolderName(year, month);
  const ponRoot = resolveDriveSubpath("Montly Accounting Pon", [], getAccountingEnv("DRIVE_PON_ROOT"));
  const driveMounted = fs.existsSync(path.dirname(ponRoot));
  const ponPeriodFolder = path.join(ponRoot, ponFolderName);
  return { period, ponFolderName, ponRoot, ponPeriodFolder, driveMounted };
}

async function getMuPdf() {
  const pkg = "mupdf";
  return await import(/* @vite-ignore */ pkg);
}

export async function checkPdfNeedsPassword(filePath: string): Promise<boolean> {
  try {
    const mupdf = await getMuPdf();
    const buf = fs.readFileSync(filePath);
    const doc = mupdf.Document.openDocument(buf, "application/pdf");
    return doc.needsPassword();
  } catch {
    return false;
  }
}

export async function unlockPdfBuffer(
  pdfBuffer: Buffer | Uint8Array,
  password: string
): Promise<{ unlocked: boolean; alreadyUnlocked: boolean; buffer: Buffer }> {
  const mupdf = await getMuPdf();
  const doc = mupdf.Document.openDocument(pdfBuffer, "application/pdf");

  if (!doc.needsPassword()) {
    return {
      unlocked: true,
      alreadyUnlocked: true,
      buffer: Buffer.from(pdfBuffer),
    };
  }

  const authResult = doc.authenticatePassword(password);
  if (!authResult) {
    throw new Error("Password non valida per sbloccare il file PDF.");
  }

  const pdfDoc = doc.asPDF();
  if (!pdfDoc) {
    throw new Error("Il documento non è un PDF valido.");
  }

  const outBytes = pdfDoc.saveToBuffer("encrypt=none").asUint8Array();
  const verifyDoc = mupdf.Document.openDocument(outBytes, "application/pdf");
  if (verifyDoc.needsPassword()) {
    throw new Error("Rimozione password non riuscita durante la verifica.");
  }

  return {
    unlocked: true,
    alreadyUnlocked: false,
    buffer: Buffer.from(outBytes),
  };
}

function matchUploadSlotFiles(
  pdfFiles: string[],
  targetName: string,
  legacyRegex: RegExp
): { matched: string[]; needsRename: boolean } {
  const exact = pdfFiles.filter((f) => f.toLowerCase() === targetName.toLowerCase());
  const legacy = pdfFiles.filter(
    (f) => f.toLowerCase() !== targetName.toLowerCase() && legacyRegex.test(f)
  );
  return {
    matched: [...exact, ...legacy],
    needsRename: legacy.length > 0,
  };
}

function findKsherSourcePdfInVillageDrive(period: string): { fileName: string; fullPath: string } | null {
  const sourceInfo = resolveArchivePeriodFolder("village", period);
  if (!fs.existsSync(sourceInfo.periodFolder)) return null;

  const entries = fs
    .readdirSync(sourceInfo.periodFolder, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith(".pdf"))
    .map((d) => d.name);

  const exactName = `Ksher_Statement_${period}_ONLY_PON.pdf`;
  const exact = entries.find((f) => f.toLowerCase() === exactName.toLowerCase());
  if (exact) {
    return { fileName: exact, fullPath: path.join(sourceInfo.periodFolder, exact) };
  }

  const fallback = entries.find(
    (f) =>
      /^Ksher.*ONLY_PON.*\.pdf$/i.test(f) ||
      /^Ksher\s+Payment\s+Gateway\s+Reconciliation.*\.pdf$/i.test(f)
  );
  if (fallback) {
    return { fileName: fallback, fullPath: path.join(sourceInfo.periodFolder, fallback) };
  }

  return null;
}

export async function scanPonMonthStatus(year: number, month: number): Promise<PonMonthStatus> {
  const { period, ponFolderName, ponPeriodFolder, driveMounted } = resolvePonPeriodFolder(
    year,
    month
  );
  const folderExists = fs.existsSync(ponPeriodFolder);
  const allEntries = folderExists
    ? fs
        .readdirSync(ponPeriodFolder, { withFileTypes: true })
        .filter((d) => d.isFile())
        .map((d) => d.name)
    : [];

  const pdfFiles = allEntries.filter((f) => f.toLowerCase().endsWith(".pdf"));

  const fppTarget = getPonTargetFileName("fpp_bank", year, month);
  const fpvTarget = getPonTargetFileName("fpv_bank", year, month);
  const ksherTarget = getPonTargetFileName("ksher", year, month);
  const kpsrTarget = getPonTargetFileName("kpsr", year, month);

  const fppScan = matchUploadSlotFiles(pdfFiles, fppTarget, /^FPP\s+resultFile_.*\.pdf$/i);
  const fpvScan = matchUploadSlotFiles(pdfFiles, fpvTarget, /^FPV\s+resultFile_.*\.pdf$/i);
  const ksherScan = matchUploadSlotFiles(
    pdfFiles,
    ksherTarget,
    /^Ksher\s+Payment\s+Gateway\s+Reconciliation.*\.pdf$/i
  );
  const ksherSource = findKsherSourcePdfInVillageDrive(period);
  const kpsrScan = matchUploadSlotFiles(pdfFiles, kpsrTarget, /^KPSR_.*\.pdf$/i);

  let fppPasswordProtected = false;
  if (fppScan.matched.length > 0) {
    for (const f of fppScan.matched) {
      if (await checkPdfNeedsPassword(path.join(ponPeriodFolder, f))) {
        fppPasswordProtected = true;
      }
    }
  }

  let fpvPasswordProtected = false;
  if (fpvScan.matched.length > 0) {
    for (const f of fpvScan.matched) {
      if (await checkPdfNeedsPassword(path.join(ponPeriodFolder, f))) {
        fpvPasswordProtected = true;
      }
    }
  }

  let kpsrPasswordProtected = false;
  if (kpsrScan.matched.length > 0) {
    for (const f of kpsrScan.matched) {
      if (await checkPdfNeedsPassword(path.join(ponPeriodFolder, f))) {
        kpsrPasswordProtected = true;
      }
    }
  }

  const buildTicketSlot = (
    id: PonTicketSlot,
    app: "village" | "pizza",
    label: string,
    description: string
  ): PonSlotStatus => {
    const sourceInfo = resolveArchivePeriodFolder(app, period);
    const mappings = getPonTicketMappings(app, period);
    const filesInPon: string[] = [];

    const ticketFiles: PonTicketFileStatus[] = mappings.map(
      ({ sourceFileName, ponFileName }) => {
        const sourcePath = path.join(sourceInfo.periodFolder, sourceFileName);
        const ponStandardPath = path.join(ponPeriodFolder, ponFileName);
        const ponLegacyPath = path.join(ponPeriodFolder, sourceFileName);

        const existsInSource = fs.existsSync(sourcePath);
        const hasStandard = fs.existsSync(ponStandardPath);
        const hasLegacy = !hasStandard && fs.existsSync(ponLegacyPath);
        const existsInPon = hasStandard || hasLegacy;

        if (hasStandard) filesInPon.push(ponFileName);
        else if (hasLegacy) filesInPon.push(sourceFileName);

        return {
          fileName: sourceFileName,
          ponFileName,
          existsInSource,
          existsInPon,
          needsRename: hasLegacy,
          sourceSize: existsInSource ? fs.statSync(sourcePath).size : undefined,
          ponSize: hasStandard
            ? fs.statSync(ponStandardPath).size
            : hasLegacy
            ? fs.statSync(ponLegacyPath).size
            : undefined,
        };
      }
    );

    const ready = ticketFiles.every((t) => t.existsInPon);
    const needsRename = ticketFiles.some((t) => Boolean(t.needsRename));

    return {
      id,
      label,
      description,
      kind: "sync",
      ready,
      needsRename,
      filesInPon,
      ticketFiles,
    };
  };

  const monthEn = formatEnglishMonthYear(period);

  const slots: PonSlotStatus[] = [
    {
      id: "fpp_bank",
      label: "1. Estratto Conto Banca Flower Power Pizza",
      description: "File PDF scaricato da KBank Kasikorn (conto 782-0, sblocco automatico tramite KBANK_PDF_PASSWORD se protetto).",
      kind: "upload",
      ready: fppScan.matched.length > 0 && !fppPasswordProtected,
      filesInPon: fppScan.matched,
      targetFileName: fppTarget,
      needsRename: fppScan.needsRename,
      passwordProtected: fppPasswordProtected,
      expectedPattern: fppTarget,
    },
    {
      id: "fpv_bank",
      label: "2. Estratto Conto Banca Flower Power Village",
      description: "File PDF scaricato da KBank Kasikorn (conto 786-7, sblocco automatico tramite KBANK_PDF_PASSWORD se protetto).",
      kind: "upload",
      ready: fpvScan.matched.length > 0 && !fpvPasswordProtected,
      filesInPon: fpvScan.matched,
      targetFileName: fpvTarget,
      needsRename: fpvScan.needsRename,
      passwordProtected: fpvPasswordProtected,
      expectedPattern: fpvTarget,
    },
    {
      id: "ksher",
      label: "3. Ksher Payment Gateway Reconciliation",
      description: `File PDF riconciliazione ONLY PON (${monthEn}). Sincronizzabile in 1 clic da Pagamenti FP (cron del 1° del mese).`,
      kind: "upload",
      ready: ksherScan.matched.length > 0,
      filesInPon: ksherScan.matched,
      targetFileName: ksherTarget,
      needsRename: ksherScan.needsRename,
      expectedPattern: ksherTarget,
      sourceSyncFileName: ksherSource?.fileName,
      sourceSyncExists: Boolean(ksherSource),
    },
    {
      id: "kpsr",
      label: "4. Kshop QR Code Pizzeria (Senza Password)",
      description:
        "File PDF da Kshop (KPSR_*.pdf). Rimuove la password (KSHOP_PDF_PASSWORD) e salva con il nome Pon.",
      kind: "upload",
      ready: kpsrScan.matched.length > 0 && !kpsrPasswordProtected,
      filesInPon: kpsrScan.matched,
      targetFileName: kpsrTarget,
      needsRename: kpsrScan.needsRename,
      passwordProtected: kpsrPasswordProtected,
      expectedPattern: kpsrTarget,
    },
    buildTicketSlot(
      "village_tickets",
      "village",
      "5. Summary & Tickets — Flower Power Village",
      `Copia da Tickets Flower Power Village/${period} con nomi 05 - Summary e 06 - Tickets.`
    ),
    buildTicketSlot(
      "pizza_tickets",
      "pizza",
      "6. Summary & Tickets — Flower Power Pizza",
      `Copia da Tickets Flower Power Pizza/${period} con nomi 07 - Summary e 08 - Tickets.`
    ),
  ];

  const matchedSet = new Set(slots.flatMap((s) => s.filesInPon));
  const otherFilesInPon = allEntries.filter((f) => !matchedSet.has(f));
  const completedCount = slots.filter((s) => s.ready).length;
  const hasLegacyNames = slots.some((s) => Boolean(s.needsRename));

  return {
    year,
    month,
    period,
    ponFolderName,
    ponPeriodFolder,
    driveMounted,
    folderExists,
    completedCount,
    totalCount: slots.length,
    allReady: completedCount === slots.length,
    hasLegacyNames,
    slots,
    otherFilesInPon,
  };
}

export async function saveUploadedPonFile(params: {
  year: number;
  month: number;
  slot: PonUploadSlot;
  originalName: string;
  buffer: Buffer;
  password?: string;
}): Promise<{ fileName: string; savedPath: string; unlockedPdf: boolean }> {
  const { ponPeriodFolder } = resolvePonPeriodFolder(params.year, params.month);
  if (!fs.existsSync(ponPeriodFolder)) {
    fs.mkdirSync(ponPeriodFolder, { recursive: true });
  }

  const safeOriginal = path.basename(params.originalName);
  if (!safeOriginal.toLowerCase().endsWith(".pdf")) {
    throw new Error("Sono supportati solo file PDF.");
  }

  let outputBuffer = params.buffer;
  let unlockedPdf = false;

  if (params.slot === "kpsr") {
    const pwd = (params.password || getAccountingEnv("KSHOP_PDF_PASSWORD")).trim();
    const res = await unlockPdfBuffer(params.buffer, pwd);
    outputBuffer = res.buffer;
    unlockedPdf = !res.alreadyUnlocked;
  } else if (params.slot === "fpp_bank" || params.slot === "fpv_bank") {
    const pwd = (params.password || getAccountingEnv("KBANK_PDF_PASSWORD")).trim();
    const res = await unlockPdfBuffer(params.buffer, pwd);
    outputBuffer = res.buffer;
    unlockedPdf = !res.alreadyUnlocked;
  }

  const targetName = getPonTargetFileName(params.slot, params.year, params.month);
  const savedPath = path.join(ponPeriodFolder, targetName);
  fs.writeFileSync(savedPath, outputBuffer);
  return { fileName: targetName, savedPath, unlockedPdf };
}

export async function unlockExistingPonPdf(params: {
  year: number;
  month: number;
  slot?: PonUploadSlot;
  fileName?: string;
  password?: string;
}): Promise<{ unlockedFiles: string[] }> {
  const { ponPeriodFolder } = resolvePonPeriodFolder(params.year, params.month);
  if (!fs.existsSync(ponPeriodFolder)) {
    throw new Error(`Cartella non trovata: ${ponPeriodFolder}`);
  }

  const slot = params.slot || "kpsr";
  const defaultPwd = (
    slot === "kpsr"
      ? getAccountingEnv("KSHOP_PDF_PASSWORD")
      : getAccountingEnv("KBANK_PDF_PASSWORD")
  ).trim();
  const targetName = getPonTargetFileName(slot, params.year, params.month);
  const legacyRegex =
    slot === "fpp_bank"
      ? /^FPP\s+resultFile_.*\.pdf$/i
      : slot === "fpv_bank"
      ? /^FPV\s+resultFile_.*\.pdf$/i
      : /^KPSR_.*\.pdf$/i;

  const targets = params.fileName
    ? [path.basename(params.fileName)]
    : fs
        .readdirSync(ponPeriodFolder)
        .filter((f) => f.toLowerCase() === targetName.toLowerCase() || legacyRegex.test(f));

  if (targets.length === 0) {
    throw new Error(`Nessun file PDF trovato per lo slot ${slot} nella cartella.`);
  }

  const unlockedFiles: string[] = [];
  for (const name of targets) {
    const fullPath = path.join(ponPeriodFolder, name);
    if (!fs.existsSync(fullPath)) continue;
    const raw = fs.readFileSync(fullPath);
    const res = await unlockPdfBuffer(raw, params.password || defaultPwd);
    if (!res.alreadyUnlocked) {
      fs.writeFileSync(fullPath, res.buffer);
      unlockedFiles.push(name);
    }
  }

  return { unlockedFiles };
}

export async function unlockExistingKpsrInPon(params: {
  year: number;
  month: number;
  fileName?: string;
  password?: string;
}): Promise<{ unlockedFiles: string[] }> {
  return unlockExistingPonPdf({
    ...params,
    slot: "kpsr",
    password: (params.password || getAccountingEnv("KSHOP_PDF_PASSWORD")).trim(),
  });
}

export function syncKsherToPon(params: {
  year: number;
  month: number;
}): { copied: string[]; missingInSource: string[]; ponPeriodFolder: string } {
  const { period, ponPeriodFolder } = resolvePonPeriodFolder(params.year, params.month);
  if (!fs.existsSync(ponPeriodFolder)) {
    fs.mkdirSync(ponPeriodFolder, { recursive: true });
  }

  const copied: string[] = [];
  const missingInSource: string[] = [];
  const src = findKsherSourcePdfInVillageDrive(period);
  const targetName = getPonTargetFileName("ksher", params.year, params.month);

  if (src && fs.existsSync(src.fullPath)) {
    fs.copyFileSync(src.fullPath, path.join(ponPeriodFolder, targetName));
    copied.push(targetName);
  } else {
    missingInSource.push(`Ksher_Statement_${period}_ONLY_PON.pdf`);
  }

  return { copied, missingInSource, ponPeriodFolder };
}

export function syncTicketsToPon(params: {
  year: number;
  month: number;
  target: "village" | "pizza" | "all";
}): { copied: string[]; missingInSource: string[]; ponPeriodFolder: string } {
  const { period, ponPeriodFolder } = resolvePonPeriodFolder(params.year, params.month);
  if (!fs.existsSync(ponPeriodFolder)) {
    fs.mkdirSync(ponPeriodFolder, { recursive: true });
  }

  const apps: Array<"village" | "pizza"> =
    params.target === "all" ? ["village", "pizza"] : [params.target];

  const copied: string[] = [];
  const missingInSource: string[] = [];

  for (const app of apps) {
    const sourceInfo = resolveArchivePeriodFolder(app, period);
    const mappings = getPonTicketMappings(app, period);

    for (const { sourceFileName, ponFileName } of mappings) {
      const src = path.join(sourceInfo.periodFolder, sourceFileName);
      const dst = path.join(ponPeriodFolder, ponFileName);
      if (fs.existsSync(src)) {
        fs.copyFileSync(src, dst);
        copied.push(ponFileName);
      } else {
        missingInSource.push(sourceFileName);
      }
    }
  }

  if (params.target === "all") {
    const ksherSrc = findKsherSourcePdfInVillageDrive(period);
    const ksherTarget = getPonTargetFileName("ksher", params.year, params.month);
    if (ksherSrc && fs.existsSync(ksherSrc.fullPath)) {
      fs.copyFileSync(ksherSrc.fullPath, path.join(ponPeriodFolder, ksherTarget));
      copied.push(ksherTarget);
    }
  }

  return { copied, missingInSource, ponPeriodFolder };
}

export function renameExistingPonFiles(params: {
  year: number;
  month: number;
}): { renamed: Array<{ from: string; to: string }> } {
  const { period, ponPeriodFolder } = resolvePonPeriodFolder(params.year, params.month);
  if (!fs.existsSync(ponPeriodFolder)) {
    return { renamed: [] };
  }

  const entries = fs.readdirSync(ponPeriodFolder).filter((f) => f.toLowerCase().endsWith(".pdf"));
  const renamed: Array<{ from: string; to: string }> = [];

  const rules: Array<{ match: (name: string) => boolean; target: string }> = [
    {
      match: (f) => /^FPP\s+resultFile_.*\.pdf$/i.test(f),
      target: getPonTargetFileName("fpp_bank", params.year, params.month),
    },
    {
      match: (f) => /^FPV\s+resultFile_.*\.pdf$/i.test(f),
      target: getPonTargetFileName("fpv_bank", params.year, params.month),
    },
    {
      match: (f) => /^Ksher\s+Payment\s+Gateway\s+Reconciliation.*\.pdf$/i.test(f),
      target: getPonTargetFileName("ksher", params.year, params.month),
    },
    {
      match: (f) => /^KPSR_.*\.pdf$/i.test(f),
      target: getPonTargetFileName("kpsr", params.year, params.month),
    },
    ...getPonTicketMappings("village", period).map((m) => ({
      match: (f: string) => f.toLowerCase() === m.sourceFileName.toLowerCase(),
      target: m.ponFileName,
    })),
    ...getPonTicketMappings("pizza", period).map((m) => ({
      match: (f: string) => f.toLowerCase() === m.sourceFileName.toLowerCase(),
      target: m.ponFileName,
    })),
  ];

  for (const fileName of entries) {
    const rule = rules.find((r) => r.match(fileName));
    if (!rule || fileName.toLowerCase() === rule.target.toLowerCase()) continue;

    const src = path.join(ponPeriodFolder, fileName);
    const dst = path.join(ponPeriodFolder, rule.target);
    if (!fs.existsSync(dst)) {
      fs.renameSync(src, dst);
      renamed.push({ from: fileName, to: rule.target });
    }
  }

  return { renamed };
}
