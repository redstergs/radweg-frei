import {validDeliveryMode,effectiveDeliveryMode} from "./delivery-mode.js";
import {mailConfig,makeMessage,validateReport,smtpSend,TEST_ADDRESS,MA67_ADDRESS} from "./mail.js";
import {recognizeVehicle,recognitionError,MODEL,diagnosticCode,testVision} from "./recognize.js";
import {reverseVienna,searchVienna,suggestVienna} from "./geocode.js";
const json=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,"0")).join("");
const validId=s=>typeof s==="string"&&/^[a-f0-9-]{36}$/.test(s);
export async function reports(req,env,connect){try{
const url=new URL(req.url);if(url.origin!==env.APP_ORIGIN)return json({error:"Host"},403);
const token=req.headers.get("Cookie")?.match(/(?:^|;\s*)__Host-radweg=([a-f0-9]{64})(?:;|$)/)?.[1];if(!token)return json({error:"Anmeldung erforderlich"},401);
const db=env.DB,q=(sql,...args)=>db.prepare(sql).bind(...args),one=(sql,...args)=>q(sql,...args).first();
const user=await one("SELECT u.id,u.role,u.email,u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1",await hash(token),Date.now());if(!user)return json({error:"Anmeldung erforderlich"},401);if(["PUT","POST","DELETE"].includes(req.method)&&req.headers.get("X-Radweg-Owner")!==user.id)return json({error:"Benutzer gewechselt"},403);
if(req.method==="GET"&&url.pathname==="/api/reports/geocode"){const lat=Number(url.searchParams.get("lat")),lon=Number(url.searchParams.get("lon"));if(!url.searchParams.has("lat")||!url.searchParams.has("lon")||!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return json({error:"Ungültige Koordinaten"},400);try{const result=await reverseVienna(lat,lon);return result?json(result):json({error:"Keine Wiener Adresse gefunden. Bitte manuell eingeben."},404);}catch{return json({error:"Wiener Adressdienst derzeit nicht erreichbar. Bitte manuell eingeben."},503);}}

if(req.method==="GET"&&url.pathname==="/api/reports/address-suggest"){const address=(url.searchParams.get("q")||"").trim();if(address.length<3||address.length>200)return json({matches:[]});try{return json({matches:await suggestVienna(address)});}catch{return json({error:"Adressvorschläge derzeit nicht verfügbar."},503);}}
if(req.method==="POST"&&url.pathname==="/api/reports/ai-test"){if(req.headers.get("Origin")!==env.APP_ORIGIN||user.role!=="admin")return json({error:"Nicht erlaubt"},403);if(!env.AI)return json({error:"AI-Binding fehlt"},503);const image="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=";try{const ok=await testVision(env.AI,image);return ok?json({ok:true}):json({error:"Modell lieferte keine Textantwort."},502);}catch(e){return json({error:recognitionError(e)+" (Code "+diagnosticCode(e)+")"},503);}}
if(req.method==="GET"&&url.pathname==="/api/reports/address-search"){const address=(url.searchParams.get("q")||"").trim();if(address.length<3||address.length>200)return json({error:"Bitte Straße und Hausnummer eingeben."},400);try{return json({matches:await searchVienna(address)});}catch{return json({error:"Wiener Adresssuche derzeit nicht erreichbar."},503);}}
if(req.method==="POST"&&url.pathname==="/api/reports/ai-activate"){if(req.headers.get("Origin")!==env.APP_ORIGIN||user.role!=="admin")return json({error:"Nicht erlaubt"},403);const body=await req.json();if(body.accept!==true)return json({error:"Ausdrückliche Zustimmung erforderlich"},400);if(!env.AI)return json({error:"AI-Binding fehlt"},503);try{await env.AI.run(MODEL,{prompt:"agree"});return json({ok:true});}catch(e){return json({error:recognitionError(e)},503);}}
if(req.method==="POST"&&url.pathname==="/api/reports/recognize"){if(req.headers.get("Origin")!==env.APP_ORIGIN||req.headers.get("X-Radweg-Owner")!==user.id)return json({error:"Nicht erlaubt"},403);if(!env.AI)return json({error:"Fahrzeugerkennung nicht aktiviert"},503);if(req.headers.get("Content-Type")!=="image/jpeg"||Number(req.headers.get("Content-Length"))>2000000)return json({error:"Ungültiges Foto"},400);const bytes=await req.arrayBuffer();if(bytes.byteLength>2000000||bytes.byteLength<4||new DataView(bytes).getUint16(0)!==0xffd8)return json({error:"Ungültiges Foto"},400);try{return json(await recognizeVehicle(env.AI,bytes));}catch(e){console.warn("vehicle-recognition failed",diagnosticCode(e),recognitionError(e));return json({error:recognitionError(e)+" (Code "+diagnosticCode(e)+")"},503);}}
const deliveryMode=async()=>effectiveDeliveryMode(env.MAIL_MODE,(await one("SELECT mode FROM report_delivery_settings WHERE id=1"))?.mode);
if(req.method==="POST"&&url.pathname==="/api/reports/mail-mode"){
 if(req.headers.get("Origin")!==env.APP_ORIGIN||user.role!=="admin")return json({error:"Nicht erlaubt"},403);
 const b=await req.json();if(!validDeliveryMode(b.mode)||b.confirm!==true)return json({error:"Versandmodus ausdrücklich bestätigen."},400);
 if(b.mode!=="disabled"&&(env.MAIL_MODE==="disabled"||!validDeliveryMode(env.MAIL_MODE)))return json({error:"Versand ist durch die Serverkonfiguration gesperrt."},409);
 if(b.mode==="production"){try{mailConfig({...env,MAIL_MODE:b.mode},{cc:user.email});}catch(e){return json({error:e.message},400);}}
 await q("INSERT INTO report_delivery_settings(id,mode,updated,updated_by) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET mode=excluded.mode,updated=excluded.updated,updated_by=excluded.updated_by",b.mode,Date.now(),user.id).run();
 return json({ok:true,mode:await deliveryMode()});
}
if(req.method==="GET"&&url.pathname==="/api/reports/mail-mode"){const mode=await deliveryMode();const preference=await one("SELECT dismissed FROM report_warning_preferences WHERE user_id=?",user.id);return json({mode,to:mode==="disabled"?null:mode==="production"?MA67_ADDRESS:TEST_ADDRESS,cc:mode==="production"?user.email:null,warning:env.MAIL_SAFETY_WARNING!=="off"&&!preference?.dismissed,canSend:user.role==="admin"&&mode!=="disabled",serverLocked:env.MAIL_MODE==="disabled"||!validDeliveryMode(env.MAIL_MODE)});}
if(req.method==="POST"&&url.pathname==="/api/reports/warning-preference"){if(req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Nicht erlaubt"},403);const b=await req.json();if(b.dismissed!==false)return json({error:"Hinweis kann nur beim bestätigten Versand ausgeblendet werden."},400);await q("DELETE FROM report_warning_preferences WHERE user_id=?",user.id).run();return json({ok:true});}
if(req.method==="POST"&&url.pathname==="/api/reports/mail-test"){
 if(req.headers.get("Origin")!==env.APP_ORIGIN||user.role!=="admin")return json({error:"Nicht erlaubt"},403);
 try{const config=mailConfig(env,{forceTest:true}),id=crypto.randomUUID();await smtpSend(connect,config,makeMessage({from:config.from,replyTo:user.email,subject:"SMTP-Funktionstest",body:"Synthetischer SMTP-Test von Radweg frei! – keine Anzeige.",id}));return json({ok:true,to:TEST_ADDRESS});}catch(e){return json({error:e.message},503);}
}
const p=url.pathname.slice("/api/reports/".length).split("/");const id=p[0],photo=p[1];
if(req.method==="GET"&&id==="list"){const r=await q("SELECT id,updated,revision,data,status,(SELECT state FROM report_mail_attempts WHERE report_id=reports.id) AS mail_state FROM reports WHERE user_id=? AND NOT EXISTS(SELECT 1 FROM discarded_reports d WHERE d.id=reports.id AND d.user_id=reports.user_id) ORDER BY updated DESC",user.id).all();return json({reports:r.results.map(x=>({...x,data:JSON.parse(x.data)}))});}
if(!validId(id))return json({error:"Ungültige ID"},400);
const record=await one("SELECT * FROM reports WHERE id=? AND user_id=?",id,user.id);
const discarded=await one("SELECT id FROM discarded_reports WHERE id=? AND user_id=?",id,user.id);
const attempt=record?await one("SELECT state,message_id FROM report_mail_attempts WHERE report_id=? AND user_id=?",id,user.id):null;
if(req.method==="POST"&&photo==="send"){
 if(req.headers.get("Origin")!==env.APP_ORIGIN||user.role!=="admin")return json({error:"Nur Administratoren können derzeit Meldungen versenden."},403);
 if(!record||discarded)return json({error:"Entwurf fehlt"},404);
 if(record.status==="sent")return json({ok:true,status:"sent"});
 if(attempt&&attempt.state!=="failed")return json({error:"Versand bereits begonnen oder Annahme unklar. Nicht erneut senden."},409);
 let config,data,mail,ids,message,dismissWarning=false,messageId=crypto.randomUUID();
 try{
  config=mailConfig({...env,MAIL_MODE:await deliveryMode()},{cc:user.email});const request=await req.json();const preference=await one("SELECT dismissed FROM report_warning_preferences WHERE user_id=?",user.id);if(request.mode!==config.mode||config.mode==="production"&&env.MAIL_SAFETY_WARNING!=="off"&&!preference?.dismissed&&request.safetyConfirmed!==true)throw Error("Versandmodus oder Sicherheitshinweis bitte erneut bestätigen.");if(request.confirm!==true||request.revision!==record.revision)throw Error("Bitte aktuelle Meldung ausdrücklich bestätigen.");
  dismissWarning=config.mode==="production"&&request.safetyConfirmed===true&&request.dismissWarning===true;
  data=JSON.parse(record.data);({mail,ids}=validateReport(data,user.name));
  if(config.mode==="production"){if(!Number.isFinite(data.lat)||!Number.isFinite(data.lon)||data.locationEligibility!=="vienna"||data.addressNeedsReview)throw Error("Bitte den Ort über die Wiener Adresssuche oder Karte bestätigen.");const verified=await reverseVienna(data.lat,data.lon);if(!verified)throw Error("Ort konnte nicht durch den Wiener Adressdienst bestätigt werden.");}
  const attachments=[];let total=0;
  for(const imageId of ids){const obj=await env.MEDIA.get("reports/"+user.id+"/"+id+"/"+imageId);if(!obj||obj.httpMetadata?.contentType!=="image/jpeg")throw Error("Versandbild fehlt oder ist noch nicht synchronisiert.");total+=obj.size;if(total>14000000)throw Error("E-Mail überschreitet 19 MB.");attachments.push(new Uint8Array(await obj.arrayBuffer()));}
  message=makeMessage({from:config.from,displayName:user.name+" – Radweg frei!",replyTo:user.email,subject:mail.subject,body:mail.body,attachments,id:messageId,mode:config.mode,cc:config.cc});
 }catch(e){return json({error:e.message},400);}
 if(await deliveryMode()!==config.mode)return json({error:"Versandmodus wurde geändert. Bitte Meldung erneut prüfen."},409);
 const now=Date.now();
 const lock=await q("INSERT INTO report_mail_attempts(report_id,user_id,revision,message_id,state,created,updated) SELECT id,user_id,revision,?,'sending',?,? FROM reports WHERE id=? AND user_id=? AND revision=? AND status='draft' AND NOT EXISTS(SELECT 1 FROM discarded_reports WHERE id=?) ON CONFLICT(report_id) DO UPDATE SET revision=excluded.revision,message_id=excluded.message_id,state='sending',updated=excluded.updated WHERE report_mail_attempts.state='failed'",messageId,now,now,id,user.id,record.revision,id).run();
 if(lock.meta.changes!==1)return json({error:"Entwurf geändert oder Versand bereits begonnen."},409);
 try{await smtpSend(connect,config,message);}catch(e){await q("UPDATE report_mail_attempts SET state=?,updated=? WHERE report_id=? AND message_id=?",e.uncertain?"uncertain":"failed",Date.now(),id,messageId).run();return json({error:e.message},503);}
 const sentAt=Date.now();data.mail={mode:config.mode,to:config.to,cc:config.cc,replyTo:user.email,messageId:"<"+messageId+"@stein.fun>",sentAt,subject:(config.mode==="test"?"[TEST] ":"")+mail.subject,body:mail.body};
 await db.batch([q("UPDATE report_mail_attempts SET state='sent',updated=? WHERE report_id=? AND message_id=?",sentAt,id,messageId),q("UPDATE reports SET status='sent',data=?,updated=?,revision=revision+1 WHERE id=? AND user_id=? AND status='draft'",JSON.stringify(data),sentAt,id,user.id)]);
 if(dismissWarning){try{await q("INSERT INTO report_warning_preferences(user_id,dismissed) VALUES(?,1) ON CONFLICT(user_id) DO UPDATE SET dismissed=1",user.id).run();}catch{console.warn("Warning preference not saved");}}
 if(config.mode==="production"){try{const prefix="reports/"+user.id+"/"+id+"/";let cursor;do{const batch=await env.MEDIA.list({prefix,cursor});const obsolete=batch.objects.filter(o=>!ids.includes(o.key.slice(prefix.length))).map(o=>o.key);if(obsolete.length)await env.MEDIA.delete(obsolete);cursor=batch.truncated?batch.cursor:undefined;}while(cursor);}catch{console.warn("Production report media cleanup incomplete",id);}}
 return json({ok:true,status:"sent",revision:record.revision+1,data});
}
if(attempt&&attempt.state!=="failed"&&["PUT","DELETE"].includes(req.method))return json({error:"Meldung für Versand gesperrt."},409);
if(req.method==="DELETE"&&!photo){
 if(req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Nicht erlaubt"},403);
 if(record&&record.status!=="draft")return json({error:"Nur Entwürfe können verworfen werden"},409);
 // A permanent ID-only tombstone prevents delayed offline writes recreating a discarded draft.
 await q("INSERT OR IGNORE INTO discarded_reports(id,user_id) VALUES(?,?)",id,user.id).run();
 await q("DELETE FROM reports WHERE id=? AND user_id=? AND status='draft'",id,user.id).run();
 const prefix="reports/"+user.id+"/"+id+"/";let cursor;
 do{const batch=await env.MEDIA.list({prefix,cursor});if(batch.objects.length)await env.MEDIA.delete(batch.objects.map(o=>o.key));cursor=batch.truncated?batch.cursor:undefined;}while(cursor);
 return json({ok:true});
}
if(discarded)return json({error:"Entwurf wurde verworfen",code:"DISCARDED"},410);
if(req.method==="GET"&&validId(photo)&&record){const d=JSON.parse(record.data);if(record.status==="sent"&&d.mail?.mode==="production"&&!Object.values(d.exports||{}).includes(photo))return json({error:"Nicht gefunden"},404);const o=await env.MEDIA.get("reports/"+user.id+"/"+id+"/"+photo);if(!o)return json({error:"Nicht gefunden"},404);return new Response(o.body,{headers:{"Content-Type":o.httpMetadata?.contentType||"application/octet-stream","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});}
if(req.method!=="PUT"||req.headers.get("Origin")!==env.APP_ORIGIN)return json({error:"Nicht erlaubt"},403);
if(validId(photo)){if(!record||record.status!=="draft")return json({error:"Entwurf fehlt"},404);const data=JSON.parse(record.data);if(![...(data.photos||[]),...Object.values(data.exports||{})].includes(photo))return json({error:"Bild gehört nicht zum Entwurf"},403);const type=req.headers.get("Content-Type");if(!["image/jpeg","image/png","image/webp"].includes(type))return json({error:"Bildformat nicht unterstützt"},415);const declared=Number(req.headers.get("Content-Length"));if(declared>15000000)return json({error:"Bild zu groß"},413);const bytes=await req.arrayBuffer();if(bytes.byteLength>15000000)return json({error:"Bild zu groß"},413);const key="reports/"+user.id+"/"+id+"/"+photo;await env.MEDIA.put(key,bytes,{httpMetadata:{contentType:type}});if(await one("SELECT id FROM discarded_reports WHERE id=? AND user_id=?",id,user.id)){await env.MEDIA.delete(key);return json({error:"Entwurf wurde verworfen",code:"DISCARDED"},410);}return json({ok:true});}
if(photo)return json({error:"Nicht gefunden"},404);
const b=await req.json();if(typeof b.operation!=="string"||!validId(b.operation)||!b.data||typeof b.data!=="object"||JSON.stringify(b.data).length>60000||!Number.isInteger(b.revision)||b.revision<0)return json({error:"Ungültige Daten"},400);
if(record&&record.operation===b.operation)return json({revision:record.revision});
if(!record){if(b.revision!==0)return json({error:"Versionskonflikt"},409);await q("INSERT INTO reports(id,user_id,updated,revision,data,operation) SELECT ?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM discarded_reports WHERE id=? AND user_id=?)",id,user.id,Date.now(),1,JSON.stringify(b.data),b.operation,id,user.id).run();if(await one("SELECT id FROM discarded_reports WHERE id=? AND user_id=?",id,user.id))return json({error:"Entwurf wurde verworfen",code:"DISCARDED"},410);return json({revision:1});}
const result=await q("UPDATE reports SET data=?,updated=?,operation=?,revision=revision+1 WHERE id=? AND user_id=? AND status='draft' AND revision=?",JSON.stringify(b.data),Date.now(),b.operation,id,user.id,b.revision).run();if(result.meta.changes!==1)return json({error:"Versionskonflikt"},409);return json({revision:b.revision+1});
}catch{return json({error:"Speichern fehlgeschlagen"},500);}}