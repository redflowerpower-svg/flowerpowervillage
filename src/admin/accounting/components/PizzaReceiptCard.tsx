import { PizzaReceipt } from "../lib/pizza/types";

function formatBaht(n: number): string {
  return (
    "฿" +
    n.toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

function formatDateDisplay(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

export function PizzaReceiptCard({
  ticket,
  layout = "4perPage",
}: {
  ticket: PizzaReceipt;
  layout?: "1perPage" | "4perPage";
}) {
  const visibleLines = ticket.lines.slice(0, 22);
  const fillerCount = Math.max(1, 22 - visibleLines.length);

  const total = ticket.paymentCalcolato;
  const vat7 = total * (7 / 107);
  const beforeVat = total - vat7;

  const sizeClasses =
    layout === "1perPage"
      ? "mx-auto w-full max-w-[115mm] min-h-[250mm] print:w-[115mm] print:min-h-[255mm] px-5 py-4 text-[12px]"
      : "mx-auto w-full max-w-[90mm] min-h-[133mm] print:w-[90mm] print:h-[134mm] px-3 py-2 text-[9.5px]";

  return (
    <div
      className={`flex flex-col justify-between border-[1.5px] border-black bg-white leading-tight text-black font-sans ${sizeClasses}`}
    >
      {/* Centered Header — Flower Power Pizza (Branch 1) */}
      <div className="text-center space-y-0.5 border-b border-black pb-1.5">
        <div className="font-semibold text-[1.05em]">ใบเสร็จรับเงิน/ใบกำกับภาษีอย่างย่อ</div>
        <div className="font-semibold text-[1.05em]">บริษัท โอนลี่พล จำกัด (สาขาที่ 1)</div>
        <div className="text-[0.95em]">129/6 ม.1 ต.บางริ้น อ.เมืองระนอง จ.ระนอง 85000</div>
        <div className="font-bold text-[0.95em]">
          Tel.0858844852 &nbsp; Tax id. 0845562009083
        </div>
      </div>

      {/* Number & Date */}
      <div className="flex justify-between items-center py-1 text-[1.05em]">
        <div>
          <div className="font-bold">Number</div>
          <div className="font-bold">{ticket.ticketCode}</div>
        </div>
        <div className="text-right">
          <div className="font-bold">Date</div>
          <div className="font-bold">{formatDateDisplay(ticket.dateIso)}</div>
        </div>
      </div>

      {/* Items Table (up to 22 lines) */}
      <div className="flex-1">
        <div className="grid grid-cols-[26px_1fr_68px] font-bold border-b border-slate-300 pb-0.5 mb-0.5">
          <div className="text-center">Qty</div>
          <div className="text-center">Description</div>
          <div className="text-right">Total</div>
        </div>

        <div className="space-y-[0.5px]">
          {visibleLines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-[26px_1fr_68px] leading-[1.22]">
              <div className="text-center">{line.qty}</div>
              <div className="truncate pr-1">{line.item}</div>
              <div className="text-right tabular-nums">{formatBaht(line.netSales)}</div>
            </div>
          ))}
          {Array.from({ length: fillerCount }).map((_, idx) => (
            <div key={`pad-${idx}`} className="grid grid-cols-[26px_1fr_68px] leading-[1.22] select-none">
              <div>&nbsp;</div>
              <div>&nbsp;</div>
              <div>&nbsp;</div>
            </div>
          ))}
        </div>
      </div>

      {/* Totals */}
      <div className="border-t border-black pt-1 mt-1 space-y-0.5">
        <div className="flex justify-between">
          <span>Food and beverage</span>
          <span className="tabular-nums font-medium">{formatBaht(total)}</span>
        </div>
        <div className="flex justify-between">
          <span>Before Vat</span>
          <span className="tabular-nums">{formatBaht(beforeVat)}</span>
        </div>
        <div className="flex justify-between">
          <span>Vat 7%</span>
          <span className="tabular-nums">{formatBaht(vat7)}</span>
        </div>
        <div className="flex justify-between font-bold text-[1.1em] border-t border-black pt-0.5 mt-0.5">
          <span>Grand Total</span>
          <span className="tabular-nums">{formatBaht(total)}</span>
        </div>
      </div>
    </div>
  );
}
