import papers from "./papers.json";

export type Paper = (typeof papers)[number];
export type Entry = { body: string; read: boolean; version: number; updated: number };
export type Entries = Record<string, Entry>;
export const empty: Entry = { body: "", read: false, version: 0, updated: 0 };
export const byId = new Map(papers.map(p => [p.id, p]));
export const countPages = papers.reduce((n, paper) => n + paper.pages, 0);
export { papers };
