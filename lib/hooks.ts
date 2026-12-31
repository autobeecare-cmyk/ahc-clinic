import { useCallback, useEffect, useRef, useState } from "react";

const words = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong. Try again.");

/** Loads data when the page opens and when `key` changes. A slow old answer never replaces a newer one. */
export function useLoad<T>(load: () => Promise<T>, key = "") {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const latest = useRef(0);
  const loader = useRef(load);
  loader.current = load;
  const reload = useCallback(async () => {
    const mine = ++latest.current;
    try {
      const result = await loader.current();
      if (mine === latest.current) { setData(result); setError(""); }
    } catch (e) {
      if (mine === latest.current) setError(words(e));
    }
  }, []);
  useEffect(() => { void reload(); }, [key, reload]);
  return { data, error, reload };
}

/** Runs a save once at a time and keeps its error message for the form. Resolves to true when it worked. */
export function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const running = useRef(false);
  const save = async (work: () => Promise<unknown>) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setError("");
    try {
      await work();
      return true;
    } catch (e) {
      setError(words(e));
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };
  return { busy, error, save };
}
