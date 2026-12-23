import { useCallback, useEffect, useRef, useState } from "react";
import { Cloud, CloudCheck, Download, Upload, X } from "lucide-react";
import { capture, parseSnapshot, readFile, download, type Snapshot } from "./backup-format";
import { type Entries, type Entry } from "./library";

// Pin the authorized dashboard origin without publishing its personal address.
const allowed = "d4b639eb201db32db419b00462aed5aa8f6f44c10798bc922c3914a8f4a8c0ae";
const countLabel=(n:number,label:string)=>n+" "+label+(n===1?"":"s");
const storageKey = "mlcrypto:backup-dashboard-v1";
async function trusted(origin:string) {
  if (location.origin==="http://127.0.0.1:5188") return origin==="http://127.0.0.1:5193";
  if (location.origin!=="https://mlcrypto.mit.edu" || !origin.startsWith("https://")) return false;
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(origin));
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")===allowed;
}

export default function Backups({entries, edit, ready, blocked}:{
  entries:Entries; edit:(id:string,change:Partial<Pick<Entry,"body"|"read">>)=>boolean;
  ready:boolean; blocked:boolean;
}) {
  const box=useRef<HTMLDialogElement>(null);
  const input=useRef<HTMLInputElement>(null);
  const [invitation,setInvitation]=useState("");
  const [dashboard,setDashboard]=useState("");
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
    if (connected && window.opener && !window.opener.closed) window.opener.postMessage({type,...data},connected);
  },[connected]);
  const trigger=useCallback(()=>{
    last.current="";
    setManual(i=>i+1);
  },[]);
  const disconnect=useCallback(()=>{
    send("cn:disconnect");
    clearTimeout(timeout.current);
    setConnected("");setStatus("");setBusy(false);last.current="";pending.current=false;
  },[send]);
  useEffect(()=>{
    try {
      const value=localStorage.getItem(storageKey);
      if (value) void trusted(value).then(ok=>{if(ok)setDashboard(value);});
    } catch {}
    if (location.hash==="#connect-backup" && window.opener) {
      // This signal carries no content. The opener is verified before any data leaves this tab.
      window.opener.postMessage({type:"cn:ready"},"*");
    }
  },[]);
  useEffect(()=>{
    async function receive(e:MessageEvent) {
      if (!window.opener || e.source!==window.opener) return;
      const msg=e.data;
      if (!connected && msg?.type==="cn:hello" && location.hash==="#connect-backup") {
        if (await trusted(e.origin)) {
          setInvitation(e.origin);show();
        }
        return;
      }
      if (!connected || e.origin!==connected) return;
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
        setStatus(msg.type==="cn:saved"?"Backed up on "+new Date(msg.created).toLocaleString():
          msg.type==="cn:empty"?"Waiting for your first note or read mark.":"Backup failed. Retry or download a copy.");
      }
    }
    window.addEventListener("message",receive);
    return ()=>window.removeEventListener("message",receive);
  },[connected,show,trigger,disconnect]);

  useEffect(()=>{
    if (!connected) return;
    const check=window.setInterval(()=>{
      if (!window.opener || window.opener.closed) disconnect();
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
    setDashboard(invitation);
    try {localStorage.setItem(storageKey,invitation);}catch{}
    window.opener.postMessage({type:"cn:connected"},invitation);
    setConnected(invitation);setInvitation("");setFeedback("");
    history.replaceState(null,"",location.pathname+location.search);
    box.current?.close();
  }
  function decline() {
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
  const ok=status.startsWith("Backed up");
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
          <p>Automatic server backups are on while both tabs are open. Keep the backup dashboard open as you write.</p>
          <p role="status">{busy?"Backing up…":status}</p>
          <div className="backupActions">
            <button className="noteButton" onClick={trigger} disabled={busy||blocked}>Back up now</button>
            <button className="export" onClick={()=>window.opener?.focus()}>View history</button>
            <button onClick={disconnect}>Disconnect</button>
          </div>
        </> : <>
          <p>Notes save in this browser. Download a JSON copy to recover notes and reading progress on another device.</p>
          {dashboard ? <a className="noteButton" href={dashboard+"/backups"} target="_blank" rel="noopener noreferrer">Open private backup dashboard</a> :
            <p>For server backups, connect this browser from your private Crypto Notes backup dashboard.</p>}
        </>}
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
      {feedback && <p role="status">{feedback}</p>}
    </dialog>
  </>;
}
