import { PizzaMonthlySummary } from "../lib/pizza/types";

function formatBahtInt(n: number): string {
  return (
    "฿" +
    Math.round(n).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

export function PizzaSummaryPrint({ summary }: { summary: PizzaMonthlySummary }) {
  return (
    <div className="bg-white p-6 border border-slate-300 text-black font-sans print:border-0 print:p-0">
      <div className="flex items-baseline justify-between border-b-2 border-black pb-2 mb-3">
        <div className="text-lg font-black tracking-wide">ONLY PON</div>
        <div className="text-lg font-black">{summary.monthLabel}</div>
      </div>

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="bg-amber-100 border border-black font-bold">
            <th className="border border-black px-2 py-1.5 text-left">Total month :</th>
            <th className="border border-black px-2 py-1.5 text-right tabular-nums">
              {formatBahtInt(summary.totalIncome)}
            </th>
            <th className="border border-black px-2 py-1.5 text-center tabular-nums">
              {summary.totalTickets}
            </th>
            <th className="border border-black px-2 py-1.5 text-center">
              {summary.ticketCodesRange}
            </th>
            <th className="border border-black px-2 py-1.5 text-right tabular-nums">
              {formatBahtInt(summary.totalVat7)}
            </th>
            <th className="border border-black px-2 py-1.5 text-right tabular-nums">
              {formatBahtInt(summary.totalBeforeVat)}
            </th>
          </tr>
          <tr className="bg-slate-100 border border-black font-bold">
            <th className="border border-black px-2 py-1 text-left">Date</th>
            <th className="border border-black px-2 py-1 text-right">Income</th>
            <th className="border border-black px-2 py-1 text-center">Tickets</th>
            <th className="border border-black px-2 py-1 text-center">Ticket Codes</th>
            <th className="border border-black px-2 py-1 text-right">Vat 7%</th>
            <th className="border border-black px-2 py-1 text-right">Before Vat</th>
          </tr>
        </thead>
        <tbody>
          {summary.days.map((d) => (
            <tr key={d.dateIso} className="border border-slate-400">
              <td className="border border-slate-400 px-2 py-1">{d.dateLabel}</td>
              <td className="border border-slate-400 px-2 py-1 text-right tabular-nums">
                {formatBahtInt(d.income)}
              </td>
              <td className="border border-slate-400 px-2 py-1 text-center tabular-nums">
                {d.tickets}
              </td>
              <td className="border border-slate-400 px-2 py-1 text-center">
                {d.ticketCodes}
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right tabular-nums">
                {formatBahtInt(d.vat7)}
              </td>
              <td className="border border-slate-400 px-2 py-1 text-right tabular-nums">
                {formatBahtInt(d.beforeVat)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
