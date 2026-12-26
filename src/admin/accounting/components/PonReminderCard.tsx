import { useEffect, useState } from "react";
import { ArrowRight, FolderCheck } from "lucide-react";

interface PonSummaryBadge {
  ponFolderName: string;
  completedCount: number;
  totalCount: number;
  allReady: boolean;
}

export function PonReminderCard({ onOpenPon }: { onOpenPon: () => void }) {
  const [badge, setBadge] = useState<PonSummaryBadge | null>(null);

  useEffect(() => {
    const now = new Date();
    const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const year = prev.getFullYear();
    const month = prev.getMonth() + 1;

    fetch(`/api/acc/pon-accounting?year=${year}&month=${month}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data.completedCount === "number") {
          setBadge({
            ponFolderName: data.ponFolderName,
            completedCount: data.completedCount,
            totalCount: data.totalCount,
            allReady: Boolean(data.allReady),
          });
        }
      })
      .catch(() => {});
  }, []);

  return (
    <button type="button" id="home-card-pon-accounting" onClick={onOpenPon} className="w-full text-left group rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:border-indigo-400 hover:shadow-md md:col-span-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
            <FolderCheck className="h-6 w-6" />
          </div>
          {badge && (
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                badge.allReady
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-amber-100 text-amber-800"
              }`}
            >
              {badge.ponFolderName}: {badge.completedCount}/{badge.totalCount}{" "}
              {badge.allReady ? "Completo ✓" : "Da completare"}
            </span>
          )}
        </div>
        <ArrowRight className="h-5 w-5 text-slate-400 transition group-hover:translate-x-1 group-hover:text-indigo-600" />
      </div>

      <h3 className="mt-4 text-lg font-bold text-slate-900">
        Monthly Accounting Pon (Commercialista)
      </h3>
      <p className="mt-1 text-sm text-slate-600">
        Promemoria mensile post-ticket: raccoglie estratti conto KBank (FPP/FPV), Ksher Reconciliation, Kshop QR senza password (rimozione automatica 7820) e copia i PDF Tickets + Summary di Village e Pizza.
      </p>
      <div className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700">
        Apri checklist mensile
      </div>
    </button>
  );
}
