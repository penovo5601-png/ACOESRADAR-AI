export interface ChartAnalysisResult {
  verdict: "SOBE" | "DESCE" | "NEUTRO";
  verdictLabel: string;
  verdictEmoji: string;
  verdictBadgeColor: "emerald" | "rose" | "amber";
  confidence: number; // e.g. 82
  trend: "TENDÊNCIA DE ALTA (BULLISH)" | "TENDÊNCIA DE BAIXA (BEARISH)" | "CONSOLIDAÇÃO / LATERAL";
  patternDetected: string;
  patternDescription: string;
  candlestickFormation: string;
  visibleIndicators: string[];
  keyLevels: {
    entryPrice: string;
    stopLoss: string;
    takeProfit1: string;
    takeProfit2: string;
    riskRewardRatio: string;
  };
  technicalSignals: {
    priceAction: string;
    momentum: string;
    volumeProfile: string;
  };
  tradingPlan: string;
  detailedRationale: string;
  source: "AI_VISION" | "PATTERN_ENGINE";
}

export async function analyzeChartImage(
  imageBase64: string,
  symbolHint?: string,
  userApiKey?: string
): Promise<ChartAnalysisResult> {
  const apiKey = userApiKey || process.env.OPENAI_API_KEY;

  if (apiKey) {
    try {
      const gptResult = await callOpenAiVision(imageBase64, apiKey, symbolHint);
      if (gptResult) return gptResult;
    } catch (err) {
      console.warn("OpenAI Vision failed, falling back to algorithmic pattern analyzer:", err);
    }
  }

  // Leitor real de píxeis: reconstrói a série de preços a partir da imagem e lê tendência, velas, níveis e padrões
  try {
    return await runPixelChartAnalysis(imageBase64, symbolHint);
  } catch (err) {
    console.error("Pixel chart analysis failed:", err);
    return {
      verdict: "NEUTRO", verdictLabel: "SEM DADOS SUFICIENTES — NÃO É POSSÍVEL ANALISAR",
      verdictEmoji: "⚖️", verdictBadgeColor: "amber", confidence: 0,
      trend: "CONSOLIDAÇÃO / LATERAL", patternDetected: "Não identificado",
      patternDescription: "A imagem não pôde ser analisada. Não inferimos padrões a partir do nome ou bytes do ficheiro.",
      candlestickFormation: "Não identificada", visibleIndicators: [],
      keyLevels: { entryPrice: "N/D", stopLoss: "N/D", takeProfit1: "N/D", takeProfit2: "N/D", riskRewardRatio: "N/D" },
      technicalSignals: { priceAction: "Dados insuficientes", momentum: "Dados insuficientes", volumeProfile: "Dados insuficientes" },
      tradingPlan: "Não comprar ou vender com base nesta fotografia. Envia um print legível ou consulta a análise por ticker.",
      detailedRationale: "Falha na leitura de píxeis: sem série observável não existe evidência para afirmar SOBE/DESCE, padrões ou níveis de preço.", source: "PATTERN_ENGINE",
    };
  }
}

