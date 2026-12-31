"use client";
import { useState } from "react";
import { ItemForm } from "@/components/ItemForm";
import { Head, Loaded } from "@/components/ui";
import { db, type Item, must } from "@/lib/db";
import { money } from "@/lib/format";
import { useLoad } from "@/lib/hooks";

export default function Fees() {
  const [kind, setKind] = useState<Item["kind"]>("service");
  const [text, setText] = useState("");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const items = useLoad<Item[]>(() => must(db.from("items").select("*").order("category").order("name")));
  return (
    <>
      <Head title="Fees"><button className="btn" onClick={() => setEditing("new")}>New {kind}</button></Head>
      <div className="tabs">
        <button aria-pressed={kind === "service"} onClick={() => setKind("service")}>Services</button>
        <button aria-pressed={kind === "medicine"} onClick={() => setKind("medicine")}>Medicines</button>
      </div>
      <Loaded from={items}>
        {(all) => {
          const list = all.filter((i) => i.kind === kind && i.name.toLowerCase().includes(text.trim().toLowerCase()));
          const groups = [...new Set(list.map((i) => i.category))];
          const unset = all.filter((i) => i.kind === kind && i.active && i.price === null).length;
          return (
            <>
              <input className="search" type="search" aria-label="Search" placeholder={`Search ${kind}s`} value={text} onChange={(e) => setText(e.target.value)} />
              {unset > 0 && <p className="soft">{unset} {unset === 1 ? `${kind} has` : `${kind}s have`} no {kind === "service" ? "fee" : "price"} yet. Tap one to set it.</p>}
              {!list.length && <p className="empty">{text ? "Nothing matches." : "No medicines yet. Add the ones you sell or use."}</p>}
              {groups.map((g) => (
                <section key={g}>
                  <h2>{g || "Other"}</h2>
                  <ul className="rows">
                    {list.filter((i) => i.category === g).map((i) => (
                      <li key={i.id} className={i.active ? undefined : "off"}>
                        <button className="fill" onClick={() => setEditing(i)}>
                          <span><b>{i.name}</b><small>{[i.minutes && `${i.minutes} minutes`, i.unit, !i.active && "not in use"].filter(Boolean).join(" · ")}</small></span>
                          <span className="sum">{i.price === null ? <small className="red">Not set</small> : <b>{money(i.price)}</b>}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </section>
              ))}
              {editing && (
                <ItemForm item={editing === "new" ? undefined : editing} kind={kind} categories={[...new Set(all.filter((i) => i.kind === kind && i.category).map((i) => i.category))]}
                  onClose={() => setEditing(null)} onSaved={() => { setEditing(null); void items.reload(); }} />
              )}
            </>
          );
        }}
      </Loaded>
    </>
  );
}
