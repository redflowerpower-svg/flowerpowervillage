import { Ticket } from "../lib/accounting/types";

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

export function ReceiptCard({ ticket }: { ticket: Ticket }) {
  // Always keep <= 15 item lines so at least 1 blank row remains before Paid Online / Food and beverage
  const visibleLines = ticket.lines.slice(0, 15);
  const fillerCount = Math.max(1, 15 - visibleLines.length);

  return (
    <div className="mx-auto flex w-full max-w-[86mm] min-h-[132mm] print:w-[86mm] print:h-[132mm] flex-col justify-between border-[1.5px] border-black bg-white px-3.5 py-2.5 text-[10.5px] leading-tight text-black font-sans">
      {/* Centered Header */}
      <div className="text-center space-y-0.5 border-b border-black pb-1.5">
        <div className="font-semibold text-[11px]">ใบเสร็จรับเงิน/ใบกำกับภาษีอย่างย่อ</div>
        <div className="font-semibold text-[11px]">บริษัท โอนลี่พล จำกัด (สำนักงานใหญ่)</div>
        <div className="text-[10px]">14/32 ม.1 ต.เกาะพยาม อ.เมือง จ.ระนอง 85000</div>
        <div className="font-bold text-[10px]">
          Tel.095-8825573 &nbsp;&nbsp; Tax id. 0845562009083
        </div>
      </div>

      {/* Number & Date */}
      <div className="flex justify-between items-center py-1.5 text-[11px]">
        <div>
          <div className="font-bold">Number</div>
          <div className="font-bold">{ticket.number}</div>
        </div>
        <div className="text-right">
          <div className="font-bold">Date</div>
          <div className="font-bold">{formatDateDisplay(ticket.date)}</div>
        </div>
      </div>

      {/* Items Table */}
      <div className="flex-1">
        <div className="grid grid-cols-[28px_1fr_72px] font-bold border-b border-slate-300 pb-0.5 mb-1">
          <div>Qty</div>
          <div className="text-center">Description</div>
          <div className="text-right">Total</div>
        </div>

        <div className="space-y-[1px]">
          {visibleLines.map((line, idx) => (
            <div key={idx} className="grid grid-cols-[28px_1fr_72px] text-[10.5px]">
              <div className="text-center">{line.qty}</div>
              <div className="truncate pr-1">{line.description}</div>
              <div className="text-right">{formatBaht(line.total)}</div>
            </div>
          ))}
          {Array.from({ length: fillerCount }).map((_, idx) => (
            <div key={`blank-${idx}`} className="h-[13px]" />
          ))}
        </div>
      </div>

      {/* Totals */}
      <div className="mt-1 pt-1">
        {ticket.isOnlinePayment && (
          <div className="pl-[28px] text-[10.5px] font-medium text-slate-800 mb-0.5">
            {ticket.paymentNote || "Paid Online: Ksher"}
          </div>
        )}
        <div className="grid grid-cols-[28px_1fr_78px] text-[10.5px]">
          <div />
          <div>Food and beverage</div>
          <div className="text-right">{formatBaht(ticket.foodAndBeverage)}</div>
        </div>
        <div className="grid grid-cols-[28px_1fr_78px] text-[10.5px]">
          <div />
          <div>Before Vat</div>
          <div className="text-right">{formatBaht(ticket.beforeVat)}</div>
        </div>
        <div className="grid grid-cols-[28px_1fr_78px] text-[10.5px]">
          <div />
          <div>Vat 7%</div>
          <div className="text-right">{formatBaht(ticket.vat7)}</div>
        </div>
        <div className="grid grid-cols-[28px_1fr_78px] font-bold text-[11px] mt-0.5">
          <div />
          <div>Grand Total</div>
          <div className="text-right">{formatBaht(ticket.grandTotal)}</div>
        </div>
      </div>

      {/* Footer */}
      <div className="mt-2 pt-1 flex justify-start items-end text-[10.5px]">
        <div className="text-center">
          <div className="font-bold">Table</div>
          <div className="font-bold">{ticket.table}</div>
        </div>
      </div>
      <div className="text-center text-[10px] mt-1 tracking-tight">
        .....THANK YOU SEE YOU AGAIN....
      </div>
    </div>
  );
}
