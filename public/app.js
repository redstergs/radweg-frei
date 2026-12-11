import {session} from "./session.js";
import {composeReport,incidentOptions,incidentDescription,outsideViennaBounds} from "./core.js";
import {readPhotoMetadata,viennaTime} from "./metadata.js";
const $=id=>document.getElementById(id);let user=null,record=null,queue=Promise.resolve(),records=[],step=0,urls=[],activeMap=null;
const steps=["Neuer Vorfall","Tatort und Tatzeit","Fahrzeug","Hergang","Fotos prüfen","Meldung prüfen"];
const error=e=>{$("flow-status").textContent=e.message||String(e);};
const run=fn=>async e=>{e?.preventDefault();try{await fn();}catch(e){error(e);}};
function page(id){if(activeMap){activeMap.remove();activeMap=null;}for(const url of urls)URL.revokeObjectURL(url);urls=[];for(const x of document.querySelectorAll("[data-page]"))x.hidden=x.id!==id;}
function el(tag,text,parent){const x=document.createElement(tag);if(text)x.textContent=text;parent?.append(x);return x;}
function button(parent,text,fn){const b=el("button",text,parent);b.type="button";b.addEventListener("click",run(fn));return b;}
function field(parent,label,key,type="text"){const l=el("label",label,parent),x=el(type==="textarea"?"textarea":"input","",l);if(type!=="textarea")x.type=type;x.value=record.data[key]||"";x.dataset.field=key;x.addEventListener("input",()=>{record.data[key]=x.value;record.data.manualFields??={};record.data.manualFields[key]=true;save().catch(error);});return x;}
async function api(path,opts){const r=await fetch("/api/reports/"+path,{...opts,headers:{...opts?.headers,"X-Radweg-Owner":user?.id||""}});const d=await r.json();if(!r.ok){const e=Error(d.error);e.status=r.status;e.code=d.code;throw e;}return d;}
function dbOpen(name,store){return new Promise((ok,no)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>r.result.createObjectStore(store);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});}
async function local(method,key,value){const db=await dbOpen("radweg-drafts","drafts");try{return await new Promise((ok,no)=>{const t=db.transaction("drafts",method==="get"||method==="getAll"?"readonly":"readwrite"),s=t.objectStore("drafts"),r=method==="put"?s.put(value,key):method==="getAll"?s.getAll():s[method](key);t.oncomplete=()=>ok(r.result);t.onerror=()=>no(t.error);});}finally{db.close();}}
async function persist(r){await local("put",r.owner+":"+r.id,r);}
async function sync(r){if(!navigator.onLine||!user||r.owner!==user.id||!r.dirty||r.discarding)return;
 const owner=r.owner,check=()=>{if(user?.id!==owner)throw Error("Benutzer gewechselt");};
 // Persist a stable transaction before sending; retry the identical operation after lost responses.
 if(!r.inflight){r.inflight={data:structuredClone(r.data),pending:[...r.pending],revision:r.revision,operation:r.operation};await persist(r);}
 const t=r.inflight;check();const d=await api(r.id,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({data:t.data,revision:t.revision,operation:t.operation})});
 for(const p of t.pending){check();await api(r.id+"/"+p.id,{method:"PUT",headers:{"Content-Type":p.file.type},body:p.file});}
 r.revision=d.revision;r.pending=r.pending.filter(p=>!t.pending.some(x=>x.id===p.id));r.inflight=null;r.dirty=r.operation!==t.operation;await persist(r);if(r.dirty)await sync(r);
}
function save(r=record){if(!r||r.discarding)return Promise.resolve();if(r===record)r.data.step=step;r.dirty=true;r.operation=crypto.randomUUID();
 // Queue local writes separately from network so weak connectivity never blocks capture.
 const snapshot=structuredClone(r);const localWrite=persist(snapshot);localWrite.catch(error);
 queue=queue.catch(()=>{}).then(async()=>{await localWrite;if(user?.id!==r.owner)return;await persist(r);try{await sync(r);$("flow-status").textContent="";}catch(e){if(e.code==="DISCARDED"){r.discarding=true;await local("delete",r.owner+":"+r.id);if(record===r){record=null;page("home");}return;}error(new Error("Lokal gespeichert – Synchronisierung fehlgeschlagen: "+e.message));}});
 return localWrite;
}
async function refresh(){await queue;if(!user?.id)return;const owner=user.id;const localRows=(await local("getAll")).filter(x=>x.owner===owner);if(user?.id!==owner)return;let remote=[];try{remote=(await api("list")).reports.map(x=>({...x,owner:user.id,pending:[],dirty:false}));}catch(e){error(e);}if(user?.id!==owner)return;const m=new Map(remote.map(x=>[x.id,x]));for(const x of localRows){if(x.dirty||!m.has(x.id))m.set(x.id,x);}for(const r of [record,...records])if(r&&r.owner===owner&&!r.discarding&&(recognitionJobs.has(r.id)||prefillJobs.has(r.id))&&m.has(r.id))m.set(r.id,r);records=[...m.values()];$("open-count").textContent=String(records.filter(x=>x.status!=="sent").length);}
async function home(){page("home");refresh().catch(error);}
function list(sent){page("records");$("records-title").textContent=sent?"Historie":"Offene Vorfälle";const root=$("record-list");root.replaceChildren();const rows=records.filter(x=>(x.status==="sent")===sent);if(!rows.length)el("p","Keine Vorfälle",root);for(const r of rows){const row=el("div","",root);row.className="draft-row";button(row,(r.data.address||"Neuer Vorfall")+" · "+(r.data.date||"Datum offen"),async()=>{record=r;step=r.data.step||0;render();if(!sent)startPrefill(r);});if(!sent){const del=button(row,"Verwerfen",()=>discard(r));del.className="secondary danger";}}}
async function addPhotos(files){for(const file of files){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15000000)throw Error("Bitte JPEG, PNG oder WebP bis 15 MB auswählen.");const meta=await readPhotoMetadata(file);if(!record.data.photos.length){record.data.date=meta.date||"";record.data.dateSource=meta.date?"EXIF":"unbekannt";}if(!Number.isFinite(record.data.lat)&&Number.isFinite(meta.lat)&&Number.isFinite(meta.lon)){record.data.lat=meta.lat;record.data.lon=meta.lon;record.data.locationSource="EXIF";}const id=crypto.randomUUID();record.pending.push({id,file});record.data.photos.push(id);record.data.privacyChecked=false;record.data.exports={};}await save();}
async function capture(files){if(!files.length)return;if(!user?.id)throw Error("Anmeldung noch nicht bereit. Bitte erneut anmelden.");record={id:crypto.randomUUID(),owner:user.id,revision:0,status:"draft",pending:[],data:{photos:[],step:0,date:"",address:"",plate:"",description:""}};step=0;const r=record;await addPhotos(files);startPrefill(r);render();}
function photoURL(id){const p=record.pending.find(x=>x.id===id);if(!p)return "/api/reports/"+record.id+"/"+id;const url=URL.createObjectURL(p.file);urls.push(url);return url;}
function photos(parent){for(const id of record.data.photos){const img=el("img","",parent);img.className="photo-preview";img.src=photoURL(id);img.alt="Beweisfoto";}}
function render(){page("wizard");$("step-title").textContent=steps[step];const root=$("step-body");root.replaceChildren();$("back").disabled=step===0;$("next").hidden=step===0||step===5;
if(step===0){photos(root);const address=el("p",record.data.address||"",root);address.dataset.field="address";if(record.data.date)el("p",record.data.date.replace("T"," · "),root);if(Number.isFinite(record.data.lat)&&Number.isFinite(record.data.lon))el("p","GPS aus Foto: "+record.data.lat.toFixed(5)+", "+record.data.lon.toFixed(5),root);else el("small","Keine GPS-Daten im importierten Foto gefunden.",root);const i=el("input","",root);i.type="file";i.accept="image/*";i.multiple=true;i.hidden=true;i.onchange=run(async()=>{await addPhotos([...i.files]);startPrefill(record);render();});button(root,"Weiteres Foto",()=>i.click());button(root,"Jetzt melden",async()=>{step=1;await save();render();});button(root,"Für später",home);button(root,"Verwerfen",()=>discard(record)).className="secondary danger";}
if(step===1){field(root,"Tatzeit (Wien)","date","datetime-local");const addressInput=field(root,"Tatort","address");if(record.data.dateSource==="EXIF")el("small","Aufnahmezeit aus EXIF – bitte bestätigen.",root);button(root,"Aktuelle Uhrzeit übernehmen",async()=>{record.data.date=viennaTime();record.data.dateSource="manuell";await save();render();});map(root,addressInput);}
if(step===2){field(root,"Kennzeichen","plate");field(root,"Automarke","make");field(root,"Modell (optional)","model");field(root,"Farbe (optional)","color");const status=el("small","",root);status.id="recognition-status";status.setAttribute("role","status");button(root,"Fahrzeug erneut erkennen",()=>recognize(record,true)).className="secondary";renderRecognition(record);}
if(step===3){const r=record,d=r.data;d.incidentOptions??=[];d.incidentExtra??=d.description||"";el("small","Wie wurdest du behindert?",root);const preview=el("p","");const update=()=>{d.description=incidentDescription(d.incidentOptions,d.incidentExtra);preview.textContent=d.description||"Noch keine Beschreibung eingegeben.";save(r).catch(error);};for(const [i,label] of incidentOptions.entries()){const l=el("label","",root);l.className="incident-option";const c=el("input","",l);c.type="checkbox";c.checked=d.incidentOptions.includes(i);l.append(document.createTextNode(label));c.onchange=()=>{d.incidentOptions=d.incidentOptions.filter(x=>x!==i);if(c.checked)d.incidentOptions.push(i);update();};}const l=el("label","Ergänzende Beschreibung (optional)",root),t=el("textarea","",l);t.value=d.incidentExtra;t.rows=4;t.oninput=()=>{d.incidentExtra=t.value;update();};el("small","Automatisch erzeugter Meldungstext",root);root.append(preview);preview.textContent=incidentDescription(d.incidentOptions,d.incidentExtra)||"Noch keine Beschreibung eingegeben.";}
if(step===4){for(const id of record.data.photos)editor(root,id);const l=el("label","",root),c=el("input","",l);c.type="checkbox";c.checked=!!record.data.privacyChecked;l.append(" Personen und fremde Kennzeichen geprüft");c.onchange=()=>{record.data.privacyChecked=c.checked;save().catch(error);};}
if(step===5){try{const m=composeReport(record.data);el("pre",m.subject+"\n\n"+m.body,root);}catch(e){el("p",e.message,root);}for(const id of Object.values(record.data.exports||{})){const img=el("img","",root);img.className="photo-preview";img.alt="Anonymisiertes Versandbild";img.src=photoURL(id);}el("p","Versand noch nicht eingerichtet. Entwurf bleibt gespeichert.",root);button(root,"Zurück zur Startseite",home);}}
async function shared(){const id=new URLSearchParams(location.search).get("shared");if(!id)return;const db=await dbOpen("radweg-share","inbox");try{const files=await new Promise((ok,no)=>{const r=db.transaction("inbox").objectStore("inbox").get(id);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});if(files?.length){await capture(files);await new Promise((ok,no)=>{const t=db.transaction("inbox","readwrite");t.objectStore("inbox").delete(id);t.oncomplete=ok;t.onerror=()=>no(t.error);});}history.replaceState(null,"",location.pathname);}finally{db.close();}}
session.subscribe(async account=>{user=account;if(!user){record=null;records=[];for(const url of urls)URL.revokeObjectURL(url);urls=[];$("step-body").replaceChildren();$("record-list").replaceChildren();return;}$("admin-button").hidden=user.role!=="admin";$("profile").textContent=user.name+" · "+user.email;try{await home();await shared();if(navigator.onLine)retry().catch(error);}catch(e){error(e);}});
$("camera-button").onclick=()=>{if(user?.id)$("camera-input").click();};$("gallery-button").onclick=()=>{if(user?.id)$("gallery-input").click();};for(const id of ["camera-input","gallery-input"])$(id).onchange=run(async()=>{await capture([...$(id).files]);$(id).value="";});
$("home-button").onclick=run(home);$("menu-button").onclick=()=>page("menu");$("app-settings-button").onclick=()=>{page("app-settings");let toggle=$("ai-toggle");if(!toggle){const l=el("label","",$("app-settings"));toggle=el("input","",l);toggle.id="ai-toggle";toggle.type="checkbox";l.append(" Automatische Fahrzeugerkennung (Cloudflare Workers AI)");toggle.onchange=()=>{if(toggle.checked&&!confirm("Verkleinerte Fotos ohne EXIF-Daten werden zur Erkennung an Cloudflare Workers AI übermittelt. Aktivieren?")){toggle.checked=false;return;}localStorage.setItem("radweg-ai-"+user.id,toggle.checked?"yes":"no");};}toggle.checked=localStorage.getItem("radweg-ai-"+user.id)==="yes";if(user.role==="admin"&&!$("ai-activate")){const link=el("a","Meta-Lizenz und Nutzungsbedingungen",$("app-settings"));link.href="https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/";link.target="_blank";link.rel="noopener noreferrer";const b=button($("app-settings"),"KI-Modell freigeben",async()=>{if(!confirm("Ich habe die Meta-Lizenz und Acceptable Use Policy gelesen und akzeptiere diese für dieses Cloudflare-Konto."))return;await api("ai-activate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accept:true})});alert("KI-Modellfreigabe angefragt und erfolgreich beantwortet.");});b.id="ai-activate";}};$("user-settings-button").onclick=()=>page("user-settings");$("admin-button").onclick=()=>{if(user?.role==="admin")page("admin-page");};$("open-button").onclick=run(async()=>{await refresh();list(false);});$("history-button").onclick=run(async()=>{await refresh();list(true);});$("close").onclick=run(home);$("back").onclick=run(async()=>{if(step>0)step--;await save();render();});$("next").onclick=run(async()=>{if(step===1&&(!record.data.date||!record.data.address.trim()))throw Error("Tatzeit und Adresse bitte bestätigen.");if(step===1&&(record.data.addressPending||outsideViennaBounds(record.data.lat,record.data.lon)||record.data.locationEligibility==="outside"))throw Error("Tatort für eine MA67-Meldung bitte innerhalb Wiens bestätigen.");if(step===2&&!record.data.plate.trim())throw Error("Kennzeichen eingeben.");if(step===2)record.data.vehicleConfirmed=true;if(step===3&&!record.data.description.trim())throw Error("Hergang beschreiben.");if(step===4){if(!record.data.privacyChecked)throw Error("Bitte Fotos auf Datenschutz prüfen.");await buildExports(record);await save();}if(step<5)step++;await save();render();});
window.addEventListener("online",()=>{if(user){if(record)startPrefill(record);retry().catch(error);}});async function retry(){await queue;for(const r of (await local("getAll")).filter(x=>x.owner===user.id&&x.dirty)){if(record?.id===r.id)await sync(record);else await sync(r);}await refresh();}if("serviceWorker"in navigator)navigator.serviceWorker.register("/sw.js").catch(error);
function map(root,addressInput){
 const d=record.data,ownerRecord=record,hasPosition=Number.isFinite(d.lat)&&Number.isFinite(d.lon)&&Math.abs(d.lat)<=85&&Math.abs(d.lon)<=180;
 const hint=el("small",hasPosition?"Tatort auf der Karte prüfen. Marker verschieben oder Karte antippen.":"Keine GPS-Daten vorhanden. Bitte Tatort auf der Karte markieren.",root);
 const wrap=el("div","",root);wrap.className="incident-map";wrap.setAttribute("aria-label","Interaktive Tatortkarte");
 const feedback=el("p","",root);feedback.setAttribute("role","status");feedback.className="map-feedback";
 const L=globalThis.L;
 if(!L){feedback.textContent="Karte konnte nicht geladen werden. Adresse bitte manuell eingeben.";return;}
 const m=activeMap=L.map(wrap,{zoomControl:true,attributionControl:true,scrollWheelZoom:false}).setView(hasPosition?[d.lat,d.lon]:[48.2082,16.3738],hasPosition?18:13);
 const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',referrerPolicy:"strict-origin-when-cross-origin"}).addTo(m);
 tiles.on("tileerror",()=>{feedback.textContent="Kartendaten derzeit nicht erreichbar. Adresse kann manuell eingegeben werden.";});
 tiles.on("load",()=>{if(feedback.textContent.startsWith("Kartendaten"))feedback.textContent="";});
 const icon=L.divIcon({className:"incident-pin",html:'<span></span>',iconSize:[32,40],iconAnchor:[16,38]});let marker=null;
 let reverseSequence=0;
 function place(latlng,changed=true){if(record!==ownerRecord||activeMap!==m)return;if(!marker){marker=L.marker(latlng,{draggable:true,icon,title:"Tatort verschieben"}).addTo(m);marker.on("dragend",()=>place(marker.getLatLng()));}else marker.setLatLng(latlng);if(changed){clearSuggestions();d.lat=latlng.lat;d.lon=latlng.lng;d.locationConfirmed=true;d.locationSource="manuell";d.address="";addressInput.value="";d.manualFields??={};delete d.manualFields.address;d.addressNeedsReview=true;d.locationEligibility=outsideViennaBounds(d.lat,d.lon)?"outside":"unknown";lookupPosition();}}
 async function lookupPosition(){const lat=d.lat,lon=d.lon,ticket=++reverseSequence;const valid=()=>record===ownerRecord&&activeMap===m&&ticket===reverseSequence&&d.lat===lat&&d.lon===lon;
 if(outsideViennaBounds(lat,lon)){d.locationEligibility="outside";d.addressPending=false;feedback.textContent="Tatort außerhalb Wiens – keine MA67-Meldung möglich. Koordinaten bleiben erhalten.";await save(ownerRecord);return;}
 d.addressPending=true;feedback.textContent="Adresse wird ermittelt …";await save(ownerRecord);
 try{const result=await api("geocode?lat="+lat+"&lon="+lon);if(!valid())return;d.locationEligibility="vienna";if(!d.manualFields?.address){d.address=result.address;d.addressSource="Kartenposition";addressInput.value=result.address;d.addressNeedsReview=false;}feedback.textContent="Adresse automatisch ermittelt. Bitte prüfen.";}
 catch(e){if(!valid())return;d.locationEligibility="unknown";feedback.textContent="Keine Wiener Adresse bestätigt. Adresse manuell eingeben und Tatort prüfen.";}
 finally{if(valid()){d.addressPending=false;await save(ownerRecord);}}
 }
 if(hasPosition)place(L.latLng(d.lat,d.lon),false);
 m.on("click",e=>place(e.latlng));
 requestAnimationFrame(()=>{if(activeMap===m)m.invalidateSize();});
 const locate=button(root,"◎",async()=>{if(!navigator.geolocation)throw Error("Standortbestimmung nicht verfügbar.");feedback.textContent="Standort wird ermittelt …";try{const p=await new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{enableHighAccuracy:true,timeout:12000,maximumAge:0}));if(record!==ownerRecord||activeMap!==m)return;const ll=L.latLng(p.coords.latitude,p.coords.longitude);m.setView(ll,18);place(ll);}catch{if(activeMap===m)feedback.textContent="Standort nicht verfügbar. Tatort auf der Karte wählen.";}});locate.className="secondary map-locate";locate.title="Aktuellen Standort verwenden";locate.setAttribute("aria-label",locate.title);
 const matches=el("div","",root);matches.className="address-matches";addressInput.parentElement.after(matches);
 let suggestTimer,sequence=0,controller=null;
 const clearSuggestions=()=>{clearTimeout(suggestTimer);controller?.abort();sequence++;matches.replaceChildren();};
 async function chooseAddress(candidate){if(record!==ownerRecord||activeMap!==m)return;clearSuggestions();if(candidate.kind==="street"){addressInput.value=candidate.address+" ";d.address=addressInput.value;d.manualFields??={};d.manualFields.address=true;d.addressNeedsReview=true;await save();addressInput.focus();return;}const ll=L.latLng(candidate.lat,candidate.lon);m.setView(ll,18);reverseSequence++;place(ll,false);d.lat=ll.lat;d.lon=ll.lng;d.locationSource="Adresssuche";d.locationConfirmed=true;d.locationEligibility="vienna";d.addressPending=false;d.address=candidate.address;d.addressSource="Adresssuche";d.addressNeedsReview=false;addressInput.value=candidate.address;await save();feedback.textContent="Adresse und Kartenposition übernommen. Bitte prüfen.";}
 addressInput.autocomplete="off";
 addressInput.addEventListener("input",()=>{clearSuggestions();const query=addressInput.value.trim();if(query.length<3)return;const ticket=sequence;suggestTimer=setTimeout(async()=>{controller=new AbortController();try{const result=await api("address-suggest?q="+encodeURIComponent(query),{signal:controller.signal});if(ticket!==sequence||record!==ownerRecord||activeMap!==m||addressInput.value.trim()!==query)return;for(const candidate of result.matches||[])button(matches,candidate.address,()=>chooseAddress(candidate)).className="secondary";}catch(e){if(e.name!=="AbortError"&&ticket===sequence&&activeMap===m)feedback.textContent="Adressvorschläge derzeit nicht verfügbar."; }},350);});
 addressInput.addEventListener("keydown",e=>{if(e.key==="Escape")clearSuggestions();});
 if(hasPosition&&(d.addressPending||!d.address&&!d.manualFields?.address))lookupPosition().catch(error);else if(outsideViennaBounds(d.lat,d.lon))feedback.textContent="Tatort außerhalb Wiens – keine MA67-Meldung möglich.";
 el("small","Adressabfrage: Stadt Wien – data.wien.gv.at.",root);
}
function editor(root,id){
 const item=el("div","",root),canvas=el("canvas","",item),ctx=canvas.getContext("2d");let base=null,start=null,masks=[...(record.data.masks?.[id]||[])],mode="pixel";const im=new Image();im.onload=()=>{base=im;const s=Math.min(1,1800/Math.max(im.width,im.height));canvas.width=Math.max(1,Math.round(im.width*s));canvas.height=Math.max(1,Math.round(im.height*s));draw();};im.src=photoURL(id);
 function draw(){if(!base)return;ctx.drawImage(base,0,0,canvas.width,canvas.height);for(const m of masks){const x=Math.floor(m.x*canvas.width),y=Math.floor(m.y*canvas.height),w=Math.ceil(m.w*canvas.width),h=Math.ceil(m.h*canvas.height);if(w<1||h<1)continue;if(m.mode==="black"){ctx.fillStyle="#000";ctx.fillRect(x,y,w,h);}else{const tiny=document.createElement("canvas");tiny.width=Math.max(1,Math.floor(w/28));tiny.height=Math.max(1,Math.floor(h/28));tiny.getContext("2d").drawImage(canvas,x,y,w,h,0,0,tiny.width,tiny.height);ctx.imageSmoothingEnabled=false;ctx.drawImage(tiny,x,y,w,h);ctx.imageSmoothingEnabled=true;}}}
 function pt(e){const r=canvas.getBoundingClientRect();return {x:Math.min(1,Math.max(0,(e.clientX-r.left)/r.width)),y:Math.min(1,Math.max(0,(e.clientY-r.top)/r.height))};}
 function changed(){record.data.masks??={};record.data.masks[id]=masks;record.data.privacyChecked=false;record.data.exports={};const checkbox=root.querySelector("input[type=checkbox]");if(checkbox)checkbox.checked=false;save().catch(error);draw();}
 canvas.onpointerdown=e=>{if(!base)return;start=pt(e);canvas.setPointerCapture(e.pointerId);};canvas.onpointerup=e=>{if(!start)return;const p=pt(e);masks.push({x:Math.min(p.x,start.x),y:Math.min(p.y,start.y),w:Math.abs(p.x-start.x),h:Math.abs(p.y-start.y),mode});start=null;changed();};canvas.onpointercancel=()=>{start=null;};
 const row=el("div","",item);row.className="step-actions";button(row,"Verpixeln",()=>{mode="pixel";});button(row,"Abdecken",()=>{mode="black";});button(row,"Rückgängig",()=>{masks.pop();changed();});el("small","Für sichere Anonymisierung vollständig abdecken.",item);
}

async function buildExports(r){
 const outputs={},pending=[];
 for(const id of r.data.photos){
  const source=r.pending.find(p=>p.id===id)?.file||await (async()=>{const response=await fetch("/api/reports/"+r.id+"/"+id,{headers:{"X-Radweg-Owner":r.owner}});if(!response.ok)throw Error("Originalfoto nicht verfügbar.");return response.blob();})();
  const bitmap=await createImageBitmap(source);
  try{
   const canvas=document.createElement("canvas"),scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const ctx=canvas.getContext("2d");ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
   for(const mask of r.data.masks?.[id]||[]){
    const x=Math.floor(mask.x*canvas.width),y=Math.floor(mask.y*canvas.height),w=Math.ceil((mask.x+mask.w)*canvas.width)-x,h=Math.ceil((mask.y+mask.h)*canvas.height)-y;
    if(w<1||h<1)continue;
    // Export deliberately uses opaque masks even when the editor uses pixelation.
    ctx.fillStyle="#000";ctx.fillRect(x,y,w,h);
   }
   const blob=await new Promise((ok,no)=>canvas.toBlob(b=>b?ok(b):no(Error("Bildexport fehlgeschlagen.")),"image/jpeg",.88));
   const eid=crypto.randomUUID();outputs[id]=eid;pending.push({id:eid,file:blob});
  }finally{bitmap.close();}
 }
 r.data.exports=outputs;r.pending.push(...pending);
}

window.radwegBeforeLogout=async()=>{await queue;const rows=(await local("getAll")).filter(x=>x.owner===user?.id);if(rows.some(x=>x.dirty||x.pending?.length))throw Error("Noch nicht synchronisierte Vorfälle. Bitte zuerst Internetverbindung herstellen.");for(const r of rows)await local("delete",r.owner+":"+r.id);};

const prefillJobs=new Map(),recognitionJobs=new Map();
function showPrefill(r,key,value){if(record!==r||$("wizard").hidden)return;const node=$("step-body").querySelector('[data-field="'+key+'"]');if(!node)return;if(node.matches("input,select,textarea")){if(document.activeElement!==node||(!node.value&&!r.data.manualFields?.[key]))node.value=value;}else node.textContent=value;}
async function prefillAddress(r){
 if(!r||r.discarding||user?.id!==r.owner||!navigator.onLine||r.data.address||r.data.manualFields?.address||r.data.locationSource!=="EXIF"||!Number.isFinite(r.data.lat)||!Number.isFinite(r.data.lon))return;
 if(prefillJobs.has(r.id))return prefillJobs.get(r.id);
 const lat=r.data.lat,lon=r.data.lon;
 const job=(async()=>{try{const result=await api("geocode?lat="+lat+"&lon="+lon);if(r.discarding||user?.id!==r.owner||r.data.lat!==lat||r.data.lon!==lon||r.data.address||r.data.manualFields?.address)return;r.data.address=result.address;r.data.addressSource="GPS-Vorschlag";await save(r);showPrefill(r,"address",result.address);}catch{}finally{prefillJobs.delete(r.id);}})();prefillJobs.set(r.id,job);return job;
}
function recognitionStatus(r,patch){
 if(r.discarding||user?.id!==r.owner)return;
 r.data.recognition={...(r.data.recognition||{}),...patch};
 if(record===r&&!$("wizard").hidden&&step===2)renderRecognition(r);
}
function renderRecognition(r){
 const root=$("recognition-status");if(!root)return;
 const stage=r.data.recognition?.stage;
 root.textContent=["loading","ready","sending"].includes(stage)&&recognitionJobs.has(r.id)?"Fahrzeugdaten werden erkannt …":stage==="error"?"Automatische Erkennung fehlgeschlagen. Bitte erneut versuchen oder manuell eingeben.":stage==="success"?"Automatisch erkannte Angaben bitte am Foto überprüfen.":"Fahrzeugdaten bitte am Foto überprüfen.";
}
function startPrefill(r){
 if(!r||r.status==="sent"||r.discarding)return;
 prefillAddress(r).catch(()=>{});
 if(!r.data.recognition?.completed&&!r.data.vehicleConfirmed)recognize(r).catch(()=>{});
}
async function recognize(r,explicit=false){
 if(!r||r.discarding||user?.id!==r.owner||!r.data.photos.length)return;
 if(!navigator.onLine){if(explicit){recognitionStatus(r,{stage:"error",completed:false});await save(r);}return;}
 if(!explicit&&localStorage.getItem("radweg-ai-"+r.owner)!=="yes")return;
 if(explicit&&localStorage.getItem("radweg-ai-"+r.owner)!=="yes"){if(!confirm("Für die Fahrzeugerkennung wird eine verkleinerte Kopie des Fotos ohne EXIF-Daten an Cloudflare Workers AI übermittelt. Fortfahren?"))return;localStorage.setItem("radweg-ai-"+r.owner,"yes");}
 if(recognitionJobs.has(r.id))return recognitionJobs.get(r.id);
 const job=(async()=>{let stage="Bildvorbereitung";try{
 recognitionStatus(r,{stage:"loading",completed:false});
 const id=r.data.photos[0];const source=r.pending.find(p=>p.id===id)?.file||await (async()=>{const res=await fetch("/api/reports/"+r.id+"/"+id);if(!res.ok)throw Error("Originalfoto nicht verfügbar (HTTP "+res.status+").");return res.blob();})();
 const bitmap=await createImageBitmap(source);let blob,dimensions;
 try{const c=document.createElement("canvas"),scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height));c.width=Math.max(1,Math.round(bitmap.width*scale));c.height=Math.max(1,Math.round(bitmap.height*scale));const ctx=c.getContext("2d");if(!ctx)throw Error("Canvas nicht verfügbar.");ctx.drawImage(bitmap,0,0,c.width,c.height);blob=await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(Error("JPEG-Erstellung fehlgeschlagen.")),"image/jpeg",.88));dimensions=c.width+" × "+c.height;}finally{bitmap.close();}
 if(r.discarding||user?.id!==r.owner)return;
 recognitionStatus(r,{stage:"ready"});
 stage="KI-Anfrage";recognitionStatus(r,{stage:"sending"});
 const result=await api("recognize",{method:"POST",headers:{"Content-Type":"image/jpeg"},body:blob});
 if(r.discarding||user?.id!==r.owner||r.data.photos[0]!==id)return;
 
 stage="Antwortauswertung";
 const suggestions={};for(const key of ["plate","make","model","color"]){if(typeof result[key]==="string"&&result[key])suggestions[key]=result[key];}
 for(const key of ["plate","make","model","color"]){if(suggestions[key]&&!r.data.manualFields?.[key]&&(!r.data[key]||explicit&&!r.data.vehicleConfirmed)){r.data[key]=suggestions[key];showPrefill(r,key,suggestions[key]);}}
 r.data.recognition={stage:Object.keys(suggestions).length?"success":"error",completed:true};if(record===r&&step===2&&!$("wizard").hidden)renderRecognition(r);
 await save(r);
 }catch(e){if(!r.discarding&&user?.id===r.owner){r.data.recognition={stage:"error",completed:false};if(record===r&&step===2&&!$("wizard").hidden)renderRecognition(r);await save(r).catch(error);}}finally{recognitionJobs.delete(r.id);if(record===r&&step===2&&!$("wizard").hidden)renderRecognition(r);}})();recognitionJobs.set(r.id,job);if(record===r&&step===2&&!$("wizard").hidden)renderRecognition(r);return job;
}

async function discard(r){
 if(!r||r.owner!==user?.id||r.status==="sent"||r.discarding)return;
 if(!navigator.onLine)throw Error("Zum endgültigen Verwerfen bitte eine Internetverbindung herstellen.");
 if(!confirm("Diesen Entwurf samt allen Fotos unwiderruflich löschen?"))return;
 r.discarding=true;
 try{
  await queue;
  await api(r.id,{method:"DELETE"});
  await local("delete",r.owner+":"+r.id);
  if(record?.id===r.id)record=null;
  records=records.filter(x=>x.id!==r.id);
  $("step-body").replaceChildren();await home();
 }catch(e){r.discarding=false;throw e;}
}
