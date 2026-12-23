import { papers, byId, type Entries } from "./library";

export type Copy = { id:string; body:string; read:boolean };
export type Snapshot = { format:"mlcrypto-notes-v1"; notes:Copy[] };
export type Summary = { id:string; created:number; written:number; read:number };

export function parseSnapshot(raw: unknown): Snapshot {
  const data = raw as Snapshot;
  if (data?.format !== "mlcrypto-notes-v1" || !Array.isArray(data.notes) ||
      data.notes.length > papers.length) throw new Error("Choose a Crypto Notes JSON backup.");
  const map = new Map<string, Copy>();
  for (const item of data.notes) {
    if (!item || !byId.has(item.id) || map.has(item.id) ||
        typeof item.body !== "string" || item.body.length > 250000 || typeof item.read !== "boolean") {
      throw new Error("This backup contains an invalid paper or note.");
    }
    map.set(item.id, {id:item.id,body:item.body,read:item.read});
  }
  const notes: Copy[] = [];
  for (const p of papers) {
    const item = map.get(p.id);
    if (item && (item.body || item.read)) notes.push(item);
  }
  return {format:"mlcrypto-notes-v1", notes};
}

export function capture(entries: Entries): Snapshot {
  return parseSnapshot({format:"mlcrypto-notes-v1",notes:papers.map(({id}) =>
    ({id,body:entries[id]?.body ?? "",read:entries[id]?.read ?? false}))});
}

export function download(snapshot: Snapshot, created=Date.now()) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(snapshot,null,2)],{type:"application/json"}));
  link.download = "crypto-notes-" + new Date(created).toISOString().slice(0,19).replaceAll(":","-") + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href),20000);
}

export async function readFile(file: File) {
  if (file.size > 24000000) throw new Error("This file exceeds the backup size limit.");
  const data = await file.text();
  try { return parseSnapshot(JSON.parse(data)); }
  catch { throw new Error("Choose a valid Crypto Notes JSON backup file."); }
}
