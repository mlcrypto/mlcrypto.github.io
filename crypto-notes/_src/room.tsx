"use client";

import { useEffect, useRef, useState } from "react";
import {
  Check, ChevronLeft, ChevronRight, Download, FileText,
  Search, SquarePen, X, Maximize2, Minimize2, NotebookPen, BookOpen, CheckCheck,
} from "lucide-react";
import Backups from "./backups";
import PaperView from "./paper-view";
import { useNotes } from "./use-notes";
import { byId, countPages, empty, papers, type Entries, type Paper } from "./library";

const filterLinks = { "All papers": "#library", "New": "#new", "With notes": "#notes", "Read": "#read" } as const;
type Kind = keyof typeof filterLinks;
const kinds = Object.keys(filterLinks) as Kind[];
const hasNotes = (entries: Entries, p: Paper) => Boolean(entries[p.id]?.body.trim());
const pathFor = (p: Paper) => "#paper-" + p.id;
const isMatch = (value: string) => value.toLowerCase().replaceAll("’", "'").replace(/\s+/g, " ").trim();

function exportNotes(list: Paper[], entries: Entries, single = false) {
  const contents = list.map(p => {
    const note = entries[p.id] ?? empty;
    return [
      "## " + p.title,
      "[Note " + p.id + "](" + p.source + ") · " + p.pages + " pages · " + (note.read ? "Read" : "Unread"),
      note.body || "",
    ].join("\n\n");
  });
  const text = "# Anthropic Crypto Notes\n\n" + contents.join("\n\n---\n\n") + "\n";
  const url = URL.createObjectURL(new Blob([text], { type: "text/markdown;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = single ? "crypto-note-" + list[0].id + ".md" : "crypto-notes.md";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 20000);
}

function Cover({paper}: {paper: Paper}) {
  return <span aria-hidden="true" className="cover" style={{backgroundImage: "url(./art/" + papers.indexOf(paper) + ".svg)"}}/>;
}

function Meta({paper}: {paper: Paper}) {
  return <div className="meta">
    <a className="number" href={paper.source} target="_blank" rel="noopener noreferrer"
      title="View on GitHub">#{paper.id}</a><span className="separator"/><span>{paper.pages} pages</span>
  </div>;
}

function ReadButton({paper, read, disabled, toggle, full = false}: {
  paper: Paper; read: boolean; disabled: boolean; toggle: () => void; full?: boolean;
}) {
  const action = read ? "Mark as unread" : "Mark as read";
  return <button className={"mark" + (full ? " full" : "")} aria-pressed={read}
    aria-label={action + " · " + paper.title} title={action} onClick={toggle} disabled={disabled}>
    <span className="ring"><Check size={14} strokeWidth={2.5}/></span>
    {full && (read ? "Read" : "Mark as read")}
  </button>;
}

function PaperLink({ paper, label = "PDF" }: {paper: Paper; label?: string}) {
  return <a className="pdfLink" href={paper.pdf} target="_blank" rel="noopener noreferrer"
    aria-label={"Open PDF · " + paper.title} title="Open PDF in a new tab">
    <FileText size={17}/>{label}
  </a>;
}

export default function ReadingRoom() {
  const notes = useNotes();
  const { entries, states, loading, flush } = notes;
  const ready = loading === "ready";
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Kind>("All papers");
  const [active, setActive] = useState("");
  const activePaper = byId.get(active);
  const search = useRef<HTMLInputElement>(null);
  const lastY = useRef(0);
  const lastPaper = useRef("");
  const [expanded, setExpanded] = useState(false);
  const [mobilePDF, setMobilePDF] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const current = entries[active] ?? empty;
  const progress = states[active];
  const failure = Object.keys(states).find(id => states[id] === "error" || states[id] === "conflict");
  const wordCount = current.body.match(/\S+/g)?.length ?? 0;

  useEffect(() => {
    function change() {
      const selected = kinds.find(kind => filterLinks[kind] === location.hash);
      if (selected) setFilter(selected);
      const id = location.hash.replace(/^#paper-/, "");
      const next = byId.get(id);
      if (next && !lastPaper.current) lastY.current = window.scrollY;
      flush();
      setExpanded(false);
      setMobilePDF(false);
      setActive(next?.id || "");
      document.title = (next?.title || "Reading list") + " · Crypto Notes";
      const returning = lastPaper.current && !next;
      lastPaper.current = next?.id || "";
      requestAnimationFrame(() => window.scrollTo(0, returning ? lastY.current : 0));
    }
    change();
    window.addEventListener("hashchange", change);
    return () => window.removeEventListener("hashchange", change);
  }, [flush]);

  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if (e.key === "/" && !active && !e.metaKey && !e.ctrlKey && e.target !== search.current) {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === "Escape" && e.target === search.current) {
        setQuery("");
        search.current?.blur();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "s" && active) {
        e.preventDefault();
        flush();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, [active, flush]);

  function chooseFilter(kind: Kind) {
    setFilter(kind);
    if (location.hash !== "#connect-backup") {
      history.replaceState(history.state, "", filterLinks[kind]);
    }
  }

  const groups: Record<Kind, Paper[]> = {
    "All papers": papers,
    "New": papers.filter(p => p.added),
    "With notes": papers.filter(p => hasNotes(entries, p)),
    "Read": papers.filter(p => entries[p.id]?.read),
  };
  const term = isMatch(query);
  const results = groups[filter].filter(p =>
    !term || isMatch(p.title + " #" + p.id + " " + (entries[p.id]?.body || "")).includes(term)
  );
  const currentIndex = activePaper ? papers.indexOf(activePaper) : -1;
  const conflict = notes.conflict(active);
  const flash = loading === "error" ?
    <div className="flash" role="alert">Browser storage is unavailable. Enable site storage to use notes. <button onClick={() => notes.load()}>Try again</button></div> :
    failure && failure !== active ?
    <div className="flash" role="alert">Note #{failure} has unsaved changes. <a href={"#paper-" + failure}>Review note</a></div> : null;

  return <>
    <header className="mast"><div className="wrap top">
      <a className="brand" href="#library"><span className="logo" aria-hidden="true"/>Crypto Notes</a>
      <div className="headerRight">
        <Backups entries={entries} edit={notes.edit} ready={ready} blocked={Boolean(failure)}/>
        <button className="export" onClick={() => exportNotes(papers, entries)} disabled={!ready}
          aria-label="Export notes" title="Download the reading list and all notes as Markdown"><Download size={16}/><span>Export notes</span></button>
      </div>
    </div></header>
    {flash}
    {!activePaper ? <main className="wrap library">
      <section className="heading">
        <div>
          <h1>Reading list</h1>
          <p>{papers.length} papers <span>·</span> {countPages} pages <span>·</span> Anthropic, December 2026</p>
        </div>
        <div className="wave" aria-hidden="true" />
      </section>
      <div className="controls">
        <div className="filters" role="group" aria-label="Filter papers">
          {kinds.map(kind => <button key={kind} aria-pressed={filter === kind} onClick={() => chooseFilter(kind)}>
            {kind} <span>{groups[kind].length}</span>
          </button>)}
        </div>
        <div className="search">
          <Search size={18}/>
          <input placeholder="Search papers or notes" aria-label="Search papers or notes" ref={search} value={query}
            onChange={e => setQuery(e.target.value)}/>
          {query ? <button aria-label="Clear search" onClick={() => {setQuery(""); search.current?.focus();}}><X size={16}/></button> :
          <kbd>/</kbd>}
        </div>
      </div>
      <ul className="papers">
        {results.map(p => {
          const entry = entries[p.id] || empty;
          const written = hasNotes(entries, p);
          return <li className="row" key={p.id}>
            <ReadButton paper={p} read={entry.read} disabled={!ready} toggle={() => notes.edit(p.id, {read: !entry.read}, true)}/>
            <a className="artLink" href={pathFor(p)} aria-label={"Notes on " + p.title} tabIndex={-1}><Cover paper={p}/></a>
            <div className="info">
              <h2><a href={pathFor(p)}>{p.title}</a></h2>
              <Meta paper={p}/>
            </div>
            <div className="actions">
              <PaperLink paper={p}/>
              <a className={"noteButton" + (written ? " filled" : "")} href={pathFor(p)}
                aria-label={(written ? "Edit notes" : "Add notes") + " · " + p.title}>
                {written ? <NotebookPen size={16}/> : <SquarePen size={16}/>}
                {written ? "Edit notes" : "Add notes"}
              </a>
            </div>
          </li>;
        })}
      </ul>
      {!results.length && <div className="noResults" aria-live="polite">
        {term ? <Search/> : filter === "Read" ? <BookOpen/> : <NotebookPen/>}
        <h2>{term ? "No matching papers" : filter === "Read" ? "No papers marked as read" : "No notes yet"}</h2>
        <p>{term ? "Try a different title, paper number, or phrase." : filter === "Read" ? "Select the circle beside a paper to mark it as read." : "Choose a paper and select Add notes to start writing."}</p>
        <button className="noteButton" onClick={() => {chooseFilter("All papers");setQuery("");}}>Show all papers</button>
      </div>}
      <footer><a href="https://github.com/anthropics/crypto-notes" target="_blank" rel="noreferrer">Anthropic Crypto Notes on GitHub</a>
        <span>{groups.Read.length} of {papers.length} read</span></footer>
    </main> : <main className="reader wrap">
      <nav className="readerNav" aria-label="Paper navigation">
        <a href={filterLinks[filter]}><ChevronLeft size={17}/>Reading list</a>
        <div>
          {currentIndex > 0 && <a href={pathFor(papers[currentIndex - 1])} aria-label="Previous paper" title="Previous paper"><ChevronLeft size={18}/></a>}
          <span>{currentIndex + 1} of {papers.length}</span>
          {currentIndex < papers.length - 1 && <a href={pathFor(papers[currentIndex + 1])} aria-label="Next paper" title="Next paper"><ChevronRight size={18}/></a>}
        </div>
      </nav>
      <section className="paperHead">
        <Cover paper={activePaper}/>
        <div className="info">
          <h1>{activePaper.title}</h1>
          <Meta paper={activePaper}/>
        </div>
        <ReadButton full paper={activePaper} read={current.read} disabled={!ready}
          toggle={() => notes.edit(active, {read: !current.read}, true)}/>
      </section>
      <div className="switch" role="group" aria-label="Reader view">
        <button aria-pressed={!mobilePDF} onClick={() => setMobilePDF(false)}><SquarePen size={16}/>Notes</button>
        <button aria-pressed={mobilePDF} onClick={() => setMobilePDF(true)}><FileText size={16}/>Paper</button>
        <PaperLink paper={activePaper} label="Open PDF"/>
      </div>
      <div className={"workspace" + (expanded ? " expanded" : "") + (mobilePDF ? " showPDF" : "")}>
        <section className="paper">
          <div className="bar"><h2><FileText size={18}/>Paper</h2><PaperLink paper={activePaper} label="Open PDF"/></div>
          <PaperView key={active} paper={activePaper}/>
        </section>
        <section className="editor">
          <div className="bar">
            <h2><SquarePen size={17}/>My notes</h2>
            <div className="tools">
              <button aria-label="Download this note" title="Download this note as Markdown" disabled={!ready}
                onClick={() => exportNotes([activePaper], entries, true)}><Download size={17}/></button>
              <button className="enlarge" aria-label={expanded ? "Show paper" : "Expand notes"} title={expanded ? "Show paper" : "Expand notes"}
                onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={17}/> : <Maximize2 size={17}/>}</button>
            </div>
          </div>
          {conflict && <aside className="conflict" role="alert">
            <strong>This note changed in another tab.</strong>
            <details><summary>Review the saved version</summary>
              <p>{conflict.read ? "Read" : "Unread"}</p><pre>{conflict.body || "Empty note"}</pre></details>
            <div><button onClick={() => notes.resolve(active, false)}>Use saved version</button>
              <button onClick={() => notes.resolve(active, true)}>Keep my changes</button></div>
          </aside>}
          <textarea ref={editor} key={active} aria-label={"My notes on " + activePaper.title} disabled={!ready}
            placeholder={ready ? "Write your notes here…" : loading === "error" ? "Notes unavailable" : "Loading notes…"}
            value={current.body} maxLength={250000} onChange={e => notes.edit(active, {body:e.target.value})}
            onBlur={flush}/>
          <div className="saveBar">
            <span role="status">{!ready ? "" : progress === "error" ?
              <button className="retry" onClick={() => notes.save(active)}>Save failed · Retry</button> :
              conflict ? "Unsaved changes" : progress === "saving" ? "Saving…" :
              current.version ? <><CheckCheck size={16}/>Saved in this browser</> : "Autosaves in this browser"}</span>
            <span>{current.body.length >= 250000 ? "Character limit reached" : wordCount + (wordCount === 1 ? " word" : " words")}</span>
          </div>
        </section>
      </div>
    </main>}
  </>;
}
