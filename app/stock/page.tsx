"use client";
import Link from "next/link";
import { type FormEvent, useState } from "react";
import { useMe } from "@/components/Shell";
import { Dialog, Field, Head, Loaded, Mode, Problem } from "@/components/ui";
import { type Batch, db, must, type Purchase, type StockLevel } from "@/lib/db";
import { date, money } from "@/lib/format";
import { useLoad, useSave } from "@/lib/hooks";
import { warning } from "@/lib/stock";

export default function Stock() {
  const [tab, setTab] = useState<"shelf" | "purchases">("shelf");
  return (
    <>
      <Head title="Stock">
        <Link className="btn" href="/stock/add/">Add purchase</Link>
        <Link className="btn line" href="/stock/add/?opening=1">Opening stock</Link>
      </Head>
      <div className="tabs">
        <button aria-pressed={tab === "shelf"} onClick={() => setTab("shelf")}>On the shelf</button>
        <button aria-pressed={tab === "purchases"} onClick={() => setTab("purchases")}>Purchases</button>
      </div>
      {tab === "shelf" ? <Shelf /> : <Purchases />}
    </>
  );
}

function Shelf() {
  const [text, setText] = useState("");
  const [open, setOpen] = useState<StockLevel | null>(null);
  const levels = useLoad<StockLevel[]>(() => must(db.from("stock_levels").select("*").order("name")));
  const { can } = useMe();
  return (
    <section>
      <input className="search" type="search" aria-label="Search medicines" placeholder="Search medicines" value={text} onChange={(e) => setText(e.target.value)} />
      <p className="soft">Tap a medicine to record treatment use or correct a count.</p>
      <Loaded from={levels}>
        {(all) => {
          const list = all.filter((s) => (s.active || s.qty + s.expired > 0) && s.name.toLowerCase().includes(text.trim().toLowerCase()));
          if (!list.length) return <p className="empty">{text ? "Nothing matches." : <>No medicines yet. {can("fees") ? <Link href="/fees/">Add them in Fees</Link> : "Ask the doctor to add them in Fees"}, then enter the opening stock.</>}</p>;
          return (
            <ul className="rows">
              {list.map((s) => (
                <li key={s.id}>
                  <button className="fill" onClick={() => setOpen(s)}>
                    <span><b>{s.name}</b><small className="red">{warning(s)}</small></span>
                    <span className="sum"><b>{s.qty}</b><small>{s.unit}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          );
        }}
      </Loaded>
      {open && <Medicine level={open} onClose={() => setOpen(null)} onDone={() => { setOpen(null); void levels.reload(); }} />}
    </section>
  );
}

function Medicine({ level, onClose, onDone }: { level: StockLevel; onClose: () => void; onDone: () => void }) {
  const batches = useLoad<Batch[]>(() => must(db.from("batches").select("id, batch_no, expiry, qty").eq("item_id", level.id).gt("qty", 0).order("expiry")));
  const [used, setUsed] = useState("");
  const [note, setNote] = useState("");
  const [batch, setBatch] = useState<Batch | null>(null);
  const [count, setCount] = useState("");
  const [reason, setReason] = useState("");
  const { busy, error, save } = useSave();
  const run = (e: FormEvent, work: () => Promise<unknown>) => { e.preventDefault(); void save(work).then((ok) => ok && onDone()); };
  return (
    <Dialog title={level.name} onClose={onClose}>
      <p>{level.qty} {level.unit} ready to sell or use.</p>
      <form onSubmit={(e) => run(e, () => must(db.rpc("use_stock", { p_item: level.id, p_qty: Number(used), p_note: note })))}>
        <h2>Used in treatment</h2>
        <div className="pair">
          <Field label={`Quantity${level.unit && ` (${level.unit})`}`}><input type="number" inputMode="decimal" required min={0.01} max={level.qty} step="0.01" value={used} onChange={(e) => setUsed(e.target.value)} /></Field>
          <Field label="For"><input placeholder="Abhyanga" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
        </div>
        <button className="btn" disabled={busy}>Take from stock</button>
      </form>
      <section>
        <h2>Batches</h2>
        <Loaded from={batches}>
          {(list) => list.length ? (
            <ul className="rows">{list.map((b) => (
              <li key={b.id}>
                <span><b>{b.qty} {level.unit}</b><small>{[b.batch_no && `Batch ${b.batch_no}`, b.expiry && `Expires ${date(b.expiry)}`].filter(Boolean).join(" · ") || "No batch details"}</small></span>
                <button className="quiet" onClick={() => { setBatch(b); setCount(String(b.qty)); }}>Correct</button>
              </li>
            ))}</ul>
          ) : <p className="empty">Nothing on the shelf.</p>}
        </Loaded>
      </section>
      {batch && (
        <form onSubmit={(e) => run(e, () => must(db.rpc("count_stock", { p_batch: batch.id, p_qty: Number(count), p_note: reason })))}>
          <h2>Correct {batch.batch_no ? `batch ${batch.batch_no}` : "this batch"}</h2>
          <div className="pair">
            <Field label="Really on the shelf"><input type="number" inputMode="decimal" required min={0} step="0.01" value={count} onChange={(e) => setCount(e.target.value)} /></Field>
            <Field label="Reason"><input required placeholder="Broken, expired, miscounted" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          </div>
          <button className="btn" disabled={busy}>Save count</button>
        </form>
      )}
      <Problem>{error}</Problem>
    </Dialog>
  );
}

function Purchases() {
  const { can } = useMe();
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<Purchase | null>(null);
  const [mode, setMode] = useState("bank");
  const [reason, setReason] = useState("");
  const { busy, error, save } = useSave();
  const purchases = useLoad<Purchase[]>(() => must(db.from("purchases").select("*").order("purchase_date", { ascending: false }).order("created_at", { ascending: false }).limit(limit)), String(limit));
  const run = (e: FormEvent, work: () => Promise<unknown>) => { e.preventDefault(); void save(work).then((ok) => { if (ok) { setOpen(null); setReason(""); void purchases.reload(); } }); };
  return (
    <Loaded from={purchases}>
      {(list) => (
        <>
          {!list.length && <p className="empty">No purchases yet.</p>}
          <ul className="rows">
            {list.map((p) => (
              <li key={p.id} className={p.void_reason ? "off" : undefined}>
                <button className="fill" onClick={() => setOpen(p)}>
                  <span><b>{p.supplier}</b><small>{[date(p.purchase_date), p.invoice_no && `Invoice ${p.invoice_no}`].filter(Boolean).join(" · ")}</small></span>
                  <span className="sum"><b>{money(p.total)}</b>{p.void_reason ? <small>Removed</small> : !p.paid_on && <small className="red">Not paid</small>}</span>
                </button>
              </li>
            ))}
          </ul>
          {list.length === limit && <button className="btn line" onClick={() => setLimit(limit + 50)}>Show older purchases</button>}
          {open && (
            <Dialog title={open.supplier} onClose={() => setOpen(null)}>
              <p>{money(open.total)} on {date(open.purchase_date)}. {open.void_reason ? `Removed: ${open.void_reason}` : open.paid_on ? `Paid ${date(open.paid_on)}.` : "Not paid yet."}</p>
              {!open.paid_on && !open.void_reason && (
                <form onSubmit={(e) => run(e, () => must(db.rpc("pay_purchase", { p_purchase: open.id, p_mode: mode })))}>
                  <Field label="Paid by"><Mode bank value={mode} onChange={setMode} /></Field>
                  <button className="btn" disabled={busy}>Mark paid today</button>
                </form>
              )}
              {can("cancel") && !open.void_reason && (
                <form onSubmit={(e) => run(e, () => must(db.rpc("void_purchase", { p_purchase: open.id, p_reason: reason })))}>
                  <Field label="Entered by mistake? Give the reason" hint="This also takes its medicines off the shelf."><input required value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
                  <button className="btn line" disabled={busy}>Remove purchase</button>
                </form>
              )}
              <Problem>{error}</Problem>
            </Dialog>
          )}
        </>
      )}
    </Loaded>
  );
}
