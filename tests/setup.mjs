// A throwaway Postgres in memory, with the few parts of Supabase the migration relies on.
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";

const root = new URL("../supabase/", import.meta.url);

export async function database() {
  const db = new PGlite();
  await db.exec(readFileSync(new URL("supabase-shim.sql", import.meta.url), "utf8"));
  for (const file of readdirSync(new URL("migrations/", root)).sort()) await db.exec(readFileSync(new URL(`migrations/${file}`, root), "utf8"));
  await db.exec(readFileSync(new URL("seed.sql", root), "utf8"));
  return db;
}

/** Runs one statement as a signed-in user, the way the app does. */
export async function as(db, user, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: user })]);
    await tx.exec(`set local role ${user ? "authenticated" : "anon"}`);
    return (await tx.query(sql, params)).rows;
  });
}
