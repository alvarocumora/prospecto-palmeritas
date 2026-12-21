// Sprint 5.5 — Interpreta una sección 2D con sondajes proyectados usando Lovable AI.
// Recibe: line (azimut, longitud), holes[] proyectados con intercepts (Au, lito).
// Devuelve: interpretación geológica (continuidad de mineralización, controles estructurales,
// recomendaciones de drilling), en markdown.

import { requireUser } from "../_shared/auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Límites del payload: la función llama a un gateway de IA de pago, así que
// rechazamos cuerpos grandes antes de construir el prompt.
const MAX_BODY_BYTES = 256 * 1024;
const MAX_HOLES = 200;
const MAX_INTERCEPTS_PER_HOLE = 500;
const MAX_TEXT = 1000;
// Texto libre que entra al prompt se recorta para acotar tokens.
const clip = (v: string | null | undefined, n = 120) => (v ? v.slice(0, n) : v);

function jsonResponse(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const optNum = (v: unknown) => v === null || v === undefined || isNum(v);
const optStr = (v: unknown) =>
  v === null || v === undefined || (typeof v === "string" && v.length <= MAX_TEXT);

function validatePayload(b: unknown): b is SectionPayload {
  if (!b || typeof b !== "object") return false;
  const p = b as Record<string, unknown>;
  const line = p.line as Record<string, unknown> | undefined;
  if (!line || !isNum(line.lengthM) || !isNum(line.bearingDeg)) return false;
  if (!isNum(p.maxOffsetM)) return false;
  if (!optStr(p.projectName)) return false;
  if (!Array.isArray(p.holes) || p.holes.length > MAX_HOLES) return false;
  for (const h of p.holes as Array<Record<string, unknown>>) {
    if (!h || typeof h !== "object") return false;
    if (typeof h.hole_id !== "string" || h.hole_id.length > MAX_TEXT) return false;
    if (!isNum(h.alongM) || !isNum(h.signedOffsetM)) return false;
    if (!optNum(h.azimuth) || !optNum(h.dip) || !optNum(h.depth)) return false;
    if (!Array.isArray(h.intercepts) || h.intercepts.length > MAX_INTERCEPTS_PER_HOLE) return false;
    for (const i of h.intercepts as Array<Record<string, unknown>>) {
      if (!i || typeof i !== "object") return false;
      if (!optNum(i.from) || !optNum(i.to) || !optNum(i.au) || !optNum(i.cu)) return false;
      if (!optStr(i.lithology) || !optStr(i.alteration)) return false;
    }
  }
  return true;
}

interface SectionPayload {
  line: { lengthM: number; bearingDeg: number; start: [number, number]; end: [number, number] };
  maxOffsetM: number;
  holes: Array<{
    hole_id: string;
    alongM: number;
    signedOffsetM: number;
    azimuth: number | null;
    dip: number | null;
    depth: number | null;
    intercepts: Array<{
      from: number;
      to: number;
      au: number | null;
      cu: number | null;
      lithology: string | null;
      alteration: string | null;
    }>;
  }>;
  projectName?: string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method not allowed" });

  // Solo usuarios autenticados pueden gastar créditos del gateway de IA.
  const authRes = await requireUser(req);
  if ("error" in authRes) return authRes.error;

  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return jsonResponse(413, { error: "Payload demasiado grande" });

  try {
    const raw = await req.text();
    if (new TextEncoder().encode(raw).length > MAX_BODY_BYTES) {
      return jsonResponse(413, { error: "Payload demasiado grande" });
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return jsonResponse(400, { error: "JSON inválido" });
    }
    if (!validatePayload(parsed))
      return jsonResponse(400, { error: "Payload de sección inválido" });
    const body = parsed;
    const apiKey = Deno.env.get("LOVABLE_API_KEY");
    if (!apiKey) throw new Error("LOVABLE_API_KEY not configured");

    // Estadísticas para enriquecer el prompt
    const allInts = body.holes.flatMap((h) => h.intercepts);
    const auInts = allInts.filter((i) => (i.au ?? 0) >= 0.3);
    const maxAu = allInts.reduce((m, i) => Math.max(m, i.au ?? 0), 0);
    const totalMeters = body.holes.reduce((s, h) => s + (h.depth ?? 0), 0);
    const lithos = Array.from(
      new Set(allInts.map((i) => clip(i.lithology, 60)).filter(Boolean)),
    ).slice(0, 40);

    const summary = body.holes
      .map((h) => {
        const ints = h.intercepts
          .filter((i) => (i.au ?? 0) >= 0.1 || i.lithology)
          .slice(0, 8)
          .map(
            (i) =>
              `  · ${i.from}-${i.to}m: ${clip(i.lithology) ?? "—"}${i.au != null ? ` Au ${i.au}g/t` : ""}${i.alteration ? ` [${clip(i.alteration)}]` : ""}`,
          )
          .join("\n");
        return `${clip(h.hole_id, 60)} @ ${h.alongM.toFixed(0)}m a lo largo (offset ${h.signedOffsetM.toFixed(0)}m, az ${h.azimuth ?? "—"}° dip ${h.dip ?? "—"}°, prof ${h.depth ?? "—"}m)\n${ints || "  (sin intercepts cargados)"}`;
      })
      .join("\n\n");

    const prompt = `Eres un geólogo senior interpretando una sección vertical 2D de un proyecto de exploración${body.projectName ? ` (${clip(body.projectName, 120)})` : ""}.

GEOMETRÍA DE LA SECCIÓN:
- Línea A-A': ${body.line.lengthM.toFixed(0)} m de longitud, azimut ${body.line.bearingDeg.toFixed(0)}°
- Tolerancia de proyección: ±${body.maxOffsetM} m
- ${body.holes.length} sondajes proyectados, ${totalMeters.toFixed(0)}m totales perforados
- ${allInts.length} intervalos logueados, ${auInts.length} con Au ≥ 0.3 g/t (máximo Au: ${maxAu.toFixed(2)} g/t)
- Litologías: ${lithos.join(", ") || "no especificadas"}

DATOS POR SONDAJE:
${summary}

INSTRUCCIONES:
Genera una interpretación geológica concisa (300-450 palabras) en español, en formato markdown. Incluye:

## 1. Síntesis estructural
Continuidad lateral y vertical de las unidades. ¿Hay buzamiento dominante? ¿Veta tabular, stockwork, brechoide?

## 2. Modelo de mineralización
Distribución del Au. ¿Zoneamiento? ¿Mineralización supergena vs hipógena? ¿Controles litológicos o estructurales?

## 3. Continuidad entre sondajes
¿Los intercepts altos son correlacionables hole-a-hole? ¿Hay gaps o desplazamientos sospechosos de fallas?

## 4. Recomendaciones de drilling
2-3 acciones concretas: nuevo collar (con azimut y dip sugeridos), profundización de un hole existente, o sondaje de relleno (infill).

## 5. Riesgos / incertidumbres
Qué falta para confirmar el modelo (assays pendientes, geofísica complementaria, mapeo de superficie).

Sé específico con números (metros, leyes, ángulos). Si la sección no tiene intercepts mineralizados, dilo explícitamente y enfoca la interpretación en la litología y en qué se requiere para encontrar el blanco.`;

    const aiRes = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          {
            role: "system",
            content:
              "Eres un geólogo de exploración senior, especialista en sistemas epitermales y orogénicos de Au-Cu. Escribes interpretaciones técnicas claras, accionables y honestas sobre incertidumbres.",
          },
          { role: "user", content: prompt },
        ],
      }),
    });

    if (!aiRes.ok) {
      if (aiRes.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limit excedido. Intenta en unos segundos." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      if (aiRes.status === 402) {
        return new Response(JSON.stringify({ error: "Sin créditos en Lovable AI workspace." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      const txt = await aiRes.text();
      console.error(`section-interpret AI gateway ${aiRes.status}:`, txt.slice(0, 500));
      return jsonResponse(502, { error: "Error del servicio de IA" });
    }

    const data = await aiRes.json();
    const interpretation: string =
      data.choices?.[0]?.message?.content ?? "Sin respuesta del modelo.";

    return new Response(
      JSON.stringify({
        interpretation,
        stats: {
          holes: body.holes.length,
          totalMeters,
          intercepts: allInts.length,
          mineralizedIntercepts: auInts.length,
          maxAu,
        },
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (e) {
    console.error("section-interpret error:", e);
    return jsonResponse(500, { error: "Error interno generando la interpretación" });
  }
});
