import { NextResponse } from "next/server";
export async function GET() {
  return NextResponse.json({ error: "Modelo anterior retirado após auditoria: probabilidades e retornos não calibrados. Usa a revisão de exposição e risco.", canonical: "/api/portfolio/tactical" }, { status: 410, headers: { "Cache-Control": "no-store" } });
}
