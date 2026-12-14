import {composeReport,outsideViennaBounds,finalMail} from "../public/core.js";
export const TEST_ADDRESS="p@stein.fun",MA67_ADDRESS="rechtsmittel@ma67.wien.gv.at",MAX_MAIL_BYTES=19000000;
const encoder=new TextEncoder();
const safeAddress=s=>typeof s==="string"&&/^[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s)&&s.length<=254;
export function mailConfig(env,{forceTest=false,cc}={}){
 const mode=forceTest?"test":env.MAIL_MODE;
 const invalid=[];
 if(!["test","production"].includes(mode))invalid.push("MAIL_MODE");
 if(!safeAddress(env.SMTP_USER))invalid.push("SMTP_USER");
 if(!safeAddress(env.MAIL_FROM)||env.MAIL_FROM!==env.SMTP_USER)invalid.push("MAIL_FROM");
 if(env.MAIL_TEST_RECIPIENT!==TEST_ADDRESS)invalid.push("MAIL_TEST_RECIPIENT");
 if(String(env.SMTP_PORT)!=="465")invalid.push("SMTP_PORT");
 if(!env.SMTP_HOST||!/^[a-zA-Z0-9.-]+$/.test(env.SMTP_HOST))invalid.push("SMTP_HOST");
 if(!env.SMTP_PASSWORD)invalid.push("SMTP_PASSWORD");
 if(mode==="production"&&(!safeAddress(cc)||cc.toLowerCase()===MA67_ADDRESS))invalid.push("CC");
 if(invalid.length)throw Error("Mailversand nicht konfiguriert: "+invalid.join(", "));
 return {host:env.SMTP_HOST,port:465,user:env.SMTP_USER,password:env.SMTP_PASSWORD,from:env.MAIL_FROM,to:mode==="production"?MA67_ADDRESS:TEST_ADDRESS,mode,cc:mode==="production"?cc:undefined};
}
function b64(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
const encoded=s=>"=?UTF-8?B?"+b64(encoder.encode(s))+"?=";
const lines=s=>s.match(/.{1,76}/g)?.join("\r\n")||"";
export function makeMessage({from,displayName='Radweg frei!',replyTo,subject,body,attachments=[],id,date=new Date(),mode="test",cc}){
 if(!safeAddress(from)||!safeAddress(replyTo)||!/^[a-z0-9-]{36}$/.test(id))throw Error("Ungültige Maildaten.");
 if(typeof subject!=="string"||subject.length>120||/[\r\n]/.test(subject))throw Error("Ungültiger Betreff.");
 if(!["test","production"].includes(mode)||mode==="production"&&(!safeAddress(cc)||cc!==replyTo||cc.toLowerCase()===MA67_ADDRESS))throw Error("Ungültige Versanddaten.");
 const boundary="radweg-"+id;
 const headers=["From: "+encoded(String(displayName).slice(0,140))+" <"+from+">","To: "+(mode==="production"?MA67_ADDRESS:TEST_ADDRESS),...(mode==="production"?["Cc: "+cc]:[]),"Reply-To: "+replyTo,"Subject: "+encoded((mode==="test"?"[TEST] ":"")+subject),"Date: "+date.toUTCString(),"Message-ID: <"+id+"@stein.fun>","MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"'];
 const parts=[headers.join("\r\n"),"", "--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",lines(b64(encoder.encode(body)))];
 for(const [i,bytes] of attachments.entries()){if(!(bytes instanceof Uint8Array)||bytes.length<4||bytes[0]!==255||bytes[1]!==216)throw Error("Ungültiges Versandbild.");parts.push("--"+boundary,'Content-Type: image/jpeg; name="Dokumentation_'+(i+1)+'.jpg"','Content-Disposition: attachment; filename="Dokumentation_'+(i+1)+'.jpg"',"Content-Transfer-Encoding: base64","",lines(b64(bytes)));}
 parts.push("--"+boundary+"--","");
 const message=parts.join("\r\n");if(encoder.encode(message).length>MAX_MAIL_BYTES)throw Error("E-Mail überschreitet 19 MB.");return message;
}
export function validateReport(data,name=''){
 if(data.privacyChecked!==true||!Array.isArray(data.photos)||!data.photos.length||data.photos.length>20)throw Error("Fotos und Datenschutzprüfung erforderlich.");
 if(data.addressPending||data.locationEligibility==="outside"||outsideViennaBounds(data.lat,data.lon))throw Error("Tatort außerhalb Wiens oder noch nicht geprüft.");
 if(typeof data.plate!=="string"||!/^[A-ZÄÖÜ0-9][A-ZÄÖÜ0-9 -]{1,14}$/i.test(data.plate.trim())||!/\d/.test(data.plate))throw Error("Genau ein gültiges Kennzeichen erforderlich.");
 const ids=data.photos.map(x=>data.exports?.[x]);if(ids.some(x=>typeof x!=="string"||!/^[a-f0-9-]{36}$/.test(x)||data.photos.includes(x))||new Set(ids).size!==ids.length||Object.keys(data.exports||{}).length!==ids.length)throw Error("Bearbeitete Versandbilder fehlen.");
 return {mail:finalMail(data,name),ids};
}
export async function smtpSend(connect,config,message){
 let socket,reader,writer,buffer="",phase="TLS-Verbindung",accepted=false,timer;
 const decoder=new TextDecoder();
 const deadline=op=>Promise.race([op,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("timeout")),15000);})]).finally(()=>clearTimeout(timer));
 async function line(){while(!buffer.includes("\r\n")){const {value,done}=await deadline(reader.read());if(done)throw Error("disconnected");buffer+=decoder.decode(value,{stream:true});if(buffer.length>65536)throw Error("response");}const i=buffer.indexOf("\r\n"),s=buffer.slice(0,i);buffer=buffer.slice(i+2);return s;}
 async function expect(codes){let code;const lines=[];for(let i=0;i<100;i++){const s=await line(),m=/^(\d{3})([ -])/.exec(s);if(!m||code&&code!==m[1])throw Error("response");code=m[1];lines.push(s.slice(4));if(m[2]===" "){if(!codes.includes(Number(code))){const e=Error("rejected");e.smtpCode=Number(code);throw e;}return lines;}}throw Error("response");}
 async function send(s){await deadline(writer.write(encoder.encode(s)));}
 async function command(s,codes){await send(s+"\r\n");return expect(codes);}
 try{
 if(!safeAddress(config.from)||!safeAddress(config.user)||(config.mode==="account"?(!safeAddress(config.to)||config.to.toLowerCase()===MA67_ADDRESS||config.cc):config.mode==="production"?(config.to!==MA67_ADDRESS||!safeAddress(config.cc)||config.cc.toLowerCase()===MA67_ADDRESS):(config.to!==TEST_ADDRESS||config.cc)))throw Error("config");
 socket=connect({hostname:config.host,port:config.port},{secureTransport:"on",allowHalfOpen:false});await deadline(socket.opened);reader=socket.readable.getReader();writer=socket.writable.getWriter();
 phase="SMTP-Begrüßung";await expect([220]);phase="EHLO";const capabilities=await command("EHLO radweg.stein.fun",[250]);const methods=capabilities.filter(x=>/^AUTH(?:[ =]|$)/i.test(x)).join(" ").toUpperCase().split(/[ =]+/);
 if(methods.includes("PLAIN")){phase="AUTH PLAIN";await command("AUTH PLAIN "+b64(encoder.encode("\0"+config.user+"\0"+config.password)),[235]);}
 else if(methods.includes("LOGIN")){phase="AUTH LOGIN";await command("AUTH LOGIN",[334]);await command(b64(encoder.encode(config.user)),[334]);await command(b64(encoder.encode(config.password)),[235]);}
 else{phase="AUTH (keine unterstützte Methode)";throw Error("auth");}
 phase="MAIL FROM";await command("MAIL FROM:<"+config.from+">",[250]);phase="RCPT TO";await command("RCPT TO:<"+config.to+">",[250,251]);if(config.mode==="production"){phase="RCPT TO (CC)";await command("RCPT TO:<"+config.cc+">",[250,251]);}phase="DATA";await command("DATA",[354]);phase="Annahme";await send(message.replace(/(^|\r\n)\./g,"$1..").replace(/\r\n$/,"")+"\r\n.\r\n");await expect([250]);accepted=true;return {accepted:true};
 }catch(cause){const uncertain=phase==="Annahme";const detail=Number.isInteger(cause.smtpCode)?" (SMTP "+cause.smtpCode+")":cause.message==="timeout"?" (Zeitüberschreitung)":"";const e=Error("SMTP: "+phase+detail+(uncertain?" – Annahme unklar, nicht erneut senden.":" – fehlgeschlagen."));e.uncertain=uncertain;throw e;}
 finally{try{if(accepted)await send("QUIT\r\n");}catch{}try{await socket?.close();}catch{}}
}

