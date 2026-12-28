"use client";
import { useState } from "react";
import { Modal, Notice, SearchSelect } from "./ui";
import { parseCatalogueCsv, isResultType } from "@/lib/catalogue-import";

const fields = ["Test code", "Parameter", "Result type"];
export function ResultTypeImport({ onSave, onClose }: { onSave: (rows: object[]) => Promise<void>; onClose: () => void }) {
  const [csv,setCsv] = useState<string[][]>([]);
  const [columns,setColumns] = useState(["","",""]);
  const [message,setMessage] = useState("");
  const [busy,setBusy] = useState(false);
  const mapped = csv.slice(1).map(row => ({
    code:row[Number(columns[0])], name:row[Number(columns[1])], resultType:row[Number(columns[2])]?.toLowerCase(),
  }));
  const ready = columns.every(Boolean) && new Set(columns).size === 3;
  const invalid = mapped.findIndex(row => !row.code || !row.name || !isResultType(row.resultType));
  return <Modal title="Import parameter result types" onClose={onClose}>
    <div className="stack">
      <label>Catalogue CSV<input type="file" accept=".csv,text/csv" onChange={async e=>{
        const file=e.target.files?.[0]; setCsv([]); setMessage("");
        if (!file) return;
        try {
          if (file.size>1024*1024) throw new Error("Choose a CSV smaller than 1 MB");
          const data=parseCatalogueCsv(await file.text());
          const names=data[0].map(h=>h.toLowerCase().replace(/[^a-z]/g,""));
          setColumns([["code","testcode"],["parameter","parametername","name"],["resulttype","kind"]].map(aliases=>{
            const index=names.findIndex(h=>aliases.includes(h)); return index<0 ? "" : String(index);
          }));
          setCsv(data);
        } catch(error) { setMessage((error as Error).message); }
      }}/></label>
      {csv.length>0 && fields.map((label,i)=><SearchSelect key={label} label={label} value={columns[i]}
        onChange={value=>setColumns(columns.map((col,j)=>j===i?value:col))}
        options={csv[0].map((name,j)=>({id:String(j),name}))}/>)}
      {ready && csv.length>0 && <p>{invalid>=0 ? `Check row ${invalid+2}: enter a test code, parameter and numeric, text, mixed or options.` : `${mapped.length} parameter ${mapped.length === 1 ? "row" : "rows"} ready to import.`}</p>}
      <Notice message={message} error/>
      <div className="form-actions"><button onClick={onClose}>Cancel</button>
        <button className="primary" disabled={busy || !ready || !mapped.length || invalid>=0} onClick={async()=>{
          setBusy(true); try { await onSave(mapped); } catch(error) { setMessage((error as Error).message); } finally { setBusy(false); }
        }}>Save result types</button></div>
    </div>
  </Modal>;
}
