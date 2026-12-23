import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, CloudCheck, Download, Upload, X } from "lucide-react";
import { capture, parseSnapshot, readFile, download, type Snapshot } from "./backup-format";
import { type Entries, type Entry } from "./library";

// A fixed login destination is available before the first backup. Authentication
// stays on the private site, and each message must come from the paired window.
const dashboardOrigin = location.origin === "http://127.0.0.1:5188"
  ? "http://127.0.0.1:5193"
  : "https://crypto-reading-room-vv.vinod-nathan.chatgpt.site";
const dashboardUrl = dashboardOrigin + "/backups";
const countLabel=(n:number,label:string)=>n+" "+label+(n===1?"":"s");

export default function Backups({entries, edit, ready, blocked}:{
  entries:Entries; edit:(id:string,change:Partial<Pick<Entry,"body"|"read">>)=>boolean;
  ready:boolean; blocked:boolean;
}) {
  const box=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [invitation,setInvitation]=useState("");
  const peer=useRef<Window|null>(null);
  const opening=useRef<Window|null>(null);
  const [waiting,setWaiting]=useState(false);
  const [connected,setConnected]=useState("");
  const [status,setStatus]=useState("");
  const [feedback,setFeedback]=useState("");
  const [restore,setRestore]=useState<Snapshot>();
  const [manual,setManual]=useState(0);
  const [busy,setBusy]=useState(false);
  const last=useRef("");
  const sequence=useRef("");
  const timeout=useRef(0);
  const pending=useRef(false);
  const show=useCallback(()=>{if(!box.current?.open)box.current?.showModal();},[]);
  const send=useCallback((type:string, data:Record<string,unknown>={})=>{
    if (connected && peer.current && !peer.current.closed) peer.current.postMessage({type,...data},connected);
  },[connected]);
  const trigger=useCallback(()=>{
    last.current="";
    setManual(i=>i+1);
  },[]);
  const disconnect=useCallback(()=>{
    send("cn:disconnect");
    peer.current=null;
    clearTimeout(timeout.current);
    setConnected("");setStatus("");setBusy(false);last.current="";pending.current=false;
  },[send]);
  function startBackup() {
    if (!ready || blocked) return;
    setFeedback("");setStatus("");
    const dashboard=window.open(dashboardUrl,"_blank");
    if (!dashboard) {
      setFeedback("Allow a new tab for this page, or open the dashboard and choose Connect reading list.");
      return;
    }
    opening.current=dashboard;
    setWaiting(true);
  }
  function cancelConnection() {
    opening.current=null;
    setWaiting(false);
  }
  useEffect(()=>{
    if (!waiting) return;
    const started=Date.now();
    const poll=window.setInterval(()=>{
      if (!opening.current) return;
      if (opening.current.closed || Date.now()-started>120000) {
        cancelConnection();
        setFeedback("The tabs couldn’t connect. In the dashboard, choose Connect reading list, then Allow backup.");
      }
    },1000);
    return ()=>clearInterval(poll);
  },[waiting]);
  useEffect(()=>{
    function receive(e:MessageEvent) {
      if (e.origin!==dashboardOrigin || !e.source) return;
      const msg=e.data;
      if (!connected && opening.current && e.source===opening.current) {
        if (msg?.type==="cn:dashboard") {
          opening.current.postMessage({type:"cn:attach"},dashboardOrigin);
        } else if (msg?.type==="cn:attached") {
          peer.current=opening.current;
          cancelConnection();
          setFeedback("");setBusy(true);setConnected(dashboardOrigin);
        }
        return;
      }
      if (!connected && !opening.current && msg?.type==="cn:hello" &&
          e.source===window.opener && location.hash==="#connect-backup") {
        setInvitation(e.origin);show();
        return;
      }
      if (!connected || e.source!==peer.current) return;
      if (msg?.type==="cn:request") trigger();
      if (msg?.type==="cn:closed") disconnect();
      if (msg?.type==="cn:restore") {
        try {setRestore(parseSnapshot(msg.copy));setFeedback("");show();}
        catch {setFeedback("Invalid backup.");show();}
      }
      if (msg?.sequence!==sequence.current) return;
      if (["cn:saved","cn:failed","cn:empty"].includes(msg?.type)) {
        pending.current=false;
        clearTimeout(timeout.current);
        setBusy(false);
        setStatus(msg.type==="cn:saved"?"Saved on the server · "+new Date(msg.created).toLocaleString():
          msg.type==="cn:empty"?"Connected. Your first note or read mark will be backed up automatically.":"Backup failed. Retry or download a copy.");
      }
    }
    window.addEventListener("message",receive);
    if (!connected && window.opener && location.hash==="#connect-backup") {
      window.opener.postMessage({type:"cn:ready"},dashboardOrigin);
    }
    return ()=>window.removeEventListener("message",receive);
  },[connected,show,trigger,disconnect]);

  useEffect(()=>{
    if (!connected) return;
    const check=window.setInterval(()=>{
      if (!peer.current || peer.current.closed) disconnect();
    },1500);
    return ()=>clearInterval(check);
  },[connected,disconnect]);

  useEffect(()=>{
    if (!connected || !ready) return;
    if (blocked) {setBusy(false);setStatus("Resolve unsaved changes before backing up.");return;}
    const copy=capture(entries);
    const signature=JSON.stringify(copy);
    if (signature===last.current) {setBusy(pending.current);return;}
    setBusy(true);
    const transmit=()=>{
      if (signature===last.current) return;
      last.current=signature;
      sequence.current=crypto.randomUUID();
      pending.current=true;
      setStatus("Saving to server…");
      send("cn:save",{copy,sequence:sequence.current});
      clearTimeout(timeout.current);
      timeout.current=window.setTimeout(()=>{
        if (pending.current) {
          setBusy(false);
          setStatus("No backup confirmation. Reconnect or download a copy.");
        }
      },40000);
    };
    const timer=window.setTimeout(transmit,last.current?2400:0);
    const hidden=()=>{if(document.visibilityState==="hidden")transmit();};
    document.addEventListener("visibilitychange",hidden);
    const leave=()=>{transmit();send("cn:disconnect");};
    window.addEventListener("pagehide",leave);
    return ()=>{
      clearTimeout(timer);
      window.removeEventListener("pagehide",leave);
      document.removeEventListener("visibilitychange",hidden);
    };
  },[entries,ready,blocked,connected,send,manual]);

  function accept() {
    if (!window.opener || window.opener.closed) {
      setInvitation("");setFeedback("The dashboard closed. Choose Save to server to reconnect.");return;
    }
    peer.current=window.opener;
    window.opener.postMessage({type:"cn:connected"},invitation);
    setConnected(invitation);setInvitation("");setFeedback("");
    history.replaceState(null,"",location.pathname+location.search);
    box.current?.close();
  }
  function decline() {
    if (waiting) cancelConnection();
    if (invitation) {
      window.opener?.postMessage({type:"cn:disconnect"},invitation);
      history.replaceState(null,"",location.pathname+location.search);
      setInvitation("");
    }
    setRestore(undefined);
    box.current?.close();
  }
  function merge() {
    if (!restore || !ready || blocked) return;
    let added=0,kept=0,failed=0;
    for (const row of restore.notes) {
      const old=entries[row.id];
      const body=old.body||row.body, read=old.read||row.read;
      if (old.body && row.body && old.body!==row.body) kept++;
      if (old.body!==body || old.read!==read) {
        if (edit(row.id,{body,read})) added++;
        else failed++;
      }
    }
    const summary=countLabel(added,"paper")+" updated. "+countLabel(kept,"different local note")+" kept."+(failed?" "+countLabel(failed,"change")+" could not be saved.":"");
    setFeedback(summary);setRestore(undefined);
    send("cn:restored",{summary});
  }
  const ok=status.startsWith("Saved on the server");
  return <>
    <button className="backupBtn" disabled={!ready} onClick={()=>{setFeedback("");show();}} title={status||"Back up or restore your notebook"}>
      {connected&&ok&&!busy?<CloudCheck size={17}/>:<Cloud size={17}/>}
      {connected ? busy?"Backing up…":ok?"Backed up":status.includes("failed")||status.includes("confirmation")?"Check backup":"Backups" : "Backups"}
    </button>
    <dialog className="backupBox" ref={box} onCancel={decline} aria-labelledby="backup-heading">
      <div className="backupTop">
        <h2 id="backup-heading">{invitation?"Connect server backup":restore?"Restore a backup":"Backups"}</h2>
        <button onClick={decline} aria-label="Close backups"><X size={20}/></button>
      </div>
      {invitation ? <>
        <p>Allow the private Crypto Notes dashboard to save copies of your notes and reading progress? Changes will back up automatically while both tabs stay open.</p>
        <p className="origin">{invitation}</p>
        <div className="backupActions"><button className="noteButton" disabled={!ready||blocked} onClick={accept}>Allow backup</button>
          <button onClick={decline}>Cancel</button></div>
      </> : restore ? <>
        <p>This copy includes {countLabel(restore.notes.filter(row=>row.body).length,"note")} and {countLabel(restore.notes.filter(row=>row.read).length,"read mark")}. Restore fills empty notes and adds read marks. It keeps any text you’ve already written.</p>
        <div className="backupActions"><button className="noteButton" disabled={!ready||blocked} onClick={merge}>Restore missing notes</button>
          <button onClick={()=>setRestore(undefined)}>Cancel</button></div>
      </> : <>
        {connected ? <>
          <h3>Server backup</h3>
          <p>Automatic backups are on while both tabs are open.</p>
          <p role="status">{busy?"Backing up…":status}</p>
          <div className="backupActions">
            <button className="noteButton saveServer" onClick={trigger} disabled={busy||blocked}><Cloud size={17}/>Save to server</button>
            <button className="export" onClick={()=>peer.current?.focus()}>View history</button>
            <button onClick={disconnect}>Disconnect</button>
          </div>
        </> : <>
          <h3>Server backup</h3>
          {waiting ? <>
            <p role="status">Sign in to the private dashboard in the new tab. Your notes will save when it connects.</p>
            <div className="backupActions">
              <button className="noteButton" onClick={()=>opening.current?.focus()}>Go to dashboard</button>
              <button onClick={cancelConnection}>Cancel</button>
            </div>
          </> : <>
            <p>Save your notes and reading progress to the private dashboard. Sign in with the site owner’s account and keep both tabs open for automatic backups.</p>
            <div className="backupActions">
              <button className="noteButton saveServer" disabled={blocked} onClick={startBackup}><Cloud size={17}/>Save to server</button>
              <a className="dashboardLink" href={dashboardUrl} target="_blank" rel="noopener noreferrer">Open backup dashboard</a>
            </div>
          </>}
        </>}
        {feedback && <p role="status">{feedback}</p>}
        <h3 className="fileHeading">File backup</h3>
        <div className="backupActions">
          <button className="export" onClick={()=>download(capture(entries))}><Download size={15}/>Download JSON</button>
          <button className="export" onClick={()=>input.current?.click()}><Upload size={15}/>Restore from file</button>
          <input hidden ref={input} type="file" accept=".json,application/json" onChange={async e=>{
            const f=e.currentTarget.files?.[0];e.currentTarget.value="";
            if (f) try {setRestore(await readFile(f));setFeedback("");}catch{setFeedback("Select a valid Crypto Notes JSON file.");}
          }}/>
        </div>
      </>}
      {blocked && <p role="alert">Resolve unsaved changes before continuing.</p>}
      {feedback && (invitation || restore) && <p role="status">{feedback}</p>}
    </dialog>
  </>;
}
