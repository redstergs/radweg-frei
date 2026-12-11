import {reverseVienna} from "./geocode.js";
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,"0")).join("");
const validId=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
export async function reports(req,env){try{
const url=new URL(req.url);if(url.origin!==env.APP_ORIGIN)return json({error:"Host"},403);
const token=req.headers.get("Cookie")?.match(/(?:^|;\s*)__Host-radweg=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)return json({error:"Anmeldung erforderlich"},401);
const db=env.DB,q=(sql,...args)=>db.prepare(sql).bind(...args),one=(sql,...args)=>q(sql,...args).first();
const user=await one("SELECT u.id FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1",await hash(token),Date.now());if(!user)return json({error:"Anmeldung erforderlich"},401);if(req.method==="PUT"&&req.headers.get("X-Radweg-Owner")!==user.id)return json({error:"Benutzer gewechselt"},403);
if(req.method==="GET"&&url.pathname==="/api/reports/geocode"){const lat=Number(url.searchParams.get("lat")),lon=Number(url.searchParams.get("lon"));if(!url.searchParams.has("lat")||!url.searchParams.has("lon")||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return json({error:"Ungültige Koordinaten"},400);try{const result=await reverseVienna(lat,lon);return result?json(result):json({error:"Keine Wiener Adresse gefunden. Bitte manuell eingeben."},404);}catch{return json({error:"Wiener Adressdienst derzeit nicht erreichbar. Bitte manuell eingeben."},503);}}

const p=url.pathname.slice("/api/reports/".length).split("/");const id=p[0],photo=p[1];
if(req.method==="GET"&&id==="list"){const r=await q("SELECT id,updated,revision,data,status FROM reports WHERE user_id=? ORDER BY updated DESC",user.id).all();return json({reports:r.results.map(x=>({...x,data:JSON.parse(x.data)}))});}
if(!validId(id))return json({error:"Ungültige ID"},400);
const record=await one("SELECT * FROM reports WHERE id=? AND user_id=?",id,user.id);
if(req.method==="GET"&&validId(photo)&&record){const o=await env.MEDIA.get("reports/"+user.id+"/"+id+"/"+photo);if(!o)return json({error:"Nicht gefunden"},404);return new Response(o.body,{headers:{"Content-Type":o.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
if(req.method!=="PUT"||req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Nicht erlaubt"},403);
if(validId(photo)){if(!record||record.status!=="draft")return json({error:"Entwurf fehlt"},404);const data=JSON.parse(record.data);if(![...(data.photos||[]),...Object.values(data.exports||{})].includes(photo))return json({error:"Bild gehört nicht zum Entwurf"},403);const type=req.headers.get("Content-Type");if(!["image/jpeg","image/png","image/webp"].includes(type))return json({error:"Bildformat nicht unterstützt"},415);const declared=Number(req.headers.get("Content-Length"));if(declared>15000000)return json({error:"Bild zu groß"},413);const bytes=await req.arrayBuffer();if(bytes.byteLength>15000000)return json({error:"Bild zu groß"},413);await env.MEDIA.put("reports/"+user.id+"/"+id+"/"+photo,bytes,{httpMetadata:{contentType:type}});return json({ok:true});}
if(photo)return json({error:"Nicht gefunden"},404);
const b=await req.json();if(typeof b.operation!=="string"||!validId(b.operation)||!b.data||typeof b.data!=="object"||JSON.stringify(b.data).length>60000||!Number.isInteger(b.revision)||b.revision<0)return json({error:"Ungültige Daten"},400);
if(record&&record.operation===b.operation)return json({revision:record.revision});
if(!record){if(b.revision!==0)return json({error:"Versionskonflikt"},409);await q("INSERT INTO reports(id,user_id,updated,revision,data,operation) VALUES(?,?,?,?,?,?)",id,user.id,Date.now(),1,JSON.stringify(b.data),b.operation).run();return json({revision:1});}
const result=await q("UPDATE reports SET data=?,updated=?,operation=?,revision=revision+1 WHERE id=? AND user_id=? AND status='draft' AND revision=?",JSON.stringify(b.data),Date.now(),b.operation,id,user.id,b.revision).run();if(result.meta.changes!==1)return json({error:"Versionskonflikt"},409);return json({revision:b.revision+1});
}catch{return json({error:"Speichern fehlgeschlagen"},500);}}