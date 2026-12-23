// @vitest-environment node
import { expect, test, vi } from "vitest";
import { createProtectedRiskHandler } from "../../supabase/functions/race-risk-analysis/access";
const wheels={frontLeft:100,frontRight:100,rearLeft:100,rearRight:100};
const payload={drivers:[{driverNumber:1,driverName:"UNTRUSTED_LABEL",fuel:10,speed:300,position:1,
 tyreAge:5,tyreCompound:"soft",tyreTemp:wheels,tyreWear:wheels}],raceInfo:{totalLaps:50,currentLap:40,trackTemp:30}};
const request=(token:string|null, body:unknown=payload)=>new Request("http://localhost/risk",{method:"POST",
 headers: token?{Authorization:`Bearer ${token}`}:{}, body:JSON.stringify(body)});
test("auth, entitlement, bounded input and quota are checked before paid completion",async()=>{
 const authorize=vi.fn(async(token:string)=> token==="invalid"?null:{userId:"synthetic",entitled:token!=="denied"});
 const reserve=vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
 const complete=vi.fn().mockResolvedValue(Response.json({choices:[{message:{content:JSON.stringify({
  predictions:[{driverNumber:1,driverName:"UNTRUSTED_MODEL_TEXT",riskType:"fuel_depletion",riskScore:80,confidence:50,lapsUntilCritical:3,
    recommendation:"UNTRUSTED_MODEL_TEXT",reasoning:"UNTRUSTED_MODEL_TEXT"}],overallRaceStatus:"yellow",topPriority:"UNTRUSTED_MODEL_TEXT"})}}]}));
 const handler=createProtectedRiskHandler({authorize,reserve,provider:{complete}});
 expect((await handler(request(null))).status).toBe(401);
 expect((await handler(request("invalid"))).status).toBe(401);
 expect((await handler(request("denied"))).status).toBe(403);
 expect((await handler(request("valid",{...payload,padding:"x".repeat(33000)}))).status).toBe(400);
 expect((await handler(request("valid",{...payload,drivers:[{...payload.drivers[0],fuel:-1}]}))).status).toBe(400);
 expect(reserve).not.toHaveBeenCalled();
 expect((await handler(request("valid"))).status).toBe(429);
 expect(complete).not.toHaveBeenCalled();
 const result=await handler(request("valid"));
 expect(result.status).toBe(200);
 expect(JSON.stringify(complete.mock.calls)).not.toContain("UNTRUSTED_LABEL");
 expect(await result.text()).not.toContain("UNTRUSTED_MODEL_TEXT");
 expect(reserve).toHaveBeenCalledWith("synthetic");
 expect(complete).toHaveBeenCalledTimes(1);
});
test("a failed quota store never reaches inference",async()=>{
 const complete=vi.fn();
 const handler=createProtectedRiskHandler({authorize:async()=>({userId:"synthetic",entitled:true}),
   reserve:async()=>{throw Error("unavailable")},provider:{complete}});
 expect((await handler(request("valid"))).status).toBe(503);
 expect(complete).not.toHaveBeenCalled();
});

test("all malformed telemetry classes, unsupported methods, and invalid authorization fail closed",async()=>{
 const authorize=vi.fn(async()=>({userId:"synthetic",entitled:true}));
 const reserve=vi.fn().mockResolvedValue(true);
 const complete=vi.fn();
 const handler=createProtectedRiskHandler({authorize,reserve,provider:{complete}});
 expect((await handler(new Request("http://localhost/risk",{method:"GET"}))).status).toBe(405);
 expect((await handler(new Request("http://localhost/risk",{method:"OPTIONS"}))).status).toBe(200);
 expect((await handler(new Request("http://localhost/risk",{method:"POST",headers:{Authorization:"Basic fake"},body:"{}"}))).status).toBe(401);
 expect((await handler(request("x".repeat(4097)))).status).toBe(401);
 const driver=payload.drivers[0];
 const malformed=[
  null, [], {}, {drivers:[],raceInfo:payload.raceInfo},
  {...payload,drivers:Array.from({length:31},()=>driver)},
  {...payload,raceInfo:null},
  {...payload,raceInfo:{...payload.raceInfo,totalLaps:0}},
  {...payload,raceInfo:{...payload.raceInfo,currentLap:51}},
  {...payload,raceInfo:{...payload.raceInfo,trackTemp:101}},
  {...payload,drivers:[null]}, {...payload,drivers:[driver,driver]},
  ...[{driverNumber:0},{driverNumber:1.5},{speed:-1},{tyreAge:-1},{position:0},{tyreCompound:1},
  {tyreCompound:"unknown"},{tyreTemp:null},{tyreWear:{...wheels,frontLeft:-1}}].map(p=>({...payload,drivers:[{...driver,...p}]})),
 ];
 for(const item of malformed) expect((await handler(request("valid",item))).status).toBe(400);
 expect((await handler(new Request("http://localhost/risk",{method:"POST",headers:{Authorization:"Bearer valid"}}))).status).toBe(400);
 expect((await handler(new Request("http://localhost/risk",{method:"POST",headers:{Authorization:"Bearer valid"},body:"invalid-json"}))).status).toBe(400);
 expect(reserve).not.toHaveBeenCalled();
 expect(complete).not.toHaveBeenCalled();
});
test("provider unavailable, and fabricated driver identifiers are never returned",async()=>{
 const complete=vi.fn().mockResolvedValueOnce(new Response("",{status:500})).mockResolvedValueOnce(Response.json({choices:[{message:{content:JSON.stringify({
  predictions:[{driverNumber:77,driverName:"unverified",riskType:"fuel_depletion",riskScore:80,confidence:50,lapsUntilCritical:3,
  recommendation:"Review",reasoning:"Review"}],overallRaceStatus:"yellow",topPriority:"Review"})}}]}));
 const handler=createProtectedRiskHandler({authorize:async()=>({userId:"test",entitled:true}),reserve:async()=>true,provider:{complete}});
 expect((await handler(request("valid"))).status).toBe(503);
 expect((await handler(request("valid"))).status).toBe(503);
});
