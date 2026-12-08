import type { StockFullAnalysis } from "./stockApi";

export interface EvidencePoint {
  claim: string;
  observation: string;
  source: string;
  url: string | null;
  asOf: string;
  interpretation: string;
}
export interface EvidenceDecision {
  action: "COMPRAR" | "ESPERAR" | "REDUZIR / VENDER";
  coverage: "Suficiente" | "Limitada" | "Insuficiente";
  title: string;
  why: string;
  conditions: string[];
  countercase: string[];
  facts: EvidencePoint[];
  checks: { label: string; passed: boolean; explanation: string }[];
  caveats: string[];
  references: { title: string; url: string; note: string }[];
}

/**
 * Parecer conservador: uma previsão estatística não é uma recomendação institucional.
 * Todos os números provêm de velas e métricas observadas; não citamos um banco sem
 * relatório individual, datado e acessível sobre este título.
 */
export function buildEvidenceDecision(s: StockFullAnalysis): EvidenceDecision {
  const g = s.guide;
  const f = s.fundamentalReport;
  const sc = s.scenario;
  const t = s.technical;
  const now = new Date().toISOString();
  const lastCandle = s.history.at(-1)?.date ?? "data desconhecida";
  const yahooUrl = `https://finance.yahoo.com/quote/${encodeURIComponent(s.symbol)}/history/`;
  const tradingUrl = `https://www.tradingview.com/symbols/${encodeURIComponent(s.symbol.replace(/\./g, "-"))}/financials-overview/`;
  const facts: EvidencePoint[] = [];
  const add = (claim: string, observation: string, source: string, url: string | null, asOf: string, interpretation: string) => facts.push({ claim, observation, source, url, asOf, interpretation });

  add("Tendência diária (6 meses)", `${g.trend.label} · ${g.trend.change6mPct > 0 ? "+" : ""}${g.trend.change6mPct}% · ${g.trend.contacts} pontos de contacto`, `OHLC ${s.candleSource}`, yahooUrl, lastCandle, g.trend.confirmed ? "≥3 contactos: padrão confirmado pelo critério do guia." : "Menos de 3 contactos: tendência ainda não confirmada.");
  add("Médias móveis e regime", `Preço ${s.currentPrice.toFixed(2)} ${s.currency} · MM20 ${g.movingAverages.mm20.toFixed(2)} · MM50 ${g.movingAverages.mm50.toFixed(2)} · ADX ${g.oscillator.adx}`, `OHLC ${s.candleSource}`, yahooUrl, lastCandle, g.movingAverages.signal);
  add("Ponto de invalidação", `Suporte ${g.levels.support} · resistência ${g.levels.resistance} ${s.currency}`, `OHLC ${s.candleSource}`, yahooUrl, lastCandle, `A hipótese altista perde validade se perder o suporte com fecho confirmado; a baixista perde força se superar a resistência.`);
  if (f.available) {
    const per = g.fundamentals.per;
    add("Avaliação relativa", `P/E ${per?.toFixed(1) ?? "N/D"} vs mediana de pares ${g.fundamentals.peerMedian.per?.toFixed(1) ?? "N/D"}; ROE ${g.fundamentals.roe?.toFixed(1) ?? "N/D"}%`, "TradingView (scanner financeiro)", tradingUrl, now, g.fundamentals.verdict + `. ${g.fundamentals.peers.filter(p => !p.isSelf).length} pares selecionados por setor/região; múltiplos não bastam isoladamente.`);
    add("Valor intrínseco — cenários, não cotação", `Graham ${f.intrinsic.graham?.toFixed(2) ?? "N/D"}; Modelo EPS descontado ${f.intrinsic.dcf?.toFixed(2) ?? "N/D"}; valor justo composto ${f.intrinsic.average?.toFixed(2) ?? "N/D"} ${s.currency}`, "TradingView + fórmulas explícitas do site", tradingUrl, now, `O modelo EPS não é um DCF de FCF; depende de hipóteses de crescimento, taxa de desconto e múltiplo terminal. Margem de segurança ${f.intrinsic.marginOfSafetyPct?.toFixed(1) ?? "N/D"}%. Não é preço-alvo da Goldman Sachs/JPMorgan.`);
  }
  if (s.news.freshCount > 0) add("Notícias ≤72h", `${s.news.freshCount} recentes · ${s.news.staleCount} antigas sem peso · impacto ${s.news.scoreImpact > 0 ? "+" : ""}${s.news.scoreImpact} pontos`, "Yahoo Finance + Google Notícias", null, now, "Sentimento lexical de manchetes, não leitura do conteúdo completo; não constitui recomendação.");

  const checks = [
    { label: "Velas reais e recentes", passed: s.candleSource !== "sintética" && s.history.length >= 150 && (sc.stats.lastCandleAgeDays ?? 99) <= 5, explanation: `${s.history.length} sessões, última vela ${lastCandle}, fonte ${s.candleSource}.` },
    { label: "Fundamentos observados", passed: f.available, explanation: f.available ? `Nota ${f.overallGrade} (${f.overallScore}/100); ${f.summary}` : "Indisponíveis — não estimar PER, ROE ou valor justo por suposição." },
    { label: "Regime e nível de entrada confirmados", passed: g.trend.kind === "BULLISH" && g.trend.confirmed && g.movingAverages.light === "VERDE", explanation: `${g.trend.label} (${g.trend.contacts} contactos); ${g.movingAverages.signal}.` },
    { label: "Semáforo do guia favorável", passed: g.semaforo.greens >= 4 && g.semaforo.reds === 0, explanation: `${g.semaforo.greens} verdes / ${g.semaforo.reds} vermelhos — ${g.semaforo.decision}.` },
    { label: "Validação histórica favorável", passed: (sc.backtest.reliability === "A" || sc.backtest.reliability === "B") && sc.validation.grade === "Validação Forte", explanation: `${sc.backtest.reliabilityLabel}; ${sc.validation.passed}/${sc.validation.total} verificações.` },
  ];
  const buy = checks.every(c => c.passed) && sc.final.direction === "SOBE" && sc.final.confidence >= 60;
  const sell = !buy && g.semaforo.reds >= 3 && g.trend.kind === "BEARISH" && g.movingAverages.light === "VERMELHO" && sc.final.direction === "DESCE" && sc.stats.bars >= 150;
  const action = buy ? "COMPRAR" : sell ? "REDUZIR / VENDER" : "ESPERAR";
  const coverage = !checks[0].passed || !f.available ? "Insuficiente" : checks.filter(c => c.passed).length >= 3 ? "Suficiente" : "Limitada";
  const countercase = [
    `A hipótese de subida falha se a ação fechar abaixo do suporte ${g.levels.support} ${s.currency} com volume significativo.`,
    `O cenário baixista merece revisão se o preço fechar acima da resistência ${g.levels.resistance} ${s.currency}.`,
    ...sc.validation.contradictions,
    ...(f.available && f.balance.score < 45 ? [`Balanço frágil: nota ${f.balance.grade} (${f.balance.score}/100).`] : []),
  ];
  const caveats = [
    "Nenhum banco de investimento emitiu aqui uma recomendação: sem relatório datado e identificado, não atribuímos opinião a Goldman Sachs ou J.P. Morgan.",
    "O modelo não foi validado externamente nem calibrado como previsão fiável; percentuais Monte Carlo dependem de hipóteses e não garantem o resultado.",
    "A estimativa de valor intrínseco é sensível às hipóteses; o modelo EPS não é FCFF/FCFE. Validar com relatórios e cenários alternativos.",
    "Cotações de fontes públicas podem ser atrasadas; confirmação com bolsa, relatório de resultados e comunicações da emitente antes de transacionar.",
    ...(coverage !== "Suficiente" ? ["Cobertura limitada: o mais prudente é aguardar dados suficientes e confirmação dos sinais."] : []),
  ];
  const why = action === "COMPRAR"
    ? `Os dados observados convergem: ${g.trend.label.toLowerCase()} confirmada (${g.trend.contacts} contactos), médias móveis favoráveis, ${g.semaforo.greens} sinais verdes sem vermelhos, fundamentais observados e validação histórica ${sc.backtest.reliability}. A entrada continua condicionada ao suporte e à gestão do risco.`
    : action === "REDUZIR / VENDER"
      ? `Convergência baixista: tendência de seis meses, médias e ${g.semaforo.reds} sinais vermelhos; a redução limita a exposição à quebra do suporte. Não vender automaticamente por uma única vela.`
      : `Os critérios de compra não estão todos confirmados (${checks.filter(c => c.passed).length}/${checks.length} aprovados). Mesmo que uma simulação aponte ${sc.final.direction.toLowerCase()}, a evidência não justifica uma ordem de compra ou venda firme. Esperar é uma decisão fundamentada.`;
  return {
    action, coverage, title: `${action} — parecer do método do guia, não recomendação de banco`, why,
    conditions: action === "COMPRAR"
      ? [`Confirmar fecho acima de MM20 ${g.movingAverages.mm20} ${s.currency} sem perder suporte ${g.levels.support}.`, `Antes de executar, validar cotação e eventos da empresa; definir stop de risco abaixo do suporte (guia: ${g.exitPlan.stopLoss} ${s.currency}).`]
      : action === "REDUZIR / VENDER" ? [`Confirmar fecho abaixo do suporte ${g.levels.support} ${s.currency}.`, `Se fechar acima de ${g.levels.resistance} ${s.currency}, reavaliar a tese baixista.`]
      : [`Aguardar 4–5 verdes sem ≥2 vermelhos no semáforo, tendência confirmada (≥3 contactos) e validação histórica aceitável.`, `Rever após resultados oficiais ou novo fecho acima de ${g.levels.resistance} ${s.currency}.`],
    countercase, facts, checks, caveats,
    references: [
      { title: "Goldman Sachs — research vs sales notes", url: "https://www.goldmansachs.com/disclaimer/sales-and-trading-invest-rec-disclosures", note: "Distingue opiniões comerciais de investigação independente. Referência metodológica, NÃO recomendação sobre esta ação." },
      { title: "J.P. Morgan AM — hipóteses de mercado de longo prazo", url: "https://am.jpmorgan.com/us/en/asset-management/institutional/insights/portfolio-insights/ltcma/", note: "Horizonte 10–15 anos e classes de ativos: NÃO prevê +6% em dois meses nem recomenda esta ação." },
      { title: "CFA Institute — metodologia FCFF/FCFE", url: "https://www.cfainstitute.org/insights/professional-learning/refresher-readings/2026/free-cash-flow-valuation", note: "Explica um verdadeiro DCF de fluxos de caixa; mostra os limites do modelo simplificado de EPS do site." },
      { title: "SEC — relatórios e filings EDGAR", url: "https://www.sec.gov/search-filings/edgar-application-programming-interfaces", note: "Fonte primária para filings de emitentes dos EUA, quando aplicável." },
      { title: "BCE — dados de taxas oficiais", url: "https://data-api.ecb.europa.eu/", note: "Contexto de custo do capital da Zona Euro, não uma recomendação de ação." },
      { title: "FRED — séries macro oficiais", url: "https://fred.stlouisfed.org/", note: "Dados económicos históricos, não sinais de compra automáticos." },
    ],
  };
}
