"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, useState } from "react";
import { ItemForm } from "@/components/ItemForm";
import { ItemPicker } from "@/components/ItemPicker";
import { useMe } from "@/components/Shell";
import { Field, Head, Loaded, Mode, Problem } from "@/components/ui";
import { db, type Item, must } from "@/lib/db";
import { money, monthEnd, today, uuid } from "@/lib/format";
import { useLoad, useSave } from "@/lib/hooks";

type Line = { key: string; item: Item; batch_no: string; expiry: string; qty: string; cost: string };

export default function AddStock() {
  const router = useRouter();
  const { can } = useMe();
  const opening = useSearchParams().get("opening") === "1";
  const items = useLoad<Item[]>(() => must(db.from("items").select("*").eq("kind", "medicine").eq("active", true).order("name")));
  const [request] = useState(uuid);
  const [lines, setLines] = useState<Line[]>([]);
  const [f, setF] = useState({ supplier: "", invoice_no: "", purchase_date: today(), mode: "bank", paid: true });
  const [adding, setAdding] = useState(false);
  const { busy, error, save } = useSave();
  const add = (item: Item) => setLines((all) => [...all, { key: uuid(), item, batch_no: "", expiry: "", qty: "", cost: "" }]);
  const change = (key: string, part: Partial<Line>) => setLines(lines.map((l) => (l.key === key ? { ...l, ...part } : l)));
  const total = lines.reduce((n, l) => n + Number(l.cost), 0);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(async () => {
      await must(db.rpc("add_stock", { p: {
        ...f, opening, request_id: request,
        lines: lines.map((l) => ({ item_id: l.item.id, batch_no: l.batch_no.trim(), expiry: l.expiry ? monthEnd(l.expiry) : null, qty: Number(l.qty), cost: Number(l.cost) })),
      } }));
      router.push("/stock/");
    });
  };
  return (
    <>
      <Head title={opening ? "Opening stock" : "Add purchase"} />
      {opening && <p>Enter what is already on the shelf. This does not count as money spent.</p>}
      <Loaded from={items}>
        {(list) => (
          <form onSubmit={submit} style={{ gap: 28 }}>
            {!opening && (
              <section>
                <div className="pair">
                  <Field label="Supplier"><input required value={f.supplier} onChange={(e) => setF({ ...f, supplier: e.target.value })} /></Field>
                  <Field label="Their invoice number"><input value={f.invoice_no} onChange={(e) => setF({ ...f, invoice_no: e.target.value })} /></Field>
                  <Field label="Date"><input type="date" required max={today()} value={f.purchase_date} onChange={(e) => setF({ ...f, purchase_date: e.target.value })} /></Field>
                  {f.paid && <Field label="Paid by"><Mode bank value={f.mode} onChange={(mode) => setF({ ...f, mode })} /></Field>}
                </div>
                <label className="check"><input type="checkbox" checked={f.paid} onChange={(e) => setF({ ...f, paid: e.target.checked })} />Already paid</label>
              </section>
            )}
            <section>
              <div className="head"><h2>Medicines</h2>{can("fees") && <button type="button" className="quiet" onClick={() => setAdding(true)}>New medicine</button>}</div>
              <ItemPicker items={list} label="Search a medicine" onPick={add} />
              <ul className="lines buy">
                {lines.map((l) => (
                  <li key={l.key}>
                    <span className="head"><b>{l.item.name}</b><button type="button" className="quiet" aria-label={`Remove ${l.item.name}`} onClick={() => setLines(lines.filter((x) => x.key !== l.key))}>Remove</button></span>
                    <Field label={`Quantity${l.item.unit && ` (${l.item.unit})`}`}><input type="number" inputMode="decimal" required min={0.01} step="0.01" value={l.qty} onChange={(e) => change(l.key, { qty: e.target.value })} /></Field>
                    <Field label="Expiry month"><input type="month" placeholder="2027-03" pattern="\d{4}-(0[1-9]|1[0-2])" value={l.expiry} onChange={(e) => change(l.key, { expiry: e.target.value })} /></Field>
                    <Field label="Batch number"><input value={l.batch_no} onChange={(e) => change(l.key, { batch_no: e.target.value })} /></Field>
                    {!opening && <Field label="Line cost (₹)"><input type="number" inputMode="decimal" required min={0} step="0.01" value={l.cost} onChange={(e) => change(l.key, { cost: e.target.value })} /></Field>}
                  </li>
                ))}
              </ul>
              {!opening && lines.length > 0 && <div className="sums"><div className="strong"><span>Total</span><span>{money(total)}</span></div></div>}
            </section>
            <Problem>{error}</Problem>
            <button className="btn" disabled={busy || !lines.length}>{busy ? "Saving…" : opening ? "Save opening stock" : "Save purchase"}</button>
            {adding && <ItemForm kind="medicine" categories={[...new Set(list.map((i) => i.category).filter(Boolean))]} onClose={() => setAdding(false)} onSaved={(i) => { setAdding(false); add(i); void items.reload(); }} />}
          </form>
        )}
      </Loaded>
    </>
  );
}