async function runPixelChartAnalysis(imageBase64: string, symbolHint?: string): Promise<ChartAnalysisResult> {
  const { analyzeChartImage: readPixels } = await import("./chart-image");
  const b64 = imageBase64.includes(",") ? imageBase64.split(",")[1] : imageBase64;
  const buf = Buffer.from(b64, "base64");
  const r = await readPixels(buf, symbolHint ? `${symbolHint}.png` : "grafico.png");
  const m = r.metrics;
  const up = r.verdict === "SUBIR";
  const neutral = r.verdict === "NEUTRO";
  // Padrão: derivado de métricas reais
  let pattern = "Estrutura de tendência", patternDesc = r.headline;
  const recent = m.recentSlopePct, early = m.earlySlopePct;
  if (m.trendR2 > 0.7 && m.trendSlopePct > 0) { pattern = "Canal ascendente (mínimos e máximos cada vez mais altos)"; patternDesc = "Linha de tendência por baixo dos mínimos com ajuste elevado (R² " + m.trendR2.toFixed(2) + "): tendência bullish confirmada."; }
  else if (m.trendR2 > 0.7 && m.trendSlopePct < 0) { pattern = "Canal descendente (máximos e mínimos cada vez mais baixos)"; patternDesc = "Linha de tendência por cima dos máximos com ajuste elevado (R² " + m.trendR2.toFixed(2) + "): tendência bearish confirmada."; }
  else if (early > 8 && Math.abs(recent) < 4) { pattern = "Flag / consolidação após impulso"; patternDesc = "Subida forte seguida de pausa curta: a subida tende a continuar se romper o topo da consolidação."; }
  else if (early < -8 && Math.abs(recent) < 4) { pattern = "Consolidação após queda (possível fundo)"; patternDesc = "Queda seguida de lateralização: só há sinal de compra com quebra da resistência da consolidação."; }
  else if (m.dropFromHighPct > 12 && recent > 6) { pattern = "Reversão em V / double bottom"; patternDesc = "Queda acentuada seguida de recuperação forte: reversão para cima em curso."; }
  else if (m.rallyFromLowPct > 12 && recent < -6) { pattern = "Topo / double top"; patternDesc = "Subida acentuada seguida de recuo forte: reversão para baixo em curso."; }
  else if (m.volatilityPct < 3 && Math.abs(m.trendSlopePct) < 5) { pattern = "Retângulo (lateral entre piso e teto)"; patternDesc = "Preço a oscilar entre suporte e resistência; a quebra do teto é sinal de compra, do chão é sinal de venda."; }
  const res = m.levels.filter(l => l.kind === "resistência").sort((a, b) => a.price - b.price)[0];
  const sup = m.levels.filter(l => l.kind === "suporte").sort((a, b) => b.price - a.price)[0];
  const pos = m.positionInRange; // 0..100 escala normalizada
  const lvl = (v: number | undefined, d: string) => (v == null ? d : `${v.toFixed(0)}/100 da escala do gráfico`);
  return {
    verdict: neutral ? "NEUTRO" : up ? "SOBE" : "DESCE",
    verdictLabel: neutral ? "INDEFINIDO / LATERAL — AGUARDAR CONFIRMAÇÃO" : up ? "EXPECTATIVA DE SUBIDA (LEITURA REAL DA IMAGEM)" : "EXPECTATIVA DE QUEDA (LEITURA REAL DA IMAGEM)",
    verdictEmoji: neutral ? "⚖️" : up ? "🚀" : "📉",
    verdictBadgeColor: neutral ? "amber" : up ? "emerald" : "rose",
    confidence: Math.min(60, Math.round(r.confidence)),
    trend: neutral ? "CONSOLIDAÇÃO / LATERAL" : up ? "TENDÊNCIA DE ALTA (BULLISH)" : "TENDÊNCIA DE BAIXA (BEARISH)",
    patternDetected: pattern,
    patternDescription: patternDesc,
    candlestickFormation: m.chartType === "velas" ? `${Math.round(m.greenShareRecent * 100)}% de velas verdes no terço final (${Math.round(m.greenRatio * 100)}% no total) — ${m.greenShareRecent > 0.6 ? "compradores dominam" : m.greenShareRecent < 0.4 ? "vendedores dominam" : "indecisão"}.` : m.chartType === "linha" ? "Gráfico de linha: sem velas para ler; leitura baseada na trajetória do preço." : "Tipo de gráfico indefinido.",
    visibleIndicators: [
      `Tendência global ${m.trendSlopePct > 0 ? "+" : ""}${m.trendSlopePct.toFixed(1)} (escala normalizada) com R² ${m.trendR2.toFixed(2)}`,
      `Terço final: ${recent > 0 ? "+" : ""}${recent.toFixed(1)} · terço inicial: ${early > 0 ? "+" : ""}${early.toFixed(1)}`,
      `Último ponto a ${pos.toFixed(0)}% do intervalo visível · volatilidade ${m.volatilityPct.toFixed(1)} · drawdown máx. ${m.maxDrawdownPct.toFixed(1)}`,
      ...r.signals.slice(0, 4).map(s => `${s.name}: ${s.value} — ${s.detail}`),
    ],
    keyLevels: {
      entryPrice: up ? `Recuo até ${lvl(sup?.price, "o suporte mais próximo")}` : `Ressalto até ${lvl(res?.price, "a resistência mais próxima")}`,
      stopLoss: up ? `Abaixo de ${lvl(sup?.price, "o último mínimo")} (5–8% do preço de compra)` : `Acima de ${lvl(res?.price, "o último máximo")}`,
      takeProfit1: up ? `${lvl(res?.price, "a resistência")} (+8%)` : `${lvl(sup?.price, "o suporte")} (−8%)`,
      takeProfit2: up ? "Máximo do gráfico / +10%" : "Mínimo do gráfico / −10%",
      riskRewardRatio: "≈ 1:1.5–2 (stop 5–8% · objetivo 8–10%, regra do guia)",
    },
    technicalSignals: {
      priceAction: r.rationale[0] ?? r.headline,
      momentum: r.rationale[1] ?? `Pontuação indicativa ${r.score > 0 ? "+" : ""}${r.score}/100 (sem calibração externa)`,
      volumeProfile: r.qualityWarnings.length ? "Avisos de qualidade: " + r.qualityWarnings.join("; ") : "Imagem legível; sem avisos de qualidade.",
    },
    tradingPlan: "Leitura visual preliminar, NÃO executável. Confirma ticker, preço real, suporte, volume e dados oficiais no separador de ações antes de abrir uma posição. Sem eixo de preços legível não existem stop/objetivo monetários verificáveis.",
    detailedRationale: `${r.summary} ${r.rationale.slice(0, 3).join(" ")} Níveis numa escala gráfica normalizada (0–100), NÃO em euros/dólares. A imagem isolada não permite calcular probabilidade calibrada ou preço-alvo real; consulta o ticker na análise de ações.`,
    source: "PATTERN_ENGINE",
  };
}

