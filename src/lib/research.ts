import type { StockFullAnalysis } from "./stockApi";

export interface PrimaryFiling { form: string; filedAt: string; documentUrl: string; issuer: string }
export interface MacroObservation { label: string; value: number; unit: string; asOf: string; source: string; url: string }
export interface ExternalContext {
  filings: PrimaryFiling[];
  issuer: string | null;
  primaryStatus: "VERIFICADO" | "NÃO DISPONÍVEL" | "NÃO APLICÁVEL";
  primaryUrl: string | null;
  macro: MacroObservation | null;
  warnings: string[];
}
export type LayerStatus = "FAVORÁVEL" | "CAUTELA" | "DESFAVORÁVEL" | "SEM DADOS";
export interface ResearchLayer {
  id: string;
  name: string;
  status: LayerStatus;
  finding: string;
  limitation: string;
  evidence: { label: string; url: string | null; date: string | null }[];
  role: "DIRECIONAL" | "RISCO / CONTEXTO" | "VERIFICAÇÃO";
}
export interface ResearchBrief {
  asOf: string;
  symbol: string;
  layers: ResearchLayer[];
  unresolved: string[];
  synthesis: string;
  disclosure: string;
  external: ExternalContext;
}

const UA = process.env.SEC_USER_AGENT || "StockResearchDemo research-contact@example.com";
const cache = new Map<string, { at: number; value: unknown }>();
async function getCachedJson(url: string, ttl: number): Promise<any> {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < ttl) return hit.value;
  const r = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json" }, signal: AbortSignal.timeout(7000), next: { revalidate: Math.ceil(ttl / 1000) } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json(); cache.set(url, { at: Date.now(), value: j }); return j;
}

async function getSecFilings(symbol: string): Promise<Pick<ExternalContext,"filings"|"issuer"|"primaryStatus"|"primaryUrl">> {
  const browse = `https://www.sec.gov/edgar/search/#/q=${encodeURIComponent(symbol)}`;
  const mapping = await getCachedJson("https://www.sec.gov/files/company_tickers.json", 24 * 3600_000);
  const entry: { cik_str: number; ticker: string; title: string } | undefined = Object.values(mapping).find((row: any) => String(row.ticker).toUpperCase() === symbol) as any;
  if (!entry) return { filings: [], issuer: null, primaryStatus: "NÃO DISPONÍVEL", primaryUrl: browse };
  const cik = String(entry.cik_str).padStart(10, "0");
  const j = await getCachedJson(`https://data.sec.gov/submissions/CIK${cik}.json`, 30 * 60_000);
  const recent = j?.filings?.recent;
  const filings: PrimaryFiling[] = [];
  if (recent?.form && recent?.filingDate && recent?.accessionNumber) {
    for (let i = 0; i < recent.form.length && filings.length < 6; i++) {
      const form = String(recent.form[i]);
      if (!["10-K", "10-Q", "20-F", "6-K", "8-K", "40-F"].includes(form)) continue;
      const accession = String(recent.accessionNumber[i]).replace(/-/g, "");
      const filename = String(recent.primaryDocument?.[i] || "");
      if (!filename || !/^[-.\w]+$/.test(filename)) continue;
      filings.push({ form, filedAt: String(recent.filingDate[i]), documentUrl: `https://www.sec.gov/Archives/edgar/data/${entry.cik_str}/${accession}/${filename}`, issuer: entry.title });
    }
  }
  return { filings, issuer: entry.title, primaryStatus: filings.length ? "VERIFICADO" : "NÃO DISPONÍVEL", primaryUrl: `https://www.sec.gov/edgar/browse/?CIK=${entry.cik_str}` };
}

async function getMacro(currency: string): Promise<MacroObservation | null> {
  if (currency === "EUR") {
    const url = "https://data-api.ecb.europa.eu/service/data/FM/B.U2.EUR.4F.KR.MRR_FR.LEV?format=csvdata&lastNObservations=1";
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 24 * 3600 } });
    if (!r.ok) return null;
    const lines = (await r.text()).trim().split(/\r?\n/);
    const header = lines[0]?.split(",") || [];
    const row = lines.at(-1)?.split(",") || [];
    const date = row[header.indexOf("TIME_PERIOD")]; const value = Number(row[header.indexOf("OBS_VALUE")]);
    if (!date || !Number.isFinite(value)) return null;
    return { label: "Taxa de refinanciamento principal do BCE", value, unit: "%", asOf: date, source: "Banco Central Europeu (BCE)", url };
  }
  if (currency === "USD") {
    const url = "https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS10";
    const r = await fetch(url, { signal: AbortSignal.timeout(6000), next: { revalidate: 24 * 3600 } });
    if (!r.ok) return null;
    const rows = (await r.text()).trim().split(/\r?\n/).slice(-30).reverse();
    const found = rows.map(x => x.split(",")).find(x => x.length === 2 && x[1] !== "." && Number.isFinite(Number(x[1])));
    if (!found) return null;
    return { label: "Yield das Treasuries a 10 anos", value: Number(found[1]), unit: "%", asOf: found[0], source: "FRED / Federal Reserve Bank of St. Louis (DGS10)", url };
  }
  return null;
}

