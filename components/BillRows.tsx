import Link from "next/link";
import type { BillRow } from "@/lib/db";
import { date, money } from "@/lib/format";

export function BillRows({ bills, empty }: { bills: BillRow[]; empty: string }) {
  if (!bills.length) return <p className="empty">{empty}</p>;
  return (
    <ul className="rows">
      {bills.map((b) => (
        <li key={b.id} className={b.cancelled_at ? "off" : undefined}>
          <Link className="fill" href={`/bills/view/?id=${b.id}`}>
            <span><b>{b.patient_name}</b><small>{b.number} · {date(b.bill_date)}</small></span>
            <span className="sum"><b>{money(b.total)}</b>{b.cancelled_at ? <small>Cancelled</small> : b.due > 0 && <small className="red">{money(b.due)} due</small>}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
