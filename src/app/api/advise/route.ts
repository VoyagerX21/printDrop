import { NextRequest, NextResponse } from "next/server";
import { NO_STORE_HEADERS } from "@/lib/server-http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface JevAdviceResult {
  configured: true;
  category: "identity" | "financial" | "employment_legal" | "everyday";
  categoryConfidence: number;
  sensitivity: "high" | "medium" | "low";
  recommendPin: boolean;
  pinProbability: number;
  recommendWatermark: boolean;
  watermarkProbability: number;
  recommendedTtlSeconds: 300 | 600 | 1800;
  source: "jev-systemone";
}

function getJevApiKey(): string | null {
  const key = process.env.JEV_API_KEY?.trim() || process.env.TYPESAFE_API_KEY?.trim();
  return key || null;
}

function parseNoulProbability(raw: unknown): number {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.max(0, Math.min(1, raw));
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.probability === "number") return Math.max(0, Math.min(1, obj.probability));
    if (typeof obj.value === "number") return Math.max(0, Math.min(1, obj.value));
    if (typeof obj.p === "number") return Math.max(0, Math.min(1, obj.p));
    if (typeof obj.true === "number") return Math.max(0, Math.min(1, obj.true));
  }
  return 0.5;
}

function parseChoice(
  raw: unknown,
  allowed: string[],
  fallback: string
): { value: string; confidence: number } {
  if (typeof raw === "string" && allowed.includes(raw)) {
    return { value: raw, confidence: 0.7 };
  }
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    const candidate =
      typeof obj.choice === "string"
        ? obj.choice
        : typeof obj.value === "string"
          ? obj.value
          : typeof obj.label === "string"
            ? obj.label
            : fallback;
    const confidence =
      typeof obj.confidence === "number"
        ? Math.max(0, Math.min(1, obj.confidence))
        : obj.probabilities && typeof obj.probabilities === "object"
          ? Number((obj.probabilities as Record<string, unknown>)[candidate] ?? 0.6)
          : 0.6;
    return {
      value: allowed.includes(candidate) ? candidate : fallback,
      confidence: Number.isFinite(confidence) ? confidence : 0.6,
    };
  }
  return { value: fallback, confidence: 0.5 };
}

/**
 * Zero-knowledge-safe opt-in Jev System One advisor.
 * Receives ONLY a short filename/label string and MIME type — NEVER document bytes.
 */
export async function POST(req: NextRequest) {
  const apiKey = getJevApiKey();
  if (!apiKey) {
    return NextResponse.json(
      { configured: false, error: "JEV_API_KEY is not configured on the server." },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }

  let body: { label?: unknown; mimeType?: unknown };
  try {
    body = (await req.json()) as { label?: unknown; mimeType?: unknown };
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 120) : "";
  const mimeType = typeof body.mimeType === "string" ? body.mimeType.trim().slice(0, 40) : "";
  if (!label) {
    return NextResponse.json(
      { error: "Provide a document filename or label to classify." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  const state = JSON.stringify({ document_label: label, file_type: mimeType });

  try {
    const res = await fetch("https://api.typesafe.ai/v1/systemone", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "jev-latest",
        state,
        questions: {
          category: {
            type: "choice",
            instructions:
              "Classify the sensitivity category of this document based only on its filename/label for printing at a public cyber cafe.",
            choices: ["identity", "financial", "employment_legal", "everyday"],
          },
          sensitivity: {
            type: "choice",
            instructions:
              "Estimate the privacy risk if a copy remained on a shared computer.",
            choices: ["high", "medium", "low"],
          },
          recommend_pin: {
            type: "noul",
            instructions:
              "Should the sender require a 4-digit verbal PIN before the print shop can unlock this document?",
          },
          recommend_watermark: {
            type: "noul",
            instructions:
              "Should the sender stamp a diagonal one-time watermark onto this printed document?",
          },
        },
      }),
      cache: "no-store",
    });

    if (!res.ok) {
      const text = await res.text().catch(() => "");
      console.error("[POST /api/advise] Jev API error:", res.status, text.slice(0, 200));
      return NextResponse.json(
        { error: "Jev advisor service returned an error." },
        { status: 502, headers: NO_STORE_HEADERS }
      );
    }

    const payload = (await res.json()) as Record<string, unknown>;
    const answers =
      (payload.answers as Record<string, unknown> | undefined) ??
      (payload.results as Record<string, unknown> | undefined) ??
      payload;

    const categoryParsed = parseChoice(
      answers.category,
      ["identity", "financial", "employment_legal", "everyday"],
      "everyday"
    );
    const sensitivityParsed = parseChoice(
      answers.sensitivity,
      ["high", "medium", "low"],
      "medium"
    );
    const pinProbability = parseNoulProbability(answers.recommend_pin);
    const watermarkProbability = parseNoulProbability(answers.recommend_watermark);

    const sensitivity = sensitivityParsed.value as "high" | "medium" | "low";
    const recommendedTtlSeconds: 300 | 600 | 1800 =
      sensitivity === "high" ? 300 : sensitivity === "medium" ? 600 : 1800;

    const result: JevAdviceResult = {
      configured: true,
      category: categoryParsed.value as JevAdviceResult["category"],
      categoryConfidence: categoryParsed.confidence,
      sensitivity,
      recommendPin: pinProbability >= 0.55 || sensitivity === "high",
      pinProbability,
      recommendWatermark: watermarkProbability >= 0.45 || sensitivity !== "low",
      watermarkProbability,
      recommendedTtlSeconds,
      source: "jev-systemone",
    };

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (err) {
    console.error("[POST /api/advise] failed:", err);
    return NextResponse.json(
      { error: "Unable to reach Jev System One API." },
      { status: 502, headers: NO_STORE_HEADERS }
    );
  }
}
