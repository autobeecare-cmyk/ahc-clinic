"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { useMe } from "@/components/Shell";
import { Dialog, Field, Loaded, Mode, Problem } from "@/components/ui";
import { type Bill, db, must } from "@/lib/db";
import { date, modeName, money, uuid } from "@/lib/format";
import { useLoad, useSave } from "@/lib/hooks";

export default function BillPage() {
  const id = useSearchParams().get("id") ?? "";
  const { can, clinic } = useMe();
  const [open, setOpen] = useState<"pay" | "cancel" | null>(null);
  const bill = useLoad<Bill>(() => must(db.from("bills").select("*, bill_lines(*), payments(*)")
    .order("position", { referencedTable: "bill_lines" }).order("created_at", { referencedTable: "payments" }).eq("id", id).single()), id);
  const done = () => { setOpen(null); void bill.reload(); };

  // The browser suggests the page title as the PDF's file name.
  const print = (b: Bill) => {
    const title = document.title;
    document.title = `${b.number.replaceAll("/", "-")} ${b.patient_name}`;
    window.print();
    document.title = title;
  };

  return (
    <Loaded from={bill}>
      {(b) => (
        <>
          <div className="actions no-print">
            <button className="btn" onClick={() => print(b)}>Print or save PDF</button>
            {b.due > 0 && <button className="btn line" onClick={() => setOpen("pay")}>Take payment</button>}
            <Link className="btn line" href="/bills/new/">New bill</Link>
            {can("cancel") && !b.cancelled_at && <button className="quiet" onClick={() => setOpen("cancel")}>Cancel bill</button>}
          </div>
          <article className="sheet">
            <header>
              <img src="/logo-small.webp" alt="" width={62} height={84} />
              <div><h1>{b.clinic_name}</h1><p className="soft">{b.clinic_address}<br />{b.clinic_contact}</p></div>
            </header>
            {b.cancelled_at && <p className="stamp">Cancelled: {b.cancel_reason}</p>}
            <div className="meta">
              <p><small>Bill to</small><br /><b>{b.patient_name}</b>{b.patient_phone && <><br />{b.patient_phone}</>}</p>
              <p><small>Bill</small><br /><b>{b.number}</b><br />{date(b.bill_date)}</p>
            </div>
            <table>
              <thead><tr><th>Item</th><th>Qty</th><th>Price</th><th>Amount</th></tr></thead>
              <tbody>{b.bill_lines.map((l) => <tr key={l.id}><td>{l.name}</td><td>{l.qty}{l.unit && ` ${l.unit}`}</td><td>{money(l.price)}</td><td>{money(l.amount)}</td></tr>)}</tbody>
            </table>
            <div className="sums">
              {b.discount > 0 && <><div><span>Subtotal</span><span>{money(b.subtotal)}</span></div><div><span>Discount</span><span>−{money(b.discount)}</span></div></>}
              <div className="strong"><span>Total</span><span>{money(b.total)}</span></div>
              {b.payments.map((p) => <div key={p.id}><span>{p.amount < 0 ? "Refunded" : "Paid"} {date(p.paid_on)}, {modeName(p.mode)}</span><span>{money(Math.abs(p.amount))}</span></div>)}
              {b.due > 0 && <div className="strong"><span>Balance due</span><span>{money(b.due)}</span></div>}
            </div>
            {clinic.bill_note && <p className="soft">{clinic.bill_note}</p>}
          </article>
          {b.patient_id && <p className="no-print"><Link href={`/patients/view/?id=${b.patient_id}`}>All bills for {b.patient_name}</Link></p>}
          {open === "pay" && <Pay bill={b} onClose={() => setOpen(null)} onDone={done} />}
          {open === "cancel" && <Cancel bill={b} onClose={() => setOpen(null)} onDone={done} />}
        </>
      )}
    </Loaded>
  );
}

type Props = { bill: Bill; onClose: () => void; onDone: () => void };

function Pay({ bill, onClose, onDone }: Props) {
  const [amount, setAmount] = useState(String(bill.due));
  const [mode, setMode] = useState("cash");
  const [request] = useState(uuid);
  const { busy, error, save } = useSave();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await save(() => must(db.rpc("add_payment", { p_bill: bill.id, p_amount: Number(amount), p_mode: mode, p_request: request })))) onDone();
  };
  return (
    <Dialog title="Take payment" onClose={onClose}>
      <form onSubmit={submit}>
        <p>{money(bill.due)} is due on {bill.number}.</p>
        <div className="pair">
          <Field label="Amount (₹)"><input type="number" inputMode="decimal" required min={0.01} max={bill.due} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>
          <Field label="Paid by"><Mode value={mode} onChange={setMode} /></Field>
        </div>
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>Save payment</button>
      </form>
    </Dialog>
  );
}

function Cancel({ bill, onClose, onDone }: Props) {
  const [reason, setReason] = useState("");
  const [mode, setMode] = useState("cash");
  const { busy, error, save } = useSave();
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (await save(() => must(db.rpc("cancel_bill", { p_bill: bill.id, p_reason: reason, p_refund_mode: mode })))) onDone();
  };
  return (
    <Dialog title={`Cancel ${bill.number}`} onClose={onClose}>
      <form onSubmit={submit}>
        <p>The bill stays on record, marked cancelled. Its medicines go back to stock{bill.paid > 0 && `, and a refund of ${money(bill.paid)} is recorded today`}.</p>
        <Field label="Reason"><input required value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        {bill.paid > 0 && <Field label="Refunded by"><Mode value={mode} onChange={setMode} /></Field>}
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>Cancel this bill</button>
      </form>
    </Dialog>
  );
}
