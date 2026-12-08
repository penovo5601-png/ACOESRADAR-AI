"use client";

import type { ResearchBrief, ResearchLayer, LayerStatus } from "@/lib/research";
import { Layers3, ExternalLink, FileCheck2, CircleHelp, AlertTriangle } from "lucide-react";

function tone(s: LayerStatus) {
  return s === "FAVORÁVEL" ? "border-emerald-800/60 bg-emerald-950/20 text-emerald-300" : s === "DESFAVORÁVEL" ? "border-rose-800/60 bg-rose-950/20 text-rose-300" : s === "CAUTELA" ? "border-amber-800/60 bg-amber-950/20 text-amber-300" : "border-slate-700 bg-slate-800/40 text-slate-400";
}
function LayerCard({ layer }: { layer: ResearchLayer }) {
  return (
    <article className="rounded-2xl border border-slate-800 bg-slate-950 p-4 space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 className="text-sm font-bold text-white">{layer.name}</h4><span className={`rounded-lg border px-2 py-0.5 text-[10px] font-bold ${tone(layer.status)}`}>{layer.status}</span></div>
      <p className="text-xs leading-relaxed text-slate-200">{layer.finding}</p>
      <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-2 text-[11px] leading-relaxed text-slate-400"><span className="font-semibold text-slate-300">Limite: </span>{layer.limitation}</div>
      <div className="flex flex-wrap gap-2 pt-1 text-[10px] text-slate-400">
        <span className="rounded-md border border-slate-800 px-2 py-1">{layer.role}</span>
        {layer.evidence.map((source,i) => source.url ? <a key={i} href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-md border border-blue-900/60 bg-blue-950/30 px-2 py-1 text-blue-300 hover:underline"><span className="truncate max-w-[260px]">{source.label}</span><ExternalLink className="h-3 w-3 shrink-0" />{source.date && <span className="text-slate-500">{source.date.slice(0, 10)}</span>}</a> : <span key={i} className="px-2 py-1">{source.label}</span>)}
      </div>
    </article>
  );
}

export function ResearchPanel({ brief }: { brief: ResearchBrief }) {
  return (
    <section className="rounded-3xl border border-indigo-900/50 bg-slate-900/90 p-6 shadow-xl space-y-5" aria-label="Camadas de investigação da ação">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4"><div><div className="inline-flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-indigo-300"><Layers3 className="h-4 w-4" /> Investigação em camadas</div><h2 className="mt-1 text-xl font-black text-white">O que sabemos, o que falta e como isso pesa</h2></div><span className="text-[11px] text-slate-500">Consulta: {new Date(brief.asOf).toLocaleString("pt-PT")}</span></div>
      <p className="rounded-xl border border-indigo-800/50 bg-indigo-950/30 p-4 text-xs leading-relaxed text-indigo-100">{brief.synthesis}</p>
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">{brief.layers.map(l => <LayerCard key={l.id} layer={l} />)}</div>
      {brief.unresolved.length > 0 && <div className="rounded-xl border border-amber-800/50 bg-amber-950/20 p-4"><h3 className="flex items-center gap-2 text-xs font-bold text-amber-200"><CircleHelp className="h-4 w-4" /> O que ainda precisa de validação</h3><ul className="mt-2 list-disc pl-4 space-y-1 text-[11px] text-slate-300">{brief.unresolved.map((x,i)=><li key={i}>{x}</li>)}</ul></div>}
      <p className="flex gap-2 text-[11px] leading-relaxed text-slate-400"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />{brief.disclosure}</p>
    </section>
  );
}
