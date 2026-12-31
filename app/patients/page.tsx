"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PatientForm } from "@/components/PatientForm";
import { Head, Loaded } from "@/components/ui";
import { db, must, type Patient } from "@/lib/db";
import { useLoad } from "@/lib/hooks";

export default function Patients() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [limit, setLimit] = useState(50);
  const [adding, setAdding] = useState(false);
  const patients = useLoad<Patient[]>(() => {
    const q = db.from("patients").select("*").order("name").limit(limit);
    return must(text.trim() ? q.ilike("search", `%${text.trim()}%`) : q);
  }, `${text}|${limit}`);
  return (
    <>
      <Head title="Patients"><button className="btn" onClick={() => setAdding(true)}>New patient</button></Head>
      <section>
        <input className="search" type="search" aria-label="Search patients" placeholder="Search by name or phone" value={text} onChange={(e) => setText(e.target.value)} />
        <Loaded from={patients}>
          {(list) => list.length ? (
            <>
              <ul className="rows">{list.map((p) => <li key={p.id}><Link className="fill" href={`/patients/view/?id=${p.id}`}><span><b>{p.name}</b><small>{[p.phone, p.place].filter(Boolean).join(" · ")}</small></span></Link></li>)}</ul>
              {list.length === limit && <button className="btn line" onClick={() => setLimit(limit + 50)}>Show more</button>}
            </>
          ) : <p className="empty">{text ? "No patient matches." : "No patients yet."}</p>}
        </Loaded>
      </section>
      {adding && <PatientForm name={text.trim()} onClose={() => setAdding(false)} onSaved={(p) => router.push(`/patients/view/?id=${p.id}`)} />}
    </>
  );
}
