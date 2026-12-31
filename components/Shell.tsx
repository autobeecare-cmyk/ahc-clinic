"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, type FormEvent, type ReactNode, Suspense, useContext, useEffect, useState } from "react";
import { type Clinic, db, must, type Permission, type Staff } from "@/lib/db";
import { useSave } from "@/lib/hooks";
import { Field, Problem } from "./ui";

type Me = { staff: Staff; clinic: Clinic; can: (p: Permission) => boolean; refresh: () => void };
const Context = createContext<Me | null>(null);
export const useMe = () => useContext(Context)!;

const links: { href: string; label: string; needs?: Permission; phone?: boolean }[] = [
  { href: "/", label: "Today", phone: true },
  { href: "/bills/", label: "Bills", needs: "bill", phone: true },
  { href: "/patients/", label: "Patients", needs: "bill", phone: true },
  { href: "/stock/", label: "Stock", needs: "stock", phone: true },
  { href: "/fees/", label: "Fees", needs: "fees" },
  { href: "/expenses/", label: "Expenses", needs: "money" },
  { href: "/report/", label: "Month report", needs: "money" },
  { href: "/settings/", label: "Settings" },
];

async function loadMe(user: string) {
  const [staff, clinics, permissions] = await Promise.all([
    must(db.from("staff").select("*").eq("user_id", user).eq("active", true)),
    must(db.from("clinics").select("*")),
    must(db.from("role_permissions").select("*")),
  ]);
  const me = staff[0] as Staff | undefined;
  if (!me || !clinics[0]) return null;
  const mine = new Set(permissions.filter((p) => p.role === me.role).map((p) => p.permission));
  return { staff: me, clinic: clinics[0] as Clinic, can: (p: Permission) => mine.has(p) };
}

export function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const [user, setUser] = useState<string | null>(); // undefined while checking, null when signed out
  const [me, setMe] = useState<Awaited<ReturnType<typeof loadMe>>>();
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const { data } = db.auth.onAuthStateChange((_, session) => setUser(session?.user.id ?? null));
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    let current = true;
    setError("");
    if (!user) { setMe(undefined); return; }
    loadMe(user).then((m) => current && setMe(m), (e: Error) => current && setError(e.message));
    return () => { current = false; };
  }, [user, round]);
  useEffect(() => setMenu(false), [path, user]);

  const refresh = () => setRound((n) => n + 1);
  const signOut = () => db.auth.signOut();

  if (user === null) return <SignIn />;
  if (error) return <main className="gate"><Problem>{error}</Problem><button className="btn" onClick={refresh}>Try again</button></main>;
  if (me === null) return (
    <main className="gate"><h1>No access yet</h1><p>This login is not on the clinic’s staff list. Ask the doctor to add your email in Settings.</p><button className="btn line" onClick={signOut}>Sign out</button></main>
  );
  if (!me) return <main className="gate"><p>Loading…</p></main>;

  const shown = links.filter((l) => !l.needs || me.can(l.needs));
  const current = (href: string) => (href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined;
  return (
    <Context value={{ ...me, refresh }}>
      <nav className="side" aria-label="Main">
        <img src="/logo-small.webp" alt={me.clinic.name} width={75} height={106} />
        {shown.map((l) => <Link key={l.href} href={l.href} aria-current={current(l.href)}>{l.label}</Link>)}
        <button onClick={signOut}>Sign out</button>
      </nav>
      <main id="main"><Suspense>{children}</Suspense></main>
      {menu && (
        <div className="more">
          {shown.filter((l) => !l.phone).map((l) => <Link key={l.href} href={l.href} aria-current={current(l.href)}>{l.label}</Link>)}
          <button onClick={signOut}>Sign out</button>
        </div>
      )}
      <nav className="bar" aria-label="Main, phone">
        {shown.filter((l) => l.phone).map((l) => <Link key={l.href} href={l.href} aria-current={current(l.href)}>{l.label}</Link>)}
        <button aria-expanded={menu} onClick={() => setMenu(!menu)}>More</button>
      </nav>
    </Context>
  );
}

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { busy, error, save } = useSave();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void save(() => must<unknown>(db.auth.signInWithPassword({ email, password })));
  };
  return (
    <main className="gate">
      <span className="arch"><img src="/logo-small.webp" alt="Ancient Health Care" width={90} height={127} /></span>
      <h1>Clinic desk</h1>
      <form onSubmit={submit}>
        <Field label="Email"><input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Password"><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Problem>{error}</Problem>
        <button className="btn" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      </form>
    </main>
  );
}
