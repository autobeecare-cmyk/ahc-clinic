"use client";
import { useState } from "react";
import { MonthPicker } from "@/components/MonthPicker";
import { Head, Loaded, Problem } from "@/components/ui";
import { db, must } from "@/lib/db";
import { downloadCsv, modeName, money, month, monthStart, today } from "@/lib/format";
import { useLoad, useSave } from "@/lib/hooks";

type Report = {
  received: Record<string, number>; refunds: number; expenses: Record<string, number>; purchases: number; owed_suppliers: number;
  billed: number; bills: number; due: number; top: { name: string; kind: string; qty: number; amount: number }[];
};
const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);

type Page = { range: (a: number, b: number) => PromiseLike<{ data: unknown; error: { message: string } | null }> };
/** Supabase answers at most 1,000 rows at a time, so a busy month is read in pages. */
async function all<T>(query: () => Page) {
  const rows: T[] = [];
  for (;;) {
    const part = (await must(query().range(rows.length, rows.length + 999))) as T[];
    rows.push(...part);
    if (part.length < 1000) return rows;
  }
}

/** Every rupee in and out of the month, one row each, for the accountant. */
async function ledger(from: string) {
  const to = monthStart(from, 1);
  const [payments, expenses, purchases] = await Promise.all([
    all<{ paid_on: string; amount: number; mode: string; bills: { number: string; patient_name: string } }>(() => db.from("payments").select("paid_on, amount, mode, bills(number, patient_name)").gte("paid_on", from).lt("paid_on", to).order("id")),
    all<{ spent_on: string; category: string; note: string; amount: number; mode: string }>(() => db.from("expenses").select("spent_on, category, note, amount, mode").eq("removed", false).gte("spent_on", from).lt("spent_on", to).order("id")),
    all<{ paid_on: string; supplier: string; invoice_no: string; total: number; mode: string }>(() => db.from("purchases").select("paid_on, supplier, invoice_no, total, mode").is("void_reason", null).gte("paid_on", from).lt("paid_on", to).order("id")),
  ]);
  const rows: (string | number)[][] = [
    ...payments.map((p) => [p.paid_on, p.amount < 0 ? "Refund" : "Patient payment", p.bills.number, p.bills.patient_name, modeName(p.mode), Math.max(p.amount, 0), Math.max(-p.amount, 0)]),
    ...expenses.map((x) => [x.spent_on, x.category, "", x.note, modeName(x.mode), 0, x.amount]),
    ...purchases.map((p) => [p.paid_on, "Medicine purchase", p.invoice_no, p.supplier, modeName(p.mode), 0, p.total]),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  downloadCsv(`ahc-${from.slice(0, 7)}.csv`, [["Date", "Type", "Reference", "Name or note", "Mode", "Money in", "Money out"], ...rows]);
}

export default function MonthReport() {
  const [at, setAt] = useState(() => monthStart(today()));
  const report = useLoad<Report & { at: string }>(async () => ({ ...(await must(db.rpc("month_report", { p_month: at }))), at }), at);
  const { busy, error, save } = useSave();
  return (
    <>
      <Head title="Month report">
        <button className="btn line" disabled={busy} onClick={() => void save(() => ledger(at))}>Download for Excel</button>
      </Head>
      <MonthPicker value={at} onChange={setAt} />
      <Problem>{error}</Problem>
      <Loaded from={report}>
        {(r) => {
          if (r.at !== at) return <p className="empty">Loading…</p>;
          const received = sum(r.received), out = sum(r.expenses) + r.purchases;
          return (
            <>
              <dl className="figures">
                <div><dt>Money in</dt><dd>{money(received)}</dd></div>
                <div><dt>Money out</dt><dd>{money(out)}</dd></div>
                <div className="wide"><dt>Balance</dt><dd className={received < out ? "red" : undefined}>{money(received - out)}</dd></div>
                <div className="wide"><dt>Billed, {r.bills} {r.bills === 1 ? "bill" : "bills"}</dt><dd>{money(r.billed)}</dd></div>
              </dl>
              <div className="two">
                <section>
                  <h2>Money in</h2>
                  <div className="sums">
                    {Object.entries(r.received).map(([m, n]) => <div key={m}><span>{modeName(m)}</span><span>{money(n)}</span></div>)}
                    <div className="strong"><span>Received</span><span>{money(received)}</span></div>
                  </div>
                  {r.refunds > 0 && <p className="soft">After refunds of {money(r.refunds)}.</p>}
                </section>
                <section>
                  <h2>Money out</h2>
                  <div className="sums">
                    {Object.entries(r.expenses).map(([c, n]) => <div key={c}><span>{c}</span><span>{money(n)}</span></div>)}
                    <div><span>Medicine purchases</span><span>{money(r.purchases)}</span></div>
                    <div className="strong"><span>Spent</span><span>{money(out)}</span></div>
                  </div>
                </section>
                <section>
                  <h2>Top services and medicines</h2>
                  {r.top.length ? <ul className="rows">{r.top.map((t) => <li key={t.kind + t.name}><span><b>{t.name}</b><small>{t.qty} billed</small></span><span className="sum"><b>{money(t.amount)}</b></span></li>)}</ul> : <p className="empty">No bills in {month(at)}.</p>}
                </section>
                <section>
                  <h2>Still open today</h2>
                  <div className="sums">
                    <div><span>Due from patients</span><span>{money(r.due)}</span></div>
                    <div><span>Owed to suppliers</span><span>{money(r.owed_suppliers)}</span></div>
                  </div>
                  <p className="soft">The balance is money received minus money paid. It is not accounting profit: medicine still on the shelf has already been paid for.</p>
                </section>
              </div>
            </>
          );
        }}
      </Loaded>
    </>
  );
}
