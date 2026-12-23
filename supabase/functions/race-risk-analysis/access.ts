import type { RiskCompletionProvider } from "./provider.ts";
import { createRiskHandler } from "./handler.ts";


const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json",
};
const unavailable = (status: number) => new Response(JSON.stringify({
  error: "AI analysis temporarily unavailable", predictions: [], overallRaceStatus: "yellow",
  topPriority: "AI analysis temporarily unavailable",
}), { status, headers });
const numeric = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
const whole = (n: unknown, min: number, max: number): n is number => numeric(n,min,max) && Number.isInteger(n);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const wheels = ["frontLeft","frontRight","rearLeft","rearRight"] as const;
const compound = ["soft","medium","hard","intermediate","wet"];
function quartet(v: unknown, min:number,max:number) {
  return record(v) && wheels.every(w => numeric(v[w],min,max)) ?
    Object.fromEntries(wheels.map(w => [w,v[w]])) : null;
}
function normalize(v: unknown) {
  if (!record(v) || !Array.isArray(v.drivers) || !v.drivers.length || v.drivers.length > 30 || !record(v.raceInfo)) return null;
  const r=v.raceInfo;
  if (!whole(r.totalLaps,1,200) || !whole(r.currentLap,0,r.totalLaps) || !numeric(r.trackTemp,-30,100)) return null;
  const drivers = [];
  const ids = new Set<number>();
  for (const d of v.drivers) {
    if (!record(d) || !whole(d.driverNumber,1,999) || ids.has(d.driverNumber) ||
        !numeric(d.fuel,0,100) || !numeric(d.speed,0,500) ||
        !whole(d.tyreAge,0,200) || !whole(d.position,1,40) ||
        typeof d.tyreCompound !== "string" || !compound.includes(d.tyreCompound.toLowerCase())) return null;
    const tyreTemp=quartet(d.tyreTemp,-30,200), tyreWear=quartet(d.tyreWear,0,100);
    if (!tyreTemp || !tyreWear) return null;
    ids.add(d.driverNumber);
    drivers.push({driverNumber:d.driverNumber,driverName:`Driver ${d.driverNumber}`,
      fuel:d.fuel,speed:d.speed,tyreAge:d.tyreAge,position:d.position,
      tyreCompound:d.tyreCompound.toLowerCase(),tyreTemp,tyreWear});
  }
  return {drivers,raceInfo:{currentLap:r.currentLap,totalLaps:r.totalLaps,trackTemp:r.trackTemp}};
}
async function boundedJson(req: Request): Promise<unknown> {
  const reader=req.body?.getReader();
  if (!reader) throw new Error("Missing body");
  const chunks: Uint8Array[]=[];
  let count=0;
  try {
    while (true) {
      const result=await reader.read();
      if (result.done) break;
      count+=result.value.byteLength;
      if(count>32768) { await reader.cancel(); throw new Error("Body limit"); }
      chunks.push(result.value);
    }
    const body=new Uint8Array(count);
    let offset=0;
    for(const chunk of chunks){ body.set(chunk,offset);offset+=chunk.byteLength; }
    return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(body));
  } finally { reader.releaseLock(); }
}
export interface AccessDependencies {
  /** Verify token using trusted auth service, then check authoritative grant. No token decoding alone. */
  authorize: (bearer: string) => Promise<{ userId: string; entitled: boolean } | null>;
  /** Atomically reserve a paid completion against durable per-user and global limits. */
  reserve: (userId: string) => Promise<boolean>;
  provider: RiskCompletionProvider;
}

/** Only a fully wired access adapter can enable this handler; production remains off. */
export function createProtectedRiskHandler(deps?: AccessDependencies) {
  return async(req:Request):Promise<Response> => {
    if(req.method==="OPTIONS") return new Response(null,{headers});
    if(!deps) return unavailable(503);
    if(req.method!=="POST") return unavailable(405);
    const auth=req.headers.get("Authorization");
    if(!auth || auth.length>4096 || !/^Bearer [^\s]+$/.test(auth)) return unavailable(401);
    try {
      const verified=await deps.authorize(auth.slice(7));
      if(!verified?.userId) return unavailable(401);
      if(!verified.entitled) return unavailable(403);
      let payload;
      try { payload=normalize(await boundedJson(req)); }
      catch { return unavailable(400); }
      if(!payload) return unavailable(400);
      if(!await deps.reserve(verified.userId)) return unavailable(429);
      const result=await createRiskHandler(deps.provider)(new Request(req.url,{
        method:"POST",body:JSON.stringify(payload)
      }));
      if(!result.ok) return unavailable(503);
      // createRiskHandler already validates the complete prediction schema.
      const data=await result.json();
      const allowed=new Set(payload.drivers.map(d=>d.driverNumber));
      if(data.predictions.some(p=>!allowed.has(p.driverNumber))) return unavailable(503);
      // Do not return model-supplied free text to users: only fixed labels and
      // enumerated risk categories/scores. This is advisory telemetry, not control.
      const predictions=data.predictions.map(p=>({
        driverNumber:p.driverNumber,driverName:`Driver ${p.driverNumber}`,
        riskType:p.riskType,riskScore:p.riskScore,confidence:p.confidence,
        lapsUntilCritical:p.lapsUntilCritical,recommendation:"Review telemetry",
        reasoning:"Model estimate; verify independently",
      }));
      return new Response(JSON.stringify({predictions,overallRaceStatus:data.overallRaceStatus,
        topPriority:"Review telemetry"}),{headers});
    } catch { return unavailable(503); }
  };
}
