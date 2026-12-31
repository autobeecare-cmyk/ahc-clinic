import { useState } from "react";
import type { Item } from "@/lib/db";
import { money } from "@/lib/format";

/** Type a few letters, tap to add. `left` shows how much of a medicine is on the shelf. */
export function ItemPicker({ items, left, label, onPick }: { items: Item[]; left?: Map<string, number>; label: string; onPick: (i: Item) => void }) {
  const [text, setText] = useState("");
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? items.filter((i) => words.every((w) => `${i.name} ${i.category}`.toLowerCase().includes(w))).slice(0, 20) : [];
  return (
    <div>
      <input className="search" type="search" aria-label={label} placeholder={label} value={text} onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Enter") return;
          e.preventDefault();
          if (found[0]) { onPick(found[0]); setText(""); }
        }} />
      {words.length > 0 && (
        <div className="pick">
          {found.map((i) => (
            <button key={i.id} type="button" onClick={() => { onPick(i); setText(""); }}>
              <span>{i.name}{i.kind === "medicine" && left && <small> · {left.get(i.id) ?? 0} {i.unit} left</small>}</span>
              <span>{i.price === null ? <small>no fee set</small> : money(i.price)}</span>
            </button>
          ))}
          {!found.length && <p className="empty" style={{ padding: 14 }}>Nothing found.</p>}
        </div>
      )}
    </div>
  );
}
