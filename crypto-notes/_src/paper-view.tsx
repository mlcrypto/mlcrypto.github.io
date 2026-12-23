"use client";
import { useEffect, useRef, useState } from "react";
import { Minus, Plus, ChevronLeft, ChevronRight } from "lucide-react";
import type { Paper } from "./library";

type Viewer = { scale: (factor:number) => void; jump: (page:number) => void; close: () => void };

export default function PaperView({ paper }: { paper:Paper }) {
  const [page,setPage] = useState(1);
  const [error,setError] = useState(false);
  const [zoom,setZoom] = useState(100);
  const [input,setInput] = useState<string|null>(null);
  const root = useRef<HTMLDivElement>(null);
  const reader = useRef<Viewer|null>(null);

  useEffect(() => {
    let mounted = true;
    import("./pdfjs/reader.js").then(({openReader}) => {
      if (!mounted || !root.current) return;
      reader.current = openReader(root.current, paper.pdf, setPage, () => setError(true));
    }).catch(() => { if (mounted) setError(true); });
    return () => { mounted = false; reader.current?.close(); reader.current = null; };
  }, [paper.pdf]);

  function jump(to:number) {
    setInput(null);
    if (Number.isInteger(to) && to >= 1 && to <= paper.pages) reader.current?.jump(to);
  }
  function adjust(value:number) {
    setZoom(value);
    reader.current?.scale(value / 100);
  }
  return <>
    <div className="pdfTools">
      <div>
        <button disabled={page===1} aria-label="Previous page" title="Previous page" onClick={() => jump(page-1)}><ChevronLeft size={17}/></button>
        <input aria-label="Page number" inputMode="numeric" value={input ?? page}
          onChange={e=>setInput(e.target.value)} onFocus={e=>e.currentTarget.select()}
          onKeyDown={e=>{ if(e.key==="Enter") e.currentTarget.blur(); if(e.key==="Escape") setInput(null); }}
          onBlur={()=>{if(input!==null) jump(Number(input));}}/>
        <span>/ {paper.pages}</span>
        <button disabled={page===paper.pages} aria-label="Next page" title="Next page" onClick={() => jump(page+1)}><ChevronRight size={17}/></button>
      </div>
      <div>
        <button disabled={zoom<=75} aria-label="Zoom out" title="Zoom out" onClick={()=>adjust(zoom-25)}><Minus size={16}/></button>
        <button className="zoom" aria-label="Fit to width" title="Fit to width" onClick={()=>adjust(100)}>{zoom}%</button>
        <button disabled={zoom>=250} aria-label="Zoom in" title="Zoom in" onClick={()=>adjust(zoom+25)}><Plus size={16}/></button>
      </div>
    </div>
    {error && <p className="flash">Preview unavailable. <a href={paper.pdf} target="_blank" rel="noreferrer">Open the PDF</a></p>}
    <div className="pdfPages" hidden={error} ref={root} tabIndex={0} role="region" aria-label={"PDF of " + paper.title} />
  </>;
}
