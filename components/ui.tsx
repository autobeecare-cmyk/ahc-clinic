import { type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { modes } from "@/lib/format";

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <label className="field"><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

export const Problem = ({ children }: { children?: string }) => (children ? <p className="problem" role="alert">{children}</p> : null);

export function Mode({ value, onChange, bank }: { value: string; onChange: (mode: string) => void; bank?: boolean }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}>
      {Object.entries(modes).filter(([id]) => bank || id !== "bank").map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>
  );
}

export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="head"><h1>{title}</h1>{children && <div className="actions">{children}</div>}</header>;
}

/** A form in a pop-up. Escape and Close shut it without saving. It sits in <body> because a form cannot hold another form. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return createPortal(
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <header className="head"><h2>{title}</h2><button type="button" className="quiet" onClick={onClose}>Close</button></header>
      {children}
    </dialog>,
    document.body,
  );
}

/** Shows loading, an error with a retry, or the content. */
export function Loaded<T>({ from, children }: { from: { data?: T; error: string; reload: () => void }; children: (data: T) => ReactNode }) {
  return (
    <>
      {from.error && <p className="problem" role="alert">{from.error} <button type="button" className="quiet" onClick={from.reload}>Try again</button></p>}
      {from.data !== undefined ? children(from.data) : !from.error && <p className="empty">Loading…</p>}
    </>
  );
}