export function makeAccountMessage({from,to,id,subject,text,html,logo,date=new Date()}){
 if(!safeAddress(from)||!safeAddress(to)||to.toLowerCase()===MA67_ADDRESS||!/^[a-f0-9-]{36}$/.test(id)||/[\r\n]/.test(subject)||subject.length>120)throw Error("Ungültige Kontomail.");
 const outer="related-"+id,alt="alternative-"+id,enc=s=>lines(b64(encoder.encode(s)));
 return ["From: "+encoded("Radweg frei!")+" <"+from+">","To: "+to,"Reply-To: "+from,"Subject: "+encoded(subject),"Date: "+date.toUTCString(),"Message-ID: <"+id+"@stein.fun>","MIME-Version: 1.0",'Content-Type: multipart/related; boundary="'+outer+'"',"","--"+outer,'Content-Type: multipart/alternative; boundary="'+alt+'"',"","--"+alt,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",enc(text),"--"+alt,"Content-Type: text/html; charset=UTF-8","Content-Transfer-Encoding: base64","",enc(html),"--"+alt+"--","--"+outer,"Content-Type: image/svg+xml","Content-ID: <radweg-logo>","Content-Disposition: inline","Content-Transfer-Encoding: base64","",enc(logo),"--"+outer+"--",""].join("\r\n");
}
