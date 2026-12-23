import { getDocument, GlobalWorkerOptions, TextLayer } from "./pdf.min.js";

GlobalWorkerOptions.workerSrc = new URL("./pdf.worker.min.js", import.meta.url).href;

// Only hold canvases for nearby pages, including for the 248-page paper.
export function openReader(container, url, changePage, onError) {
  const file = getDocument({url, standardFontDataUrl: new URL("./standard_fonts/", import.meta.url).href, isEvalSupported:false});
  let ended = false, zoom = 1, width = 0, doc, ratio, observer, resize, current = 1;
  const pages = [];
  const pending = new Map();
  const stride = () => width * ratio + 12;
  const scroll = () => {
    if (!width || !doc) return;
    const next = Math.max(1,Math.min(doc.numPages,1 + Math.floor((container.scrollTop + container.clientHeight * .33) / stride())));
    if (next !== current) {
      current = next;
      changePage(next);
    }
  };
  function release(node) {
    const job = pending.get(node);
    pending.delete(node);
    job?.draw?.cancel();
    job?.layer?.cancel();
    node.replaceChildren();
  }
  async function render(node) {
    if (!width || pending.has(node) || ended) return;
    const job = {};
    pending.set(node, job);
    const live = () => !ended && pending.get(node) === job;
    try {
      const page = await doc.getPage(Number(node.dataset.page));
      if (!live()) return;
      const scale = width / page.getViewport({scale:1}).width;
      const viewport = page.getViewport({scale});
      const density = Math.min(Math.max(devicePixelRatio,1.75),2.5,2600 / width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(viewport.width * density);
      canvas.height = Math.floor(viewport.height * density);
      job.draw = page.render({canvas, viewport, transform:[density,0,0,density,0,0]});
      await job.draw.promise;
      if (!live()) return;
      node.replaceChildren(canvas);
      const text = document.createElement("div");
      text.className = "textLayer";
      text.style.setProperty("--total-scale-factor", String(scale));
      node.append(text);
      job.layer = new TextLayer({container:text, viewport, textContentSource:page.streamTextContent()});
      await job.layer.render();
    } catch {
      if (live() && !node.querySelector("canvas")) onError();
    }
  }
  function size() {
    if (!doc || !ratio || !container.clientWidth || ended) return;
    const next = Math.round((container.clientWidth - 24) * zoom);
    if (width === next) return;
    const position = width ? container.scrollTop / stride() : 0;
    width = next;
    observer.disconnect();
    for (const node of pending.keys()) release(node);
    for (const node of pages) {
      node.style.width = width+"px";
      node.style.height = width*ratio+"px";
      observer.observe(node);
    }
    container.scrollTop = position * stride();
    container.scrollLeft = Math.max(0,(container.scrollWidth-container.clientWidth)/2);
  }
  file.promise.then(async pdf => {
    if (ended) return;
    doc = pdf;
    const first = (await pdf.getPage(1)).getViewport({scale:1});
    if (ended) return;
    ratio = first.height / first.width;
    observer = new IntersectionObserver(events => {
      for (const e of events) {
        if (e.isIntersecting) render(e.target);
        else release(e.target);
      }
    }, { root:container, rootMargin:"420px 0px" });
    for (let n=1;n<=pdf.numPages;n++) {
      const node = document.createElement("div");
      node.className = "sheet";
      node.dataset.page = n;
      node.setAttribute("aria-label","Page "+n);
      pages.push(node);
    }
    container.replaceChildren(...pages);
    container.addEventListener("scroll",scroll,{passive:true});
    resize = new ResizeObserver(size);
    resize.observe(container);
    size();
  }).catch(() => {if (!ended) onError();});
  return {
    scale(factor) {zoom = factor; size();},
    jump(n) {if (width) container.scrollTop = (n-1)*stride();},
    close() {
      ended = true;
      observer?.disconnect();
      resize?.disconnect();
      container.removeEventListener("scroll",scroll);
      for (const node of pending.keys()) release(node);
      container.replaceChildren();
      file.destroy().catch(()=>{});
    }
  };
}
