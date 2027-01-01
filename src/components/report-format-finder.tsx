"use client";
import { useState } from "react";
import { ArrowRight, Search } from "lucide-react";
import { AppLink } from "./app-link";

export type FormatEntry = {
  href: string;
  title: string;
  specimen: string;
  parameters: string[];
};
const SHOWN = 4;

export function ReportFormatFinder({ formats }: { formats: FormatEntry[] }) {
  const [query, setQuery] = useState("");
  const [specimen, setSpecimen] = useState("");
  const specimens = [...new Set(formats.map((f) => f.specimen))];
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = formats.filter((f) => {
    const text = [f.title, f.specimen, ...f.parameters].join(" ").toLowerCase();
    return (!specimen || f.specimen === specimen) && words.every((w) => text.includes(w));
  });
  return (
    <div className="rs-finder">
      <div className="rs-finder-controls">
        <label className="rs-search">
          <span>Search by test or parameter</span>
          <span className="rs-search-box">
            <Search size={18} aria-hidden="true" />
            <input type="search" value={query} placeholder="Try MCV or creatinine" onChange={(e) => setQuery(e.target.value)} />
          </span>
        </label>
        {query && <button type="button" onClick={e=>{setQuery("");e.currentTarget.parentElement?.querySelector("input")?.focus()}}>Clear search</button>}
        <div className="rs-chips" role="group" aria-label="Filter by specimen">
          {["", ...specimens].map((value) => (
            <button type="button" key={value || "all"} aria-pressed={specimen === value} onClick={() => setSpecimen(value)}>
              {value || "All specimens"}
            </button>
          ))}
        </div>
      </div>
      <p className="rs-count" role="status">
        {matches.length === formats.length ? `${formats.length} formats` : `${matches.length} of ${formats.length} formats`}
      </p>
      <ul className="rs-formats" key={query+"|"+specimen}>
        {matches.map((f) => {
          // A search for a parameter further down the report should show that parameter.
          const hit = words.length ? f.parameters.filter((p) => words.some((w) => p.toLowerCase().includes(w))) : [];
          const shown = [...new Set([...hit, ...f.parameters])].slice(0, SHOWN);
          const more = f.parameters.length - shown.length;
          return (
            <li key={f.href}>
              <AppLink href={f.href}>
                <strong>{f.title}</strong>
                <span className="rs-params">{shown.join(", ")}{more > 0 && ` and ${more} more`}</span>
                <span className="rs-specimen">{f.specimen}</span>
                <ArrowRight size={18} aria-hidden="true" />
              </AppLink>
            </li>
          );
        })}
      </ul>
      {!matches.length && (
        <div className="rs-empty">
          <p>No sample format matches that search.</p>
          <button type="button" onClick={() => { setQuery(""); setSpecimen(""); }}>Show all formats</button>
        </div>
      )}
    </div>
  );
}
