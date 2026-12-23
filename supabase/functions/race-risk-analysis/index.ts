import { denoRuntime } from "./runtime.ts";

// Paid completion is intentionally offline until verified identity, access and
// durable quota enforcement are integrated. An API key alone cannot enable it.
denoRuntime().serve(async (request) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Content-Type": "application/json",
  };
  if (request.method === "OPTIONS") return new Response(null, { headers });
  return new Response(JSON.stringify({
    error: "AI analysis temporarily unavailable",
    predictions: [],
    overallRaceStatus: "yellow",
    topPriority: "AI analysis temporarily unavailable",
  }), { status: 503, headers });
});
