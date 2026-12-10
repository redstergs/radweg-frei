import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from "@simplewebauthn/server";
import QRCode from "qrcode";
const ttl=86400000, sessionTTL=30*ttl;
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>v.toString(16).padStart(2,"0")).join("");
const hash=async s=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,"0")).join("");
const encode=b=>btoa(String.fromCharCode(...b));
const decode=s=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
const json=(data,status=200,extra={})=>Response.json(data,{status,headers:{"Cache-Control":"no-store",...extra}});
const fail=(msg,status=400)=>{throw Object.assign(new Error(msg),{status});};
const cookie=(token,age)=>"__Host-radweg="+token+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+age;
const tokenOf=req=>req.headers.get("Cookie")?.match(/(?:^|;\s*)__Host-radweg=([a-f0-9]{64})(?:;|$)/)?.[1];
export function normalizeEmail(v){const s=String(v??"").trim().toLowerCase();if(s.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s))fail("Ungültige E-Mail-Adresse.");return s;}
export async function auth(req,env){
 try{
 const origin=env.APP_ORIGIN;if(!env.DB||!origin)return json({error:"Benutzerverwaltung nicht eingerichtet."},503);
 const url=new URL(req.url), rpID=new URL(origin).hostname, p=url.pathname.slice("/api/auth/".length), now=Date.now();
 if(url.origin!==origin)return json({error:"Ungültiger Host."},403);
 if(req.method!=="GET"&&req.method!=="POST")return json({error:"Methode nicht erlaubt."},405);
 if(req.method==="POST"&&(req.headers.get("Origin")!==origin||!req.headers.get("Content-Type")?.startsWith("application/json")))return json({error:"Ungültige Anfrage."},403);
 const db=env.DB, q=(sql,...args)=>db.prepare(sql).bind(...args), one=(sql,...args)=>q(sql,...args).first(), all=async(sql,...args)=>(await q(sql,...args).all()).results;
 const token=tokenOf(req), sessionHash=token?await hash(token):null;
 const me=sessionHash?await one("SELECT u.id,u.email,u.name,u.role FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1",sessionHash,now):null;
 if(p==="me"&&req.method==="GET")return json({user:me});
 if(req.method==="GET")return json({error:"Nicht gefunden."},404);
 const b=await req.json();
 const requireUser=()=>{if(!me)fail("Bitte anmelden.",401);return me;};
 const requireAdmin=()=>{if(requireUser().role!=="admin")fail("Nicht erlaubt.",403);};
 const invite=async raw=>{if(typeof raw!=="string"||!/^[a-f0-9]{64}$/.test(raw))fail("Einladung ungültig.",403);const h=await hash(raw);const u=await one("SELECT u.*,i.token_hash FROM invitations i JOIN users u ON u.id=i.user_id WHERE i.token_hash=? AND i.expires>? AND u.active=1",h,now);if(!u)fail("Einladung ungültig oder abgelaufen.",403);return u;};
 const keys=async id=>all("SELECT * FROM credentials WHERE user_id=?",id);
 const challenge=async(u,kind,options,inviteHash=null)=>{const id=random();await q("INSERT INTO challenges VALUES(?,?,?,?,?,?)",id,u.id,kind,options.challenge,inviteHash,now+300000).run();return json({id,options});};
 const consume=async(kind)=>{if(typeof b.id!=="string")fail("Ungültige Anfrage.");const c=await one("DELETE FROM challenges WHERE id=? AND kind=? AND expires>? RETURNING *",b.id,kind,now);if(!c)fail("Anfrage abgelaufen.",403);return c;};
 const createSession=async id=>{const t=random();await q("INSERT INTO sessions VALUES(?,?,?)",await hash(t),id,now+sessionTTL).run();return json({ok:true},200,{"Set-Cookie":cookie(t,sessionTTL/1000)});};
 if(p==="invite-info"){const u=await invite(b.token);return json({name:u.name,email:u.email});}
 if(p==="registration-options"||p==="add-key-options"){
 const u=p==="registration-options"?await invite(b.token):requireUser();
 const options=await generateRegistrationOptions({rpName:"Radweg frei!",rpID,userName:u.email,userDisplayName:u.name,userID:new TextEncoder().encode(u.id),attestationType:"none",authenticatorSelection:{residentKey:"required",userVerification:"required"},excludeCredentials:(await keys(u.id)).map(k=>({id:k.id,transports:JSON.parse(k.transports)}))});
 return challenge(u,p==="registration-options"?"register":"add",options,u.token_hash??null);
 }
 if(p==="registration-verify"||p==="add-key-verify"){
 const add=p==="add-key-verify",c=await consume(add?"add":"register");
 if(add&&requireUser().id!==c.user_id)fail("Nicht erlaubt.",403);
 const verified=await verifyRegistrationResponse({response:b.response,expectedChallenge:c.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true});
 if(!verified.verified)fail("Passkey konnte nicht geprüft werden.",403);
 const k=verified.registrationInfo.credential;
 const insert=q("INSERT INTO credentials(id,user_id,public_key,counter,transports) SELECT ?,u.id,?,?,? FROM users u WHERE u.id=? AND u.active=1 AND (?=1 OR EXISTS(SELECT 1 FROM invitations WHERE token_hash=? AND user_id=u.id AND expires>?))",k.id,encode(k.publicKey),k.counter,JSON.stringify(k.transports??[]),c.user_id,add?1:0,c.invite_hash,now);
 const results=await db.batch(add?[insert]:[insert,q("DELETE FROM invitations WHERE token_hash=? AND user_id=?",c.invite_hash,c.user_id)]);
 if(results[0].meta.changes!==1)fail("Einladung nicht mehr gültig.",403);
 return add?json({ok:true}):createSession(c.user_id);
 }
 if(p==="login-options"){
 const u=await one("SELECT * FROM users WHERE email=? AND active=1",normalizeEmail(b.email));if(!u)fail("Anmeldung nicht möglich.",403);
 const list=await keys(u.id);if(!list.length)fail("Anmeldung nicht möglich.",403);
 const options=await generateAuthenticationOptions({rpID,userVerification:"required",allowCredentials:list.map(k=>({id:k.id,transports:JSON.parse(k.transports)}))});
 return challenge(u,"login",options);
 }
 if(p==="login-verify"){
 const c=await consume("login"),k=await one("SELECT c.* FROM credentials c JOIN users u ON u.id=c.user_id WHERE c.id=? AND c.user_id=? AND u.active=1",b.response?.id,c.user_id);
 if(!k)fail("Anmeldung nicht möglich.",403);
 const v=await verifyAuthenticationResponse({response:b.response,expectedChallenge:c.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true,credential:{id:k.id,publicKey:decode(k.public_key),counter:k.counter,transports:JSON.parse(k.transports)}});
 if(!v.verified)fail("Anmeldung nicht möglich.",403);
 const result=await q("UPDATE credentials SET counter=? WHERE id=? AND counter=?",v.authenticationInfo.newCounter,k.id,k.counter).run();if(result.meta.changes!==1)fail("Bitte erneut anmelden.",409);
 return createSession(c.user_id);
 }
 if(p==="logout"){if(sessionHash)await q("DELETE FROM sessions WHERE token_hash=?",sessionHash).run();return json({ok:true},200,{"Set-Cookie":cookie("",0)});}
 requireAdmin();
 if(p==="users")return json({users:await all("SELECT u.*, (SELECT count(*) FROM credentials WHERE user_id=u.id) AS keys FROM users u ORDER BY email")});
 if(p==="create-user"){const name=String(b.name??"").trim();if(!name||name.length>120||!["admin","user"].includes(b.role))fail("Ungültige Benutzerdaten.");const id=crypto.randomUUID();await q("INSERT INTO users(id,email,name,role) VALUES(?,?,?,?)",id,normalizeEmail(b.email),name,b.role).run();return json({id});}
 if(p==="issue-invite"){const u=await one("SELECT * FROM users WHERE id=? AND active=1",b.userId);if(!u)fail("Benutzer nicht verfügbar.");const raw=random(),link=origin+"/#invite="+raw;await q("INSERT INTO invitations VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET token_hash=excluded.token_hash,expires=excluded.expires",await hash(raw),u.id,now+ttl).run();return json({link,qr:await QRCode.toDataURL(link,{width:300,margin:4})});}
 if(p==="revoke-invite"){await q("DELETE FROM invitations WHERE user_id=?",b.userId).run();return json({ok:true});}
 if(p==="update-user"){if(!["admin","user"].includes(b.role)||typeof b.active!=="boolean")fail("Ungültige Änderung.");await q("UPDATE users SET role=?,active=? WHERE id=?",b.role,b.active?1:0,b.userId).run();return json({ok:true});}
 if(p==="edit-user"){const name=String(b.name??"").trim();if(!name||name.length>120)fail("Ungültiger Name.");await q("UPDATE users SET email=?,name=? WHERE id=?",normalizeEmail(b.email),name,b.userId).run();return json({ok:true});}
 if(p==="delete-user"){await q("DELETE FROM users WHERE id=?",b.userId).run();return json({ok:true});}
 if(p==="reset-keys"){await db.batch([q("DELETE FROM credentials WHERE user_id=?",b.userId),q("DELETE FROM sessions WHERE user_id=?",b.userId),q("DELETE FROM challenges WHERE user_id=?",b.userId),q("DELETE FROM invitations WHERE user_id=?",b.userId)]);return json({ok:true});}
 return json({error:"Nicht gefunden."},404);
 }catch(e){if(String(e.message).includes("LAST_ADMIN"))return json({error:"Der letzte funktionsfähige Administrator muss erhalten bleiben."},409);if(String(e.message).includes("UNIQUE constraint"))return json({error:"Eintrag bereits vorhanden."},409);return json({error:e.status?e.message:"Anfrage konnte nicht verarbeitet werden."},e.status||400);}
}