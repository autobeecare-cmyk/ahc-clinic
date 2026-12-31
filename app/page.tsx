"use client";
import Link from "next/link";
import { useMe } from "@/components/Shell";
import { Head, Loaded } from "@/components/ui";
import { db, must, type StockLevel } from "@/lib/db";
import { date, money, today } from "@/lib/format";
import { useLoad } from "@/lib/hooks";
import { warning } from "@/lib/stock";

type Summary = { received: number; bills: number; due: number; due_bills: number; alerts: StockLevel[] };

export default function Today() {
  const { staff, can } = useMe();
  const summary = useLoad<Summary>(() => must(db.rpc("today_summary")));
  return (
    <>
      <Head title="Today">
        {can("bill") && <Link className="btn" href="/bills/new/">New bill</Link>}
      </Head>
      <p className="soft">{date(today())} · {staff.name}</p>
      <Loaded from={summary}>
        {(s) => (
          <>
            <dl className="figures">
              <div><dt>Received today</dt><dd>{money(s.received)}</dd></div>
              <div><dt>Bills today</dt><dd>{s.bills}</dd></div>
              <div className="wide"><dt>Balance due from patients</dt><dd>{money(s.due)}</dd></div>
              <div className="wide"><dt>Bills with a balance</dt><dd>{s.due_bills ? <Link href="/bills/?due=1">{s.due_bills}</Link> : 0}</dd></div>
            </dl>
            {can("stock") && (
              <section>
                <h2>Medicines to check</h2>
                {s.alerts.length ? (
                  <ul className="rows">{s.alerts.map((a) => <li key={a.id}><Link className="fill" href="/stock/"><span><b>{a.name}</b><small className="red">{warning(a)}</small></span></Link></li>)}</ul>
                ) : <p className="empty">Nothing is running low or close to expiry.</p>}
              </section>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}