async function callOpenAiVision(
  imageBase64: string,
  apiKey: string,
  symbolHint?: string
): Promise<ChartAnalysisResult | null> {
  const prompt = `És um assistente de leitura visual de gráficos. Não afirmes possuir certificações ou acesso a dados que não constem da imagem.
Analisa detalhadamente a foto deste gráfico de ações ${symbolHint ? `(Ação: ${symbolHint})` : ""}.

INSTRUÇÕES IMPORTANTES:
- Isto é ESTRITAMENTE para AÇÕES!
- Se a imagem for ambígua, incompleta ou sem dados verificáveis, responde NEUTRO. Não é possível saber com certeza se vai subir ou descer.
- Avalia indicadores técnicos visíveis: suportes, resistências, médias móveis, RSI, MACD, volume e padrões de velas (candlesticks).
- Só identifica um padrão se for visível e fundamentado; caso contrário usa "Não identificado". Sem escala de preços e datas legíveis usa "N/D" para valores numéricos.

Devolve APENAS um JSON válido no seguinte formato sem texto adicional:
{
  "verdict": "SOBE" ou "DESCE" ou "NEUTRO",
  "verdictLabel": "Leitura indicativa de alta" ou "Leitura indicativa de queda" ou "Indefinido",
  "confidence": 0-60 (medida indicativa de legibilidade, NÃO probabilidade de rendimento),
  "trend": "TENDÊNCIA DE ALTA (BULLISH)" ou "TENDÊNCIA DE BAIXA (BEARISH)",
  "patternDetected": "Nome do Padrão Gráfico",
  "patternDescription": "Explicação do padrão",
  "candlestickFormation": "Velas observadas (ex: Martelo em suporte, Engolfo)",
  "visibleIndicators": ["Média móvel de 50 suportando preço", "Volume de rompimento"],
  "keyLevels": {
    "entryPrice": "Nível sugerido de compra ou venda",
    "stopLoss": "Preço só se o eixo de preços for legível; caso contrário N/D",
    "takeProfit1": "Primeiro alvo",
    "takeProfit2": "Segundo alvo expandido",
    "riskRewardRatio": "N/D se não houver preços verificáveis"
  },
  "technicalSignals": {
    "priceAction": "Comentário de price action",
    "momentum": "Força compradora vs vendedora",
    "volumeProfile": "Comportamento do volume"
  },
  "tradingPlan": "Plano operacional claro para o trader",
  "detailedRationale": "Explicação técnica fundamentada em indicadores"
}`;

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: "gpt-4o",
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: prompt },
            {
              type: "image_url",
              image_url: { url: imageBase64.startsWith("data:") ? imageBase64 : `data:image/jpeg;base64,${imageBase64}` }
            }
          ]
        }
      ],
      response_format: { type: "json_object" },
      max_tokens: 1000
    })
  });

  if (!res.ok) return null;
  const json = await res.json();
  const content = json?.choices?.[0]?.message?.content;
  if (!content) return null;

  const parsed = JSON.parse(content);
  return {
    verdict: parsed.verdict === "SOBE" ? "SOBE" : parsed.verdict === "DESCE" ? "DESCE" : "NEUTRO",
    verdictLabel: parsed.verdictLabel || (parsed.verdict === "SOBE" ? "Leitura indicativa de subida" : parsed.verdict === "DESCE" ? "Leitura indicativa de descida" : "Indefinido — sem evidência suficiente"),
    verdictEmoji: parsed.verdict === "SOBE" ? "📈" : parsed.verdict === "DESCE" ? "📉" : "⚖️",
    verdictBadgeColor: parsed.verdict === "SOBE" ? "emerald" : parsed.verdict === "DESCE" ? "rose" : "amber",
    confidence: Math.min(60, Math.max(0, Number(parsed.confidence) || 0)),
    trend: parsed.trend || (parsed.verdict === "SOBE" ? "TENDÊNCIA DE ALTA (BULLISH)" : parsed.verdict === "DESCE" ? "TENDÊNCIA DE BAIXA (BEARISH)" : "CONSOLIDAÇÃO / LATERAL"),
    patternDetected: parsed.patternDetected || "Não identificado",
    patternDescription: parsed.patternDescription || "Não foi possível verificar um padrão.",
    candlestickFormation: parsed.candlestickFormation || "Não observável",
    visibleIndicators: Array.isArray(parsed.visibleIndicators) ? parsed.visibleIndicators : [],
    keyLevels: {
      entryPrice: parsed.keyLevels?.entryPrice || "N/D",
      stopLoss: parsed.keyLevels?.stopLoss || "N/D",
      takeProfit1: parsed.keyLevels?.takeProfit1 || "N/D",
      takeProfit2: parsed.keyLevels?.takeProfit2 || "N/D",
      riskRewardRatio: parsed.keyLevels?.riskRewardRatio || "N/D"
    },
    technicalSignals: {
      priceAction: parsed.technicalSignals?.priceAction || "Não observável",
      momentum: parsed.technicalSignals?.momentum || "Não observável",
      volumeProfile: parsed.technicalSignals?.volumeProfile || "Não observável"
    },
    tradingPlan: parsed.tradingPlan || "Sem dados suficientes para um plano operacional verificável.",
    detailedRationale: parsed.detailedRationale || "Sem evidência suficiente na imagem para uma conclusão fundamentada.",
    source: "AI_VISION"
  };
}

