"use client";

import type { EvidenceDecision } from "@/lib/evidence";
import { ExternalLink, ShieldCheck, AlertTriangle, CheckCircle2, XCircle } from "lucide-react";

export function EvidencePanel({ decision, symbol }: { decision: EvidenceDecision; symbol: string }) {
  const tone = decision.action === "COMPRAR" ? "text-emerald-300 border-emerald-700 bg-emerald-950/40" : decision.action === "REDUZIR / VENDER" ? "text-rose-300 border-rose-700 bg-rose-950/40" : "text-amber-300 border-amber-700 bg-amber-950/30";
  return (
    <section className="rounded-3xl border border-slate-700 bg-slate-900/95 p-6 shadow-xl space-y-5" aria-label={`Parecer fundamentado ${symbol}`}>
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-800 pb-4">
        <div><div className="text-[11px] font-bold tracking-widest text-indigo-300">PARECER FUNDAMENTADO · AÇÃO {symbol}</div><h2 className="mt-1 text-2xl font-black text-white">Comprar, vender ou esperar?</h2><p className="mt-1 text-xs text-slate-400">Critérios verificáveis, hipótese contrária e referências. Não é research publicado por um banco.</p></div>
        <div className={`rounded-xl border px-4 py-2 text-center ${tone}`}><div className="text-lg font-black">{decision.action}</div><div className="text-[10px]">Cobertura: {decision.coverage}</div></div>
      </div>
      <div className={`rounded-xl border p-4 text-sm leading-relaxed ${tone}`}>{decision.why}</div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-slate-950 p-4"><h3 className="flex items-center gap-2 text-sm font-bold text-white"><ShieldCheck className="h-4 w-4 text-emerald-400" /> O que tem de se confirmar</h3><ul className="mt-2 list-disc space-y-2 pl-4 text-xs text-slate-300">{decision.conditions.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
        <div className="rounded-xl border border-rose-900/50 bg-rose-950/10 p-4"><h3 className="flex items-center gap-2 text-sm font-bold text-white"><AlertTriangle className="h-4 w-4 text-rose-400" /> O que pode invalidar a tese</h3><ul className="mt-2 list-disc space-y-2 pl-4 text-xs text-slate-300">{decision.countercase.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      </div>
      <div><h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Teste dos cinco critérios</h3><div className="mt-2 grid gap-2 md:grid-cols-2">{decision.checks.map(c => <div key={c.label} className="flex gap-2 rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs">{c.passed ? <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" /> : <XCircle className="h-4 w-4 shrink-0 text-amber-400" />}<div><b className="text-slate-100">{c.label}</b><div className="mt-1 text-slate-400">{c.explanation}</div></div></div>)}</div></div>
      <div><h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">Factos, origem e interpretação</h3><div className="mt-2 grid gap-2 md:grid-cols-2">{decision.facts.map((fact, i) => <div key={i} className="rounded-lg border border-slate-800 bg-slate-950 p-3 text-xs"><div className="font-bold text-white">{fact.claim}</div><div className="mt-1 text-slate-200">{fact.observation}</div><div className="mt-1 text-slate-400">{fact.interpretation}</div><div className="mt-2 text-[10px] text-slate-500">Fonte: {fact.url ? <a href={fact.url} target="_blank" rel="noopener noreferrer" className="text-blue-300 underline">{fact.source} ↗</a> : fact.source} · observado em {fact.asOf}</div></div>)}</div></div>
      <div className="rounded-xl border border-amber-800/60 bg-amber-950/20 p-4 text-xs text-amber-100"><b>Limites importantes:</b><ul className="mt-2 list-disc space-y-1 pl-4">{decision.caveats.map((x, i) => <li key={i}>{x}</li>)}</ul></div>
      <div className="text-xs text-slate-400"><b className="text-white">Como investigar como um profissional (referências públicas, não opiniões sobre {symbol}):</b><div className="mt-2 space-y-2">{decision.references.map(r => <div key={r.url}><a href={r.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-300 underline">{r.title}<ExternalLink className="h-3 w-3" /></a><span className="ml-2">{r.note}</span></div>)}</div></div>
    </section>
  );
}