export async function fetchExternalContext(symbol: string, currency: string): Promise<ExternalContext> {
  const us = /^[A-Z][A-Z0-9-]{0,9}$/.test(symbol) && currency === "USD";
  const [primary, macro] = await Promise.allSettled([us ? getSecFilings(symbol) : Promise.resolve(null), getMacro(currency)]);
  const p = primary.status === "fulfilled" ? primary.value : null;
  const m = macro.status === "fulfilled" ? macro.value : null;
  const warnings: string[] = [];
  if (us && !p) warnings.push("SEC/EDGAR indisponível: os resultados e comunicados não foram confirmados em fonte primária nesta consulta.");
  if (!us) warnings.push("Fonte primária da emitente não ligada automaticamente a este ticker: confirmar o relatório de contas no sítio oficial da empresa/bolsa.");
  if (!m) warnings.push("Taxa macro oficial não disponível nesta consulta: o contexto macroeconómico não entra no sinal.");
  return { filings: p?.filings ?? [], issuer: p?.issuer ?? null, primaryStatus: us ? p?.primaryStatus ?? "NÃO DISPONÍVEL" : "NÃO APLICÁVEL", primaryUrl: p?.primaryUrl ?? null, macro: m, warnings };
}

export function buildResearchBrief(s: StockFullAnalysis, external: ExternalContext): ResearchBrief {
  const date = s.history.at(-1)?.date ?? null;
  const priceUrl = `https://finance.yahoo.com/quote/${encodeURIComponent(s.symbol)}/history/`;
  const tvUrl = `https://www.tradingview.com/symbols/${encodeURIComponent(s.symbol.replace(/\./g,"-"))}/financials-overview/`;
  const layers: ResearchLayer[] = [];
  const add = (id: string, name: string, status: LayerStatus, finding: string, limitation: string, evidence: ResearchLayer["evidence"], role: ResearchLayer["role"]) => layers.push({ id, name, status, finding, limitation, evidence, role });
  const guide = s.guide;
  add("price", "Preço e estrutura (6 meses)", guide.trend.kind === "BULLISH" && guide.trend.confirmed ? "FAVORÁVEL" : guide.trend.kind === "BEARISH" ? "DESFAVORÁVEL" : "CAUTELA", `${guide.trend.label}; ${guide.trend.change6mPct > 0 ? "+" : ""}${guide.trend.change6mPct}% em 6 meses; ${guide.trend.contacts} contactos; suporte ${guide.levels.support} / resistência ${guide.levels.resistance} ${s.currency}.`, "Padrões e suportes são estimados a partir de OHLC; não são garantia de continuação.", [{ label: `Velas OHLC (${s.candleSource})`, url: priceUrl, date }], "DIRECIONAL");
  add("indicators", "Confluência técnica", guide.movingAverages.light === "VERDE" && guide.oscillator.light === "VERDE" ? "FAVORÁVEL" : guide.movingAverages.light === "VERMELHO" && guide.oscillator.light === "VERMELHO" ? "DESFAVORÁVEL" : "CAUTELA", `${guide.movingAverages.signal}. ADX ${guide.oscillator.adx.toFixed(1)}: ${guide.oscillator.chosen} → ${guide.oscillator.signal}. ${guide.semaforo.greens} verdes / ${guide.semaforo.reds} vermelhos.`, "Indicadores derivados do mesmo preço são correlacionados: não são provas independentes.", [{ label: "OHLC + cálculos do guia", url: priceUrl, date }], "DIRECIONAL");
  const f = s.fundamentalReport;
  add("business", "Qualidade do negócio e balanço", !f.available ? "SEM DADOS" : f.profitability.score >= 65 && f.balance.score >= 55 ? "FAVORÁVEL" : f.profitability.score < 40 || f.balance.score < 40 ? "DESFAVORÁVEL" : "CAUTELA", f.available ? `Rentabilidade ${f.profitability.grade} (${f.profitability.score}/100), crescimento ${f.growth.grade}, balanço ${f.balance.grade}; ROE ${guide.fundamentals.roe?.toFixed(1) ?? "N/D"}%.` : "Métricas fundamentais não recebidas; não se infere a saúde da empresa.", "Rácios podem variar por setor; verificar números e período no relatório de contas da emitente.", f.available ? [{ label: "TradingView (dados agregados)", url: tvUrl, date: null }] : [], "VERIFICAÇÃO");
  const peers = guide.fundamentals.peers.filter(p => !p.isSelf).length;
  add("valuation", "Preço relativo e valor intrínseco", !f.available ? "SEM DADOS" : peers < 2 ? "CAUTELA" : guide.fundamentals.light === "VERDE" && f.intrinsic.status === "Subavaliada" ? "FAVORÁVEL" : guide.fundamentals.light === "VERMELHO" ? "DESFAVORÁVEL" : "CAUTELA", f.available ? `P/E ${guide.fundamentals.per?.toFixed(1) ?? "N/D"} vs mediana do setor ${guide.fundamentals.peerMedian.per?.toFixed(1) ?? "N/D"}; ${peers} pares; modelos de valor intrínseco: ${f.intrinsic.status}.` : "Sem rácios verificados.", "DCF e Graham dependem de hipóteses; preço justo NÃO é uma cotação nem um preço-alvo de banco.", [{ label: "TradingView: emitente e pares", url: tvUrl, date: null }], "VERIFICAÇÃO");
  const recent = s.news.items.filter(x => !x.isStale);
  add("news", "Notícias e catalisadores ≤72h", !recent.length ? "SEM DADOS" : s.news.score >= 12 ? "FAVORÁVEL" : s.news.score <= -12 ? "DESFAVORÁVEL" : "CAUTELA", recent.length ? `${recent.length} manchetes recentes (${s.news.positive} favoráveis / ${s.news.negative} desfavoráveis); ${s.news.staleCount} antigas sem impacto.` : "Sem notícias recentes verificáveis; não deduzir que não existem riscos.", "Sentimento lexical de manchetes, sem leitura dos artigos; não substituir comunicados da empresa.", recent.slice(0, 4).map(x => ({ label: `${x.source}: ${x.title}`, url: x.link, date: x.publishedAt })), "RISCO / CONTEXTO");
  add("filings", "Resultados e comunicados oficiais", external.primaryStatus === "VERIFICADO" ? "CAUTELA" : "SEM DADOS", external.filings.length ? `${external.issuer}: ${external.filings.slice(0, 3).map(x => `${x.form} de ${x.filedAt}`).join("; ")}. Documentos disponíveis para leitura; o site não interpreta automaticamente o seu conteúdo.` : external.primaryStatus === "NÃO APLICÁVEL" ? "Para esta bolsa, consultar o relatório e os factos relevantes na emitente e no regulador local." : "SEC/EDGAR não confirmou documentos nesta consulta.", "Existência de um filing não significa notícia positiva ou negativa. Ler contas, notas e guidance antes de decidir.", [...external.filings.slice(0, 4).map(x => ({ label: `${x.form} · ${x.filedAt}`, url: x.documentUrl, date: x.filedAt as string | null })), ...(external.primaryUrl && !external.filings.length ? [{ label: "Pesquisa SEC EDGAR", url: external.primaryUrl, date: null }] : [])], "VERIFICAÇÃO");
  add("macro", "Taxas e contexto macro", external.macro ? "CAUTELA" : "SEM DADOS", external.macro ? `${external.macro.label}: ${external.macro.value.toFixed(2)}${external.macro.unit} (${external.macro.asOf}).` : "Sem observação oficial disponível para esta moeda.", "Uma taxa isolada não implica comprar/vender; impacto depende de juros, dívida, setor e expectativas já refletidas no preço.", external.macro ? [{ label: external.macro.source, url: external.macro.url, date: external.macro.asOf }] : [], "RISCO / CONTEXTO");
  const e = s.evidence;
  const unresolved = [...external.warnings, ...e.checks.filter(c => !c.passed).map(c => c.label + ": " + c.explanation)];
  const synthesis = `${e.action}: ${e.why} Dos ${layers.length} blocos de investigação, ${layers.filter(l => l.status === "FAVORÁVEL").length} são favoráveis, ${layers.filter(l => l.status === "DESFAVORÁVEL").length} desfavoráveis e ${layers.filter(l => l.status === "SEM DADOS").length} sem dados. Macroeconomia e documentos oficiais funcionam como validação/contexto, não como sinais fabricados.`;
  return { asOf: new Date().toISOString(), symbol: s.symbol, layers, unresolved, synthesis, disclosure: "Investigação independente e limitada às fontes citadas. Não há acesso automático ao research proprietário de bancos nem recomendação institucional sobre este ticker. Sem dados, mantém-se SEM DADOS. Nenhum retorno é garantido.", external };
}
