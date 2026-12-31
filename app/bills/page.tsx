"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { BillRows } from "@/components/BillRows";
import { Head, Loaded } from "@/components/ui";
import { type BillRow, billRow, db, must } from "@/lib/db";
import { useLoad } from "@/lib/hooks";

export default function Bills() {
  const [due, setDue] = useState(useSearchParams().get("due") === "1");
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(50);
  const bills = useLoad<BillRow[]>(() => {
    let q = db.from("bills").select(billRow).order("bill_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit);
    if (due) q = q.gt("due", 0);
    if (text.trim()) q = q.ilike("search", `%${text.trim()}%`);
    return must(q);
  }, `${due}|${text}|${limit}`);
  return (
    <>
      <Head title="Bills"><Link className="btn" href="/bills/new/">New bill</Link></Head>
      <section>
        <input className="search" type="search" aria-label="Search bills" placeholder="Search by patient, phone or bill number" value={text} onChange={(e) => setText(e.target.value)} />
        <div className="tabs">
          <button aria-pressed={!due} onClick={() => setDue(false)}>All</button>
          <button aria-pressed={due} onClick={() => setDue(true)}>Balance due</button>
        </div>
        <Loaded from={bills}>
          {(list) => <><BillRows bills={list} empty={text || due ? "No bills match." : "No bills yet."} />{list.length === limit && <button className="btn line" onClick={() => setLimit(limit + 50)}>Show older bills</button>}</>}
        </Loaded>
      </section>
    </>
  );
}
