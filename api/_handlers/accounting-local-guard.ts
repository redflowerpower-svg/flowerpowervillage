import { VercelRequest, VercelResponse } from "@vercel/node";

/**
 * Lightweight online guard for /api/acc/* when deployed on Vercel.
 * Heavy local accounting engines (mupdf, local Google Drive G:\, headless Edge PDF)
 * run EXCLUSIVELY in the local Vite middleware (server/accounting/viteAccountingPlugin.ts).
 */
export function handleAccountingLocalGuard(req: VercelRequest, res: VercelResponse) {
  const rawUrl = req.url || "";
  const pathname = rawUrl.split("?")[0].replace(/^\/+/, "").toLowerCase();
  const queryRoute = Array.isArray(req.query?.route)
    ? req.query.route.join("/")
    : String(req.query?.route || "");
  const cleanPath = (pathname || queryRoute || "")
    .replace(/^api\//i, "")
    .replace(/\/$/, "")
    .toLowerCase();

  if (cleanPath === "acc/status" && (req.method === "GET" || req.method === "HEAD")) {
    return res.status(200).json({
      localMode: false,
      environment: "vercel",
      driveMounted: false,
      sheetSyncEnabled: false,
      supabaseConnected: false,
      message: "Il modulo Contabilità è disponibile solo in modalità locale sul PC (localhost).",
    });
  }

  return res.status(503).json({
    localOnly: true,
    localMode: false,
    environment: "vercel",
    error: "Il modulo Contabilità è disponibile solo in modalità locale sul PC (localhost).",
  });
}
