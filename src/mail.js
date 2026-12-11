import {composeReport,outsideViennaBounds} from "../public/core.js";
export const TEST_ADDRESS="p@stein.fun",MAX_MAIL_BYTES=19000000;
const encoder=new TextEncoder();
const safeAddress=s=>typeof s==="string"&&/^[A-Za-z0-9.!#$%&'*+/=?^_{}|~-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/.test(s)&&s.length<=254;
export function mailConfig(env){
 if(env.MAIL_MODE!=="test"||env.SMTP_USER!==TEST_ADDRESS||env.MAIL_FROM!==TEST_ADDRESS||env.MAIL_TEST_RECIPIENT!==TEST_ADDRESS||String(env.SMTP_PORT)!=="465"||!env.SMTP_HOST||!/^[a-zA-Z0-9.-]+$/.test(env.SMTP_HOST)||!env.SMTP_PASSWORD)throw Error("Testversand noch nicht konfiguriert.");
 return {host:env.SMTP_HOST,port:465,user:TEST_ADDRESS,password:env.SMTP_PASSWORD,from:TEST_ADDRESS,to:TEST_ADDRESS};
}
function b64(bytes){let s="";for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
const encoded=s=>"=?UTF-8?B?"+b64(encoder.encode(s))+"?=";
const lines=s=>s.match(/.{1,76}/g)?.join("\r\n")||"";
export function makeMessage({replyTo,subject,body,attachments=[],id,date=new Date()}){
 if(!safeAddress(replyTo)||!/^[a-z0-9-]{36}$/.test(id))throw Error("Ungültige Maildaten.");
 if(typeof subject!=="string"||subject.length>120||/[\r\n]/.test(subject))throw Error("Ungültiger Betreff.");
 const boundary="radweg-"+id;
 const headers=["From: Radweg frei! <"+TEST_ADDRESS+">","To: "+TEST_ADDRESS,"Reply-To: "+replyTo,"Subject: "+encoded("[TEST] "+subject),"Date: "+date.toUTCString(),"Message-ID: <"+id+"@stein.fun>","MIME-Version: 1.0",'Content-Type: multipart/mixed; boundary="'+boundary+'"'];
 const parts=[headers.join("\r\n"),"", "--"+boundary,"Content-Type: text/plain; charset=UTF-8","Content-Transfer-Encoding: base64","",lines(b64(encoder.encode(body)))];
 for(const [i,bytes] of attachments.entries()){if(!(bytes instanceof Uint8Array)||bytes.length<4||bytes[0]!==255||bytes[1]!==216)throw Error("Ungültiges Versandbild.");parts.push("--"+boundary,'Content-Type: image/jpeg; name="Beweisfoto_'+(i+1)+'.jpg"','Content-Disposition: attachment; filename="Beweisfoto_'+(i+1)+'.jpg"',"Content-Transfer-Encoding: base64","",lines(b64(bytes)));}
 parts.push("--"+boundary+"--","");
 const message=parts.join("\r\n");if(encoder.encode(message).length>MAX_MAIL_BYTES)throw Error("E-Mail überschreitet 19 MB.");return message;
}
export function validateReport(data){
 if(data.privacyChecked!==true||!Array.isArray(data.photos)||!data.photos.length||data.photos.length>20)throw Error("Fotos und Datenschutzprüfung erforderlich.");
 if(data.addressPending||data.locationEligibility==="outside"||outsideViennaBounds(data.lat,data.lon))throw Error("Tatort außerhalb Wiens oder noch nicht geprüft.");
 if(typeof data.plate!=="string"||!/^[A-ZÄÖÜ0-9][A-ZÄÖÜ0-9 -]{1,14}$/i.test(data.plate.trim())||!/\d/.test(data.plate))throw Error("Genau ein gültiges Kennzeichen erforderlich.");
 const ids=data.photos.map(x=>data.exports?.[x]);if(ids.some(x=>typeof x!=="string"||!/^[a-f0-9-]{36}$/.test(x)||data.photos.includes(x))||new Set(ids).size!==ids.length||Object.keys(data.exports||{}).length!==ids.length)throw Error("Bearbeitete Versandbilder fehlen.");
 return {mail:composeReport(data),ids};
}
export async function smtpSend(connect,config,message){
 const socket=connect({hostname:config.host,port:config.port},{secureTransport:"on",allowHalfOpen:false});
 const reader=socket.readable.getReader(),writer=socket.writable.getWriter(),decoder=new TextDecoder();let buffer="",phase="connect",accepted=false;
 let timer;
 const deadline=op=>Promise.race([op,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error("SMTP timeout")),15000);})]).finally(()=>clearTimeout(timer));
 async function line(){while(!buffer.includes("\r\n")){const {value,done}=await deadline(reader.read());if(done)throw Error("SMTP disconnected");buffer+=decoder.decode(value,{stream:true});if(buffer.length>65536)throw Error("SMTP response too long");}const i=buffer.indexOf("\r\n"),s=buffer.slice(0,i);buffer=buffer.slice(i+2);return s;}
 async function expect(codes){let code;for(let i=0;i<100;i++){const s=await line(),m=/^(\d{3})([ -])/.exec(s);if(!m)throw Error("SMTP response invalid");if(code&&code!==m[1])throw Error("SMTP response invalid");code=m[1];if(m[2]===" "){if(!codes.includes(Number(code)))throw Error("SMTP rejected");return;}}throw Error("SMTP response too long");}
 async function send(s){await deadline(writer.write(encoder.encode(s)));}
 async function command(s,codes){await send(s+"\r\n");await expect(codes);}
 try{
 await deadline(socket.opened);await expect([220]);await command("EHLO radweg.stein.fun",[250]);await command("AUTH PLAIN "+b64(encoder.encode("\0"+config.user+"\0"+config.password)),[235]);await command("MAIL FROM:<"+TEST_ADDRESS+">",[250]);await command("RCPT TO:<"+TEST_ADDRESS+">",[250,251]);await command("DATA",[354]);phase="data";await send(message.replace(/(^|\r\n)\./g,"$1..")+"\r\n.\r\n");await expect([250]);accepted=true;return {accepted:true};
 }catch{const e=Error(phase==="data"?"SMTP-Annahme unklar – nicht erneut senden.":"SMTP-Verbindung oder Anmeldung fehlgeschlagen.");e.uncertain=phase==="data";throw e;}
 finally{try{if(accepted)await send("QUIT\r\n");}catch{}try{await socket.close();}catch{}}
}
