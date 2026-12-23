import { useCallback, useEffect, useRef, useState } from "react";
import { byId, empty, type Entry, type Entries } from "./library";

type State = "saving" | "saved" | "error" | "conflict";
const prefix = "mlcrypto:crypto-notes:v1:";
function stored(id: string): Entry {
  const data = localStorage.getItem(prefix + id);
  if (data === null) return empty;
  const note: Entry = JSON.parse(data);
  if (!note || typeof note.body !== "string" || typeof note.read !== "boolean" ||
      !Number.isSafeInteger(note.version)) throw new Error("Unexpected saved note format");
  return note;
}
const same = (a: Entry, b: Entry) => a.read === b.read && a.body === b.body;
const flush = () => {}; // Edits are written synchronously, including before a page change.

export function useNotes() {
  const [entries, setEntries] = useState<Entries>({});
  const [states, setStates] = useState<Record<string, State>>({});
  const [loading, setLoading] = useState<"opening" | "ready" | "error">("opening");
  const current = useRef<Entries>({});
  const saved = useRef<Entries>({});
  const conflicts = useRef<Entries>({});
  const pending = useRef(new Set<string>());

  const publish = useCallback((id: string, note: Entry, state: State) => {
    current.current[id] = note;
    setEntries({...current.current});
    setStates(old => ({ ...old, [id]: state }));
  }, []);

  const load = useCallback(() => {
    try {
      const all = Object.fromEntries(Array.from(byId.keys(), id => [id,stored(id)]));
      current.current = {...all};
      saved.current = {...all};
      setEntries(all);
      setLoading("ready");
    } catch {setLoading("error");}
  }, []);

  useEffect(() => {
    load();
    function sync(e: StorageEvent) {
      if (!e.key?.startsWith(prefix)) return;
      const id = e.key.slice(prefix.length);
      if (!byId.has(id)) return;
      try {
        const latest = stored(id);
        if (pending.current.has(id) && !same(latest,current.current[id])) {
          conflicts.current[id] = latest;
          publish(id,current.current[id],"conflict");
        } else {
          pending.current.delete(id);
          delete conflicts.current[id];
          saved.current[id] = latest;
          publish(id,latest,"saved");
        }
      } catch {publish(id,current.current[id] || empty,"error");}
    }
    function warn(e: BeforeUnloadEvent) {
      if (!pending.current.size) return;
      e.preventDefault();
      e.returnValue = true;
    }
    window.addEventListener("storage",sync);
    window.addEventListener("beforeunload",warn);
    return () => {
      window.removeEventListener("storage",sync);
      window.removeEventListener("beforeunload",warn);
    };
  },[load,publish]);

  function save(id: string) {
    const draft = current.current[id];
    pending.current.add(id);
    try {
      const base = saved.current[id] || empty;
      const previous = stored(id);
      if (!same(base,previous) && !same(draft,previous)) {
        conflicts.current[id] = previous;
        publish(id,draft,"conflict");
        return false;
      }
      const next = {...draft, version:previous.version+1,updated:Date.now()};
      localStorage.setItem(prefix + id, JSON.stringify(next));
      saved.current[id] = next;
      delete conflicts.current[id];
      pending.current.delete(id);
      publish(id,next,"saved");
      return true;
    } catch {publish(id,draft,"error");return false;}
  }

  function edit(id: string, change: Partial<Pick<Entry,"read"|"body">>, _immediate = true) {
    if (loading !== "ready" || !byId.has(id)) return false;
    current.current[id] = {...(current.current[id] || empty), ...change};
    return save(id);
  }

  function resolve(id: string, keepDraft: boolean) {
    const other = conflicts.current[id];
    if (!other) return;
    delete conflicts.current[id];
    saved.current[id] = other;
    if (keepDraft) save(id);
    else {
      pending.current.delete(id);
      publish(id,other,"saved");
    }
  }
  return {entries,states,loading,load,edit,save,flush,resolve,conflict:(id:string)=>conflicts.current[id]};
}
