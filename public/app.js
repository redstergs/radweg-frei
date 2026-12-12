import {filterRecords,groupSites} from "./archive.js";
import {icon,decorate} from "./icons.js";
import {VERSION} from "./version.js";
import {FULL,rectangle,normalizedRect,moveCrop,paintPhoto,pointInCrop,zoomCrop,panCrop,toggleMaskTool} from "./photo-editor.js";
import {session} from "./session.js";
import {composeReport,incidentOptions,incidentDescription,outsideViennaBounds,FLOW,adjacentStep,obstructionTypes,draftMail,finalMail,weekdayVienna,cycleSurfaces,selectedSurfaces,observationDescription} from "./core.js";
import {readPhotoMetadata,viennaTime} from "./metadata.js";
const $=id=>document.getElementById(id);let user=null,record=null,queue=Promise.resolve(),records=[],step=0,urls=[],activeMap=null;
const steps=["Neuer Vorfall","Ort und Zeitpunkt","Fahrzeug","Hergang","Fotos bearbeiten","Meldung versenden"]; const navigation=[[4,"Foto"],[2,"Fahrzeug"],[1,"Ort"],[3,"Hergang"],[5,"Versand"]];
let statusTimer;function status(message,kind="info"){clearTimeout(statusTimer);const node=$("flow-status");node.textContent=message;node.dataset.kind=kind;if(kind==="success")statusTimer=setTimeout(()=>{node.textContent="";},4500);}const error=e=>status(e.message||String(e),"error");
const run=fn=>async e=>{e?.preventDefault();try{await fn();}catch(e){error(e);}};
let route={page:"home"},restoring=false,historyReady=false,menuOpen=false;
function routeState(next,replace=false){const state={radweg:true,owner:user?.id,route:next};history[replace?"replaceState":"pushState"](state,"",location.pathname+location.search);route=next;}
function menuToggle(open,write=true){if(open===menuOpen)return;menuOpen=open;$("menu").hidden=!open;$("menu-button").setAttribute("aria-expanded",String(open));decorate($("menu-button"),open?"close":"menu");if(open&&write)history.pushState({radweg:true,owner:user?.id,route,overlay:"menu"},"");}
function closeMenu(){if(!menuOpen)return;menuToggle(false,false);if(history.state?.overlay==="menu")history.replaceState({radweg:true,owner:user?.id,route},"");}
function page(id){const next={page:id,...(id==="records"?{sent:recordMode}:id==="wizard"?{id:record?.id,step}: {})};const old=route;const wasMenu=menuOpen;closeMenu();if(!restoring&&historyReady&&JSON.stringify(old)!==JSON.stringify(next))routeState(next,wasMenu||old.page==="wizard"&&id==="wizard"&&old.id===next.id);else route=next;
 $("breadcrumbs").hidden=id!=="wizard"||step===0;document.body.classList.toggle("in-wizard",id==="wizard");window.scrollTo(0,0);if(activeMap){activeMap.remove();activeMap=null;}for(const url of urls)URL.revokeObjectURL(url);urls=[];for(const x of document.querySelectorAll("[data-page]"))x.hidden=x.id!==id;
 const titles={"app-settings":"App-Einstellungen","user-settings":"Benutzereinstellungen","admin-page":"Benutzerverwaltung","records":recordMode?"Historie":"Offene Vorfälle","overview-map":"Vorfallkarte"};$("subnav").hidden=!titles[id]&&!(id==="wizard"&&(step===0||record?.status==="sent"));$("sub-title").textContent=titles[id]||"Vorfall";}
async function restoreRoute(next){restoring=true;try{if(next.page==="records")list(!!next.sent);else if(next.page==="overview-map")overview();else if(next.page==="wizard"){const r=record?.id===next.id?record:records.find(x=>x.id===next.id);if(!r||r.discarding){await home();return;}record=r;step=r.status==="sent"?5:r.data.step??next.step??0;render();}else if(next.page==="app-settings")$("app-settings-button").click();else if(next.page==="user-settings")$("user-settings-button").click();else if(next.page==="admin-page"&&user?.role==="admin")$("admin-button").click();else await home();}finally{restoring=false;}}
window.addEventListener("popstate",async e=>{if(!user)return;const dialog=document.querySelector(".photo-dialog[open]");if(dialog){history.pushState({radweg:true,owner:user.id,route,overlay:"editor"},"");dialog.querySelector(".editor-finish")?.click();return;}if(menuOpen){menuToggle(false,false);if(e.state?.route&&JSON.stringify(e.state.route)===JSON.stringify(route))return;}if(e.state?.owner!==user.id){await restoreRoute({page:"home"});routeState({page:"home"},true);return;}await restoreRoute(e.state.route||{page:"home"});});
function goBack(){if(history.state?.radweg&&route.page!=="home")history.back();else home();}
function el(tag,text,parent){const x=document.createElement(tag);if(text)x.textContent=text;parent?.append(x);return x;}
function button(parent,text,fn){const b=el("button",text,parent);b.type="button";const map={"▦ Verpixeln":["pixel","Verpixeln"],"■ Abdecken":["cover","Abdecken"],"↶ Rückgängig":["undo","Rückgängig"],"↺":["reset",""],"✎ Foto bearbeiten":["edit","Foto bearbeiten"],"◎":["locate",""],"Fertig":["check","Fertig"]};if(map[text])decorate(b,...map[text]);b.addEventListener("click",run(fn));return b;}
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
function save(r=record){if(!r||r.discarding||r.status==="sent"||r.sending)return Promise.resolve();if(r===record){r.data.step=step;r.data.flowVersion=2;}r.dirty=true;r.operation=crypto.randomUUID();
 // Queue local writes separately from network so weak connectivity never blocks capture.
 const snapshot=structuredClone(r);const localWrite=persist(snapshot);localWrite.catch(error);
 queue=queue.catch(()=>{}).then(async()=>{await localWrite;if(user?.id!==r.owner)return;await persist(r);try{await sync(r);$("flow-status").textContent="";}catch(e){if(e.code==="DISCARDED"){r.discarding=true;await local("delete",r.owner+":"+r.id);if(record===r){record=null;page("home");}return;}error(new Error("Lokal gespeichert – Synchronisierung fehlgeschlagen: "+e.message));}});
 return localWrite;
}
async function refresh(){await queue;if(!user?.id)return;const owner=user.id;const localRows=(await local("getAll")).filter(x=>x.owner===owner);if(user?.id!==owner)return;let remote=[];try{remote=(await api("list")).reports.map(x=>({...x,owner:user.id,pending:[],dirty:false}));}catch(e){error(e);}if(user?.id!==owner)return;const m=new Map(remote.map(x=>[x.id,x]));for(const x of localRows){if((x.dirty||!m.has(x.id))&&m.get(x.id)?.status!=="sent"&&!["sending","uncertain"].includes(m.get(x.id)?.mail_state))m.set(x.id,x);}for(const r of [record,...records])if(r&&r.owner===owner&&!r.discarding&&(recognitionJobs.has(r.id)||prefillJobs.has(r.id))&&m.has(r.id))m.set(r.id,r);records=[...m.values()];$("open-count").textContent=String(records.filter(x=>x.status!=="sent").length);$("history-count").textContent=String(records.filter(x=>x.status==="sent").length);}
async function home(){page("home");await refresh().catch(error);}
let recordMode=false,mapPeriod="all",mapMode="groups";
function openRecord(r){record=r;step=r.status==="sent"||["sending","uncertain"].includes(r.mail_state)?5:r.data.step||0;if(r.status!=="sent"&&!r.data.flowVersion&&step!==0&&step!==4&&!r.data.privacyChecked)step=4;render();if(r.status!=="sent")startPrefill(r);}
function card(root,r,sent){const d=r.data,row=el("article","",root);row.className="record-card";const entry=button(row,"",()=>openRecord(r));entry.className="record-entry secondary";const id=Object.values(d.exports||{})[0]||(!sent?d.photos?.[0]:null);if(id){const thumb=el("img","",entry);const pending=r.pending?.find(x=>x.id===id);thumb.src=pending?URL.createObjectURL(pending.file):"/api/reports/"+r.id+"/"+id;if(pending)urls.push(thumb.src);thumb.alt=sent?"Anonymisiertes Foto":"Privates Entwurfsfoto";thumb.loading="lazy";thumb.className="record-thumb";}else{const placeholder=el("span","",entry);placeholder.className="record-thumb placeholder";placeholder.append(icon("images"));}
 const info=el("div","",entry);info.className="record-info";el("strong",d.address||"Neuer Vorfall",info);el("span",d.plate||"Kennzeichen offen",info);el("small",d.date?d.date.replace("T"," · "):"Zeitpunkt offen",info);entry.append(icon("next"));
 if(sent){const tag=el("small",d.mail?.mode==="test"?"Testmeldung versandt":"Versandt",row);tag.className="record-status";}else{const locked=["sending","uncertain"].includes(r.mail_state);const footer=el("div","",row);footer.className="record-footer";const progress=el("div","",footer);progress.className="record-progress";const n=Math.max(0,FLOW.indexOf(d.step||0));for(let i=0;i<5;i++){const bar=el("span","",progress);if(i<n)bar.className="done";}el("small",locked?"Versandstatus prüfen":steps[d.step||0],footer);if(!locked){const options=el("details","",footer);const summary=el("summary","",options);summary.setAttribute("aria-label","Optionen");summary.append(icon("more"));button(options,"Entwurf verwerfen",()=>discard(r)).className="secondary danger";}}}
function drawList(){const root=$("record-list");root.replaceChildren();const source=records.filter(x=>(x.status==="sent")===recordMode);const rows=filterRecords(source,recordMode?{query:$("archive-query").value,from:$("archive-from").value,to:$("archive-to").value}:{});el("p",rows.length+" von "+source.length+" "+(recordMode?"Meldungen":"Entwürfen"),root).className="muted";let month=null;for(const r of rows){if(recordMode){const key=String(r.data.date||"").slice(0,7);if(key!==month){month=key;const dt=new Date(key+"-15T12:00:00Z");el("h3",Number.isFinite(dt.getTime())?dt.toLocaleDateString("de-AT",{month:"long",year:"numeric",timeZone:"Europe/Vienna"}):"Ohne Tatdatum",root);}}card(root,r,recordMode);}if(!rows.length)el("p","Keine passenden Vorfälle.",root);}
function list(sent){recordMode=sent;page("records");$("records-title").textContent=sent?"Historie":"Offene Vorfälle";$("history-filters").hidden=!sent;drawList();}
function overview(){page("overview-map");const controls=$("map-controls"),root=$("overview-content");controls.replaceChildren();root.replaceChildren();const periods=el("div","",controls);periods.className="filter-presets";for(const [v,label] of [["30","30 Tage"],["90","90 Tage"],["all","Alle"]]){const b=button(periods,label,()=>{mapPeriod=v;overview();});b.className=mapPeriod===v?"":"secondary";}const modes=el("div","",controls);modes.className="filter-presets";for(const [v,label] of [["groups","Häufungen"],["single","Einzelvorfälle"]]){const b=button(modes,label,()=>{mapMode=v;overview();});b.className=mapMode===v?"":"secondary";}
 const from=mapPeriod==="all"?"":new Date(Date.now()-(Number(mapPeriod)-1)*86400000).toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});const rows=filterRecords(records,{from});const groups=groupSites(rows);const mapped=groups.reduce((n,g)=>n+g.rows.length,0);el("p",mapped+" Vorfälle mit Position · "+(rows.length-mapped)+" ohne Position",root).className="muted";const wrap=el("div","",root);wrap.className="incident-map overview-map";const selected=el("div","",root);function select(g){selected.replaceChildren();el("h3",g.address,selected);for(const r of g.rows)card(selected,r,r.status==="sent");}
 const L=globalThis.L;if(L){const m=activeMap=L.map(wrap,{scrollWheelZoom:false}).setView([48.2082,16.3738],13);L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(m);const points=[];for(const g of groups){const entries=mapMode==="groups"?[g]:g.rows.map(r=>({address:r.data.address||g.address,lat:r.data.lat,lon:r.data.lon,rows:[r]}));for(const e of entries){points.push([e.lat,e.lon]);const size=mapMode==="groups"?Math.min(28,9+Math.sqrt(e.rows.length)*5):7;const marker=L.circleMarker([e.lat,e.lon],{radius:size,color:"#202124",weight:2,fillColor:"#FACC15",fillOpacity:.9}).addTo(m);if(mapMode==="groups")marker.bindTooltip(String(e.rows.length),{permanent:true,direction:"center",className:"cluster-count"});marker.on("click",()=>select(e));}}if(points.length)m.fitBounds(points,{padding:[25,25],maxZoom:16});requestAnimationFrame(()=>m.invalidateSize());}else el("p","Karte derzeit nicht verfügbar.",root);
 el("h3","Häufigste Problemstellen",root);for(const g of groups){const b=button(root,g.address+" · "+g.rows.length,()=>{select(g);selected.scrollIntoView({block:"nearest"});activeMap?.setView([g.lat,g.lon],17);});b.className="secondary site-row";}if(!groups.length)el("p","Noch keine Vorfälle mit Kartenposition.",root);}
async function addPhotos(files){for(const file of files){if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>15000000)throw Error("Bitte JPEG, PNG oder WebP bis 15 MB auswählen.");const meta=await readPhotoMetadata(file);if(!record.data.photos.length){record.data.date=meta.date||"";record.data.dateSource=meta.date?"EXIF":"unbekannt";}if(!Number.isFinite(record.data.lat)&&Number.isFinite(meta.lat)&&Number.isFinite(meta.lon)){record.data.lat=meta.lat;record.data.lon=meta.lon;record.data.locationSource="EXIF";}const id=crypto.randomUUID();record.pending.push({id,file});record.data.photos.push(id);record.data.privacyChecked=false;record.data.exports={};}await save();}
async function capture(files){if(!files.length)return;if(!user?.id)throw Error("Anmeldung noch nicht bereit. Bitte erneut anmelden.");record={id:crypto.randomUUID(),owner:user.id,revision:0,status:"draft",pending:[],data:{flowVersion:2,obstruction:"radweg",photos:[],step:0,date:"",address:"",plate:"",description:""}};step=0;const r=record;await addPhotos(files);startPrefill(r);render();}
function photoURL(id){const p=record.pending.find(x=>x.id===id);if(!p)return "/api/reports/"+record.id+"/"+id;const url=URL.createObjectURL(p.file);urls.push(url);return url;}
function photos(parent){for(const id of record.data.photos){const img=el("img","",parent);img.className="photo-preview";img.src=photoURL(id);img.alt="Foto";}}
function render(){page("wizard");$("step-title").textContent=steps[step];const root=$("step-body");root.replaceChildren();$("send-action")?.remove();const crumbs=$("breadcrumbs");crumbs.replaceChildren();for(const [i,[key,label]] of navigation.entries()){const completed=FLOW.indexOf(key)<FLOW.indexOf(step),canJump=completed&&record.status!=="sent"&&!record.sending&&!["sending","uncertain"].includes(record.mail_state);const n=canJump?button(crumbs,label,async()=>{step=key;await save();render();}):el("span",label,crumbs);n.className=key===step?"current":FLOW.indexOf(key)<FLOW.indexOf(step)?"complete":"";if(key===step)n.setAttribute("aria-current","step");} $("back").hidden=step===0||record.status==="sent"||["sending","uncertain"].includes(record.mail_state);$("back").disabled=record.sending||$("back").hidden;$("next").disabled=step===4&&!record.data.privacyChecked;$("next").hidden=step===0||step===5;$("next").textContent=step===4?"Foto übernehmen":"Weiter";
if(step===0){photos(root);const address=el("p",record.data.address||"",root);address.dataset.field="address";if(record.data.date)el("p",record.data.date.replace("T"," · "),root);if(!record.data.address)el("small","Ort wird im nächsten Schritt ergänzt.",root);const i=el("input","",root);i.type="file";i.accept="image/*";i.multiple=true;i.hidden=true;i.onchange=run(async()=>{await addPhotos([...i.files]);startPrefill(record);render();});button(root,"Weiteres Foto",()=>i.click()).className="secondary";button(root,"Jetzt melden",async()=>{step=4;await save();render();});button(root,"Für später",home).className="secondary";button(root,"Verwerfen",()=>discard(record)).className="secondary danger";}
if(step===1){const time=field(root,"Zeitpunkt (Wien)","date","datetime-local"),weekday=el("small",weekdayVienna(time.value),root);time.addEventListener("input",()=>weekday.textContent=weekdayVienna(time.value));const addressInput=field(root,"Ort","address");if(record.data.dateSource==="EXIF")el("small","Aufnahmezeit aus EXIF – bitte bestätigen.",root);button(root,"Aktuelle Uhrzeit übernehmen",async()=>{record.data.date=viennaTime();record.data.dateSource="manuell";await save();render();}).className="text-action";map(root,addressInput);}
if(step===2){for(const id of Object.values(record.data.exports||{})){const img=el("img","",root);img.className="photo-preview vehicle-photo";img.src=photoURL(id);img.alt="Bearbeitetes Foto";img.onclick=()=>{img.classList.toggle("expanded");};}field(root,"Kennzeichen","plate");field(root,"Automarke","make");field(root,"Modell (optional)","model");field(root,"Farbe (optional)","color");const status=el("small","",root);status.id="recognition-status";status.setAttribute("role","status");const retryAI=button(root,"↻ Fahrzeug erneut erkennen",()=>recognize(record,true));retryAI.className="text-action";renderRecognition(record);}
if(step===3){const r=record,d=r.data;d.incidentOptions??=[];d.incidentExtra??=d.description||"";d.surfaces??=selectedSurfaces(d);if(Array.isArray(d.observations)&&d.observations.length){const legacy=observationDescription(d);if(legacy&&!d.incidentExtra.includes(legacy))d.incidentExtra=[d.incidentExtra,legacy].filter(Boolean).join(" ");delete d.observations;d.description=incidentDescription(d.incidentOptions,d.incidentExtra);save(r).catch(error);}
 const update=()=>{d.description=incidentDescription(d.incidentOptions,d.incidentExtra);save(r).catch(error);};
 function choices(title,items,key){el("h3",title,root);for(const [value,label] of items){const l=el("label","",root);l.className="incident-option";const c=el("input","",l);c.type="checkbox";c.checked=d[key].includes(value);l.append(document.createTextNode(label));c.onchange=()=>{d[key]=d[key].filter(x=>x!==value);if(c.checked)d[key].push(value);update();};}}
 choices("Welche Verkehrsfläche war betroffen?",Object.entries(cycleSurfaces),"surfaces");
 choices("Wie wurdest du beeinträchtigt?",incidentOptions.map((x,i)=>[i,x]),"incidentOptions");
 const l=el("label","Ergänzende Beschreibung (optional)",root),t=el("textarea","",l);t.value=d.incidentExtra;t.rows=4;t.placeholder="Besondere Umstände, Gefährdungen oder weitere betroffene Radfahrer …";t.oninput=()=>{d.incidentExtra=t.value;update();};}
if(step===4){const r=record,target=el("div","",root),ids=r.data.photos;let selected=0,previewSequence=0;
 const pick=()=>{const token=++previewSequence,id=ids[selected];target.replaceChildren();const canvas=el("canvas","",target);canvas.className="review-preview";canvas.setAttribute("aria-label","Bearbeitetes Foto");const image=new Image();image.onload=()=>{if(token!==previewSequence||record!==r||!canvas.isConnected)return;paintPhoto(canvas,image,r.data.masks?.[id]||[],normalizedRect(r.data.crops?.[id])||FULL);};image.onerror=()=>{if(canvas.isConnected)error(Error("Foto konnte nicht geladen werden."));};image.src=photoURL(id);
 button(target,"✎ Foto bearbeiten",()=>{const dialog=el("dialog","",document.body);dialog.className="photo-dialog";const head=el("div","",dialog);head.className="editor-head";el("strong","Foto "+(selected+1)+" / "+ids.length,head);const reset=button(head,"↺",()=>controller.reset());reset.className="editor-reset";reset.setAttribute("aria-label","Zoom zurücksetzen");reset.title="Gesamtes Bild anzeigen";const body=el("div","",dialog);body.className="editor-content";const controller=editor(body,id);const footer=el("div","",dialog);footer.className="editor-footer";const finish=button(footer,"Fertig",async()=>{if(finish.disabled)return;finish.disabled=true;try{if(await controller.finish())dialog.close();}finally{finish.disabled=false;}});finish.className="editor-finish";dialog.addEventListener("cancel",e=>{e.preventDefault();finish.click();});dialog.onclose=()=>{if(history.state?.overlay==="editor"){history.replaceState({radweg:true,owner:user?.id,route},"");}dialog.remove();document.body.classList.remove("editing-photo");pick();};document.body.classList.add("editing-photo");dialog.showModal();history.pushState({radweg:true,owner:user?.id,route,overlay:"editor"},"");}).className="secondary";
 };
 if(ids.length>1){const bar=el("div","",root);bar.className="step-actions";for(const [i,id] of ids.entries())button(bar,"Foto "+(i+1),()=>{selected=i;pick();}).className="secondary";}
 pick();const l=el("label","",root),c=el("input","",l);l.className="privacy-check";c.type="checkbox";c.checked=!!r.data.privacyChecked;c.dataset.privacyCheck="1";l.append(" Personen und fremde Kennzeichen geprüft");c.onchange=()=>{r.data.privacyChecked=c.checked;$("next").disabled=!c.checked;save(r).catch(error);};}

if(step===5){const r=record,locked=r.status==="sent"||["sending","uncertain"].includes(r.mail_state);const delivery=el("p","Versandmodus wird geprüft …",root);delivery.className="test-label";el("p","Absender: "+user.name+" – Radweg frei!",root);el("small","Antwortadresse: "+(r.data.mail?.replyTo||user.email),root);
 try{if(locked){const m=r.data.mail||finalMail(r.data,user.name);el("pre",m.subject+"\n\n"+m.body,root);}else{const auto=draftMail(r.data,user.name),m=r.data.mailDraft||auto;const sl=el("label","Betreff",root),subject=el("input","",sl);subject.value=m.subject;subject.maxLength=120;const tl=el("label","Nachricht",root),body=el("textarea","",tl);body.value=m.body;body.rows=18;body.maxLength=20000;body.className="mail-body";if(r.data.mailDraft&&r.data.mailDraftSource!==JSON.stringify(auto))el("small","Vorfallsdaten wurden möglicherweise geändert. Eigenen Mailtext bitte prüfen oder neu erstellen.",root);const edit=()=>{r.data.mailDraftSource=JSON.stringify(auto);r.data.mailDraft={subject:subject.value,body:body.value};save(r).catch(error);};subject.oninput=edit;body.oninput=edit;button(root,"Text neu erstellen",async()=>{if(r.data.mailDraft&&!confirm("Eigene Textänderungen durch aktuellen Vorschlag ersetzen?"))return;delete r.data.mailDraft;delete r.data.mailDraftSource;await save(r);render();}).className="secondary";}}
 catch(e){el("p",e.message,root);}
 for(const id of Object.values(r.data.exports||{})){const img=el("img","",root);img.className="photo-preview";img.alt="Anonymisiertes Versandbild";img.src=photoURL(id);}
 if(r.status==="sent"){delivery.textContent=(r.data.mail?.mode==="test"?"TEST · ":"")+"Empfänger: "+(r.data.mail?.to||"p@stein.fun")+(r.data.mail?.cc?" · CC: "+r.data.mail.cc:"");el("p","Meldung vom Mailserver angenommen.",root);}else if(locked)el("p","Versandstatus unklar oder in Bearbeitung. Nicht erneut senden.",root);else if(user.role==="admin"){let modeInfo=null,safety=null,skipWarning=null;const send=button($("wizard-actions"),"Versandmodus wird geprüft …",async()=>{if(r.sending||!modeInfo||!modeInfo.canSend||modeInfo.mode==="production"&&modeInfo.warning&&!safety?.checked)return;finalMail(r.data,user.name);r.sending=true;send.disabled=true;$("back").disabled=true;root.querySelectorAll("input,textarea,button").forEach(x=>x.disabled=true);try{await queue;if(r.dirty||r.pending.length||r.inflight)throw Error("Bitte zuerst vollständig synchronisieren.");const result=await api(r.id+"/send",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:true,revision:r.revision,mode:modeInfo.mode,safetyConfirmed:!!safety?.checked,dismissWarning:!!skipWarning?.checked})});r.status=result.status;r.data=result.data||r.data;r.revision=result.revision||r.revision;r.dirty=false;r.sending=false;await persist(r);if(record===r){await home();status(modeInfo.mode==="production"?"Meldung an MA67 versandt.":"Testmeldung versandt.","success");}}catch(e){r.sending=false;await refresh().catch(()=>{});const remote=records.find(x=>x.id===r.id);if(record===r){record=remote||r;render();}throw e;}finally{r.sending=false;}});send.id="send-action";send.disabled=true;api("mail-mode").then(info=>{if(record!==r||!delivery.isConnected||!send.isConnected)return;modeInfo=info;delivery.textContent=(info.mode==="test"?"TEST · ":"")+"Empfänger: "+info.to+(info.cc?" · CC: "+info.cc:"");send.textContent=info.mode==="disabled"?"Versand gesperrt":info.mode==="production"?"An MA67 senden":"Testmeldung senden";if(info.mode==="disabled")delivery.textContent="Versand ist zentral gesperrt.";if(info.mode==="production"&&info.warning){const l=el("label","",root);l.className="privacy-check notice";safety=el("input","",l);safety.type="checkbox";l.append(" Ich habe Ort, Zeitpunkt, Kennzeichen, Text und anonymisierte Fotos geprüft. Mir ist bewusst, dass diese Meldung tatsächlich an die MA67 gesendet wird.");safety.onchange=()=>{send.disabled=!safety.checked||!info.canSend;};const opt=el("label","",root);opt.className="incident-option";skipWarning=el("input","",opt);skipWarning.type="checkbox";opt.append(" Diesen Hinweis nicht mehr anzeigen");}send.disabled=!info.canSend||!!safety;}).catch(e=>{if(delivery.isConnected)delivery.textContent="Versandmodus nicht verfügbar. Versand gesperrt.";error(e);});}else delivery.textContent="Versand derzeit nur für Administratoren verfügbar.";
 }}

async function shared(){const id=new URLSearchParams(location.search).get("shared");if(!id)return;const db=await dbOpen("radweg-share","inbox");try{const files=await new Promise((ok,no)=>{const r=db.transaction("inbox").objectStore("inbox").get(id);r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error);});if(files?.length){await capture(files);await new Promise((ok,no)=>{const t=db.transaction("inbox","readwrite");t.objectStore("inbox").delete(id);t.oncomplete=ok;t.onerror=()=>no(t.error);});}history.replaceState(null,"",location.pathname);}finally{db.close();}}
session.subscribe(async account=>{const previous=user?.id;user=account;if(user&&previous!==user.id){historyReady=true;routeState({page:"home"},true);}if(!user){historyReady=false;closeMenu();}$("home-button").disabled=!user;$("menu-button").hidden=!user;if(!user)$("breadcrumbs").hidden=true;if(!user){record=null;records=[];for(const url of urls)URL.revokeObjectURL(url);urls=[];$("step-body").replaceChildren();$("record-list").replaceChildren();return;}$("admin-button").hidden=user.role!=="admin";$("profile").textContent=user.name+" · "+user.email;try{await home();await shared();if(navigator.onLine)retry().catch(error);}catch(e){error(e);}});
$("camera-button").onclick=()=>{if(user?.id)$("camera-input").click();};$("gallery-button").onclick=()=>{if(user?.id)$("gallery-input").click();};for(const id of ["camera-input","gallery-input"])$(id).onchange=run(async()=>{await capture([...$(id).files]);$(id).value="";});
$("home-button").onclick=run(home);$("menu-button").onclick=()=>{if(menuOpen){menuToggle(false,false);if(history.state?.overlay==="menu")history.back();}else menuToggle(true);};$("app-settings-button").onclick=()=>{page("app-settings");let toggle=$("ai-toggle");if(!toggle){const l=el("label","",$("app-settings"));toggle=el("input","",l);toggle.id="ai-toggle";toggle.type="checkbox";l.append(" Automatische Fahrzeugerkennung (Cloudflare Workers AI)");toggle.onchange=()=>{if(toggle.checked&&!confirm("Verkleinerte Fotos ohne EXIF-Daten werden zur Erkennung an Cloudflare Workers AI übermittelt. Aktivieren?")){toggle.checked=false;return;}localStorage.setItem("radweg-ai-"+user.id,toggle.checked?"yes":"no");};}toggle.checked=localStorage.getItem("radweg-ai-"+user.id)==="yes";if(user.role==="admin"&&!$("ai-activate")){const link=el("a","Meta-Lizenz und Nutzungsbedingungen",$("app-settings"));link.href="https://developers.cloudflare.com/workers-ai/models/llama-3.2-11b-vision-instruct/";link.target="_blank";link.rel="noopener noreferrer";const b=button($("app-settings"),"KI-Modell freigeben",async()=>{if(!confirm("Ich habe die Meta-Lizenz und Acceptable Use Policy gelesen und akzeptiere diese für dieses Cloudflare-Konto."))return;await api("ai-activate",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({accept:true})});alert("KI-Modellfreigabe angefragt und erfolgreich beantwortet.");});b.id="ai-activate";button($("app-settings"),"SMTP-Test an p@stein.fun",async()=>{if(!confirm("Synthetische Testmail an p@stein.fun senden?"))return;await api("mail-test",{method:"POST"});alert("Testmail vom SMTP-Server angenommen.");}).className="secondary";}if(user.role==="admin")loadDeliverySettings().catch(error);else $("delivery-settings")?.remove();};$("user-settings-button").onclick=()=>page("user-settings");$("admin-button").onclick=()=>{if(user?.role==="admin")page("admin-page");};$("open-button").onclick=run(async()=>{await refresh();list(false);});$("history-button").onclick=run(async()=>{await refresh();list(true);});$("back").onclick=run(async()=>{if(record.status==="sent"||record.sending||["sending","uncertain"].includes(record.mail_state))return;if(step>0)step=adjacentStep(step,-1);await save();render();});$("next").onclick=run(async()=>{const next=$("next");if(next.disabled)return;next.disabled=true;try{if(step===1&&(!record.data.date||!record.data.address.trim()))throw Error("Zeitpunkt und Adresse bitte bestätigen.");if(step===1&&(record.data.addressPending||outsideViennaBounds(record.data.lat,record.data.lon)||record.data.locationEligibility==="outside"))throw Error("Ort für eine MA67-Meldung bitte innerhalb Wiens bestätigen.");if(step===2&&!record.data.plate.trim())throw Error("Kennzeichen eingeben.");if(step===2)record.data.vehicleConfirmed=true;if(step===3&&!selectedSurfaces(record.data).length&&!record.data.description.trim())throw Error("Behinderungsart auswählen und gegebenenfalls Hergang beschreiben.");if(step===4){if(!record.data.privacyChecked)throw Error("Bitte Fotos auf Datenschutz prüfen.");await buildExports(record);await save();}if(step<5)step=adjacentStep(step,1);await save();render();}finally{next.disabled=step===4&&!record?.data.privacyChecked;}});
window.addEventListener("online",()=>{if(user){if(record)startPrefill(record);retry().catch(error);}});async function retry(){await queue;for(const r of (await local("getAll")).filter(x=>x.owner===user.id&&x.dirty)){if(record?.id===r.id)await sync(record);else await sync(r);}await refresh();}if("serviceWorker"in navigator)navigator.serviceWorker.register("/sw.js").catch(error);
function map(root,addressInput){
 const d=record.data,ownerRecord=record,hasPosition=Number.isFinite(d.lat)&&Number.isFinite(d.lon)&&Math.abs(d.lat)<=85&&Math.abs(d.lon)<=180;
 const hint=el("small",hasPosition?"Ort auf der Karte prüfen. Marker verschieben oder Karte antippen.":"Keine GPS-Daten vorhanden. Bitte Ort auf der Karte markieren.",root);
 const wrap=el("div","",root);wrap.className="incident-map";wrap.setAttribute("aria-label","Interaktive Ortkarte");
 const feedback=el("p","",root);feedback.setAttribute("role","status");feedback.className="map-feedback";
 const L=globalThis.L;
 if(!L){feedback.textContent="Karte konnte nicht geladen werden. Adresse bitte manuell eingeben.";return;}
 const m=activeMap=L.map(wrap,{zoomControl:true,attributionControl:true,scrollWheelZoom:false}).setView(hasPosition?[d.lat,d.lon]:[48.2082,16.3738],hasPosition?18:13);
 const tiles=L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>-Mitwirkende',referrerPolicy:"strict-origin-when-cross-origin"}).addTo(m);
 tiles.on("tileerror",()=>{feedback.textContent="Kartendaten derzeit nicht erreichbar. Adresse kann manuell eingegeben werden.";});
 tiles.on("load",()=>{if(feedback.textContent.startsWith("Kartendaten"))feedback.textContent="";});
 const icon=L.divIcon({className:"incident-pin",html:'<span></span>',iconSize:[32,40],iconAnchor:[16,38]});let marker=null;
 let reverseSequence=0;
 function place(latlng,changed=true){if(record!==ownerRecord||activeMap!==m)return;if(!marker){marker=L.marker(latlng,{draggable:true,icon,title:"Ort verschieben"}).addTo(m);marker.on("dragend",()=>place(marker.getLatLng()));}else marker.setLatLng(latlng);if(changed){clearSuggestions();d.lat=latlng.lat;d.lon=latlng.lng;d.locationConfirmed=true;d.locationSource="manuell";d.address="";addressInput.value="";d.manualFields??={};delete d.manualFields.address;d.addressNeedsReview=true;d.locationEligibility=outsideViennaBounds(d.lat,d.lon)?"outside":"unknown";lookupPosition();}}
 async function lookupPosition(){const lat=d.lat,lon=d.lon,ticket=++reverseSequence;const valid=()=>record===ownerRecord&&activeMap===m&&ticket===reverseSequence&&d.lat===lat&&d.lon===lon;
 if(outsideViennaBounds(lat,lon)){d.locationEligibility="outside";d.addressPending=false;feedback.textContent="Ort außerhalb Wiens – keine MA67-Meldung möglich. Koordinaten bleiben erhalten.";await save(ownerRecord);return;}
 d.addressPending=true;feedback.textContent="Adresse wird ermittelt …";await save(ownerRecord);
 try{const result=await api("geocode?lat="+lat+"&lon="+lon);if(!valid())return;d.locationEligibility="vienna";if(!d.manualFields?.address){d.address=result.address;d.addressSource="Kartenposition";addressInput.value=result.address;d.addressNeedsReview=false;}feedback.textContent="Adresse automatisch ermittelt. Bitte prüfen.";}
 catch(e){if(!valid())return;d.locationEligibility="unknown";feedback.textContent="Keine Wiener Adresse bestätigt. Adresse manuell eingeben und Ort prüfen.";}
 finally{if(valid()){d.addressPending=false;await save(ownerRecord);}}
 }
 if(hasPosition)place(L.latLng(d.lat,d.lon),false);
 m.on("click",e=>place(e.latlng));
 requestAnimationFrame(()=>{if(activeMap===m)m.invalidateSize();});
 const locate=button(root,"◎",async()=>{if(!navigator.geolocation)throw Error("Standortbestimmung nicht verfügbar.");feedback.textContent="Standort wird ermittelt …";try{const p=await new Promise((ok,no)=>navigator.geolocation.getCurrentPosition(ok,no,{enableHighAccuracy:true,timeout:12000,maximumAge:0}));if(record!==ownerRecord||activeMap!==m)return;const ll=L.latLng(p.coords.latitude,p.coords.longitude);m.setView(ll,18);place(ll);}catch{if(activeMap===m)feedback.textContent="Standort nicht verfügbar. Ort auf der Karte wählen.";}});locate.className="secondary map-locate";locate.title="Aktuellen Standort verwenden";locate.setAttribute("aria-label",locate.title);
 const matches=el("div","",root);matches.className="address-matches";addressInput.parentElement.after(matches);
 let suggestTimer,sequence=0,controller=null;
 const clearSuggestions=()=>{clearTimeout(suggestTimer);controller?.abort();sequence++;matches.replaceChildren();};
 async function chooseAddress(candidate){if(record!==ownerRecord||activeMap!==m)return;clearSuggestions();if(candidate.kind==="street"){addressInput.value=candidate.address+" ";d.address=addressInput.value;d.manualFields??={};d.manualFields.address=true;d.addressNeedsReview=true;await save();addressInput.focus();return;}const ll=L.latLng(candidate.lat,candidate.lon);m.setView(ll,18);reverseSequence++;place(ll,false);d.lat=ll.lat;d.lon=ll.lng;d.locationSource="Adresssuche";d.locationConfirmed=true;d.locationEligibility="vienna";d.addressPending=false;d.address=candidate.address;d.addressSource="Adresssuche";d.addressNeedsReview=false;addressInput.value=candidate.address;await save();feedback.textContent="Adresse und Kartenposition übernommen. Bitte prüfen.";}
 addressInput.autocomplete="off";
 addressInput.addEventListener("input",()=>{clearSuggestions();const query=addressInput.value.trim();if(query.length<3)return;const ticket=sequence;suggestTimer=setTimeout(async()=>{controller=new AbortController();try{const result=await api("address-suggest?q="+encodeURIComponent(query),{signal:controller.signal});if(ticket!==sequence||record!==ownerRecord||activeMap!==m||addressInput.value.trim()!==query)return;for(const candidate of result.matches||[])button(matches,candidate.address,()=>chooseAddress(candidate)).className="secondary";}catch(e){if(e.name!=="AbortError"&&ticket===sequence&&activeMap===m)feedback.textContent="Adressvorschläge derzeit nicht verfügbar."; }},350);});
 addressInput.addEventListener("keydown",e=>{if(e.key==="Escape")clearSuggestions();});
 if(hasPosition&&(d.addressPending||!d.address&&!d.manualFields?.address))lookupPosition().catch(error);else if(outsideViennaBounds(d.lat,d.lon))feedback.textContent="Ort außerhalb Wiens – keine MA67-Meldung möglich.";
 el("small","Adressabfrage: Stadt Wien – data.wien.gv.at.",root);
}
function editor(root,id){
 const r=record,d=r.data,item=el("div","",root);item.className="photo-editor";
 const viewport=el("div","",item);viewport.className="photo-editor-viewport zoom-crop-viewport";
 const canvas=el("canvas","",viewport);canvas.setAttribute("aria-label","Foto bearbeiten – sichtbarer Ausschnitt wird übernommen");
 let base=null,mode="hand",drag=null,temporary=null,frame=0,gesture=null,changed=false;
 const pointers=new Map();
 let masks=structuredClone(d.masks?.[id]||[]),crop=normalizedRect(d.crops?.[id])||{...FULL},history=structuredClone(d.photoUndo?.[id]||[]);
 const im=new Image(),row=el("div","",item);row.className="photo-editor-tools";
 const controls=[];
 for(const [key,label] of [["pixel","▦ Verpixeln"],["cover","■ Abdecken"]]){
  const b=button(row,label,()=>{if(pointers.size||drag||gesture)return;mode=toggleMaskTool(mode,key);drag=null;temporary=null;controls.forEach(([k,x])=>x.setAttribute("aria-pressed",String(k===mode)));draw();});b.className="secondary";controls.push([key,b]);
 }
 for(const [,b] of controls)b.setAttribute("aria-pressed","false");
 const undo=button(row,"↶ Rückgängig",()=>{const previous=history.pop();if(!previous)return;masks=previous.masks;crop=previous.crop;commit();});undo.className="secondary";undo.disabled=!history.length;
 const zoomLabel=el("label","Zoom",item),slider=el("input","",zoomLabel);zoomLabel.className="editor-zoom";slider.type="range";slider.min="1";slider.max="4";slider.step=".05";
 const hint=el("small","Der sichtbare Bildausschnitt wird mit Fertig übernommen.",item);
 function remember(){history.push({masks:structuredClone(masks),crop:{...crop}});if(history.length>30)history.shift();}
 function draw(){if(!base)return;const all=temporary?[...masks,temporary]:masks;paintPhoto(canvas,base,all,crop);slider.value=String(1/Math.max(crop.w,crop.h));hint.textContent=mode==="hand"?"Mit einem Finger verschieben, mit zwei Fingern zoomen. Der sichtbare Ausschnitt wird übernommen.":mode==="pixel"?"Bereich aufziehen. Erneut auf Verpixeln tippen, um das Werkzeug auszuschalten. Für sichere Anonymisierung besser abdecken.":"Bereich aufziehen, um ihn abzudecken. Erneut auf Abdecken tippen, um das Werkzeug auszuschalten.";}
 function redraw(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;draw();});}
 function commit(){changed=true;undo.disabled=!history.length;draw();}
 function relative(e){const bounds=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(1,(e.clientX-bounds.left)/bounds.width)),y:Math.max(0,Math.min(1,(e.clientY-bounds.top)/bounds.height))};}
 function pt(e){return pointInCrop(relative(e),crop);}
 function same(a,b){return ["x","y","w","h"].every(k=>Math.abs(a[k]-b[k])<1e-8);}
 function finishGesture(before){if(!same(before,crop)){history.push({masks:structuredClone(masks),crop:{...before}});if(history.length>30)history.shift();commit();}}
 function update(e){if(!drag||drag.pointer!==e.pointerId||mode==="hand")return;temporary={...rectangle(drag.start,pt(e)),mode};redraw();}
 function pair(){const [p,q]=pointers.values();return {distance:Math.max(1,Math.hypot(p.x-q.x,p.y-q.y)),clientX:(p.x+q.x)/2,clientY:(p.y+q.y)/2};}
 canvas.onpointerdown=e=>{if(!base||record!==r||step!==4)return;e.preventDefault();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});canvas.setPointerCapture(e.pointerId);
 if(pointers.size===2){if(drag&&mode==="hand")finishGesture(drag.crop);drag=null;temporary=null;const p=pair();gesture={distance:p.distance,focus:relative(p),crop:{...crop}};draw();return;}
 if(gesture||drag)return;drag={pointer:e.pointerId,start:pt(e),clientX:e.clientX,clientY:e.clientY,crop:{...crop}};};
 canvas.onpointermove=e=>{if(!pointers.has(e.pointerId))return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});if(gesture&&pointers.size>=2){const p=pair();crop=zoomCrop(gesture.crop,p.distance/gesture.distance,gesture.focus,relative(p));redraw();return;}
 if(gesture||!drag||drag.pointer!==e.pointerId)return;if(mode==="hand"){const b=canvas.getBoundingClientRect();crop=panCrop(drag.crop,(e.clientX-drag.clientX)/b.width,(e.clientY-drag.clientY)/b.height);redraw();return;}update(e);};
 canvas.onpointerup=e=>{pointers.delete(e.pointerId);if(gesture){if(!pointers.size){finishGesture(gesture.crop);gesture=null;draw();}return;}if(!drag||drag.pointer!==e.pointerId)return;
 if(mode==="hand"){finishGesture(drag.crop);drag=null;return;}update(e);const q=temporary;drag=null;temporary=null;if(!q||q.w<.002||q.h<.002){draw();return;}remember();masks.push(q);commit();};
 function cancel(e){pointers.delete(e.pointerId);if(gesture&&!pointers.size){crop=gesture.crop;gesture=null;}if(drag?.pointer===e.pointerId){if(mode==="hand")crop=drag.crop;drag=null;temporary=null;}draw();}
 canvas.onpointercancel=cancel;canvas.onlostpointercapture=e=>{if(pointers.has(e.pointerId))cancel(e);};
 let sliderStart=null;
 slider.oninput=()=>{if(!base)return;sliderStart??={...crop};crop=zoomCrop(sliderStart,Number(slider.value)*Math.max(sliderStart.w,sliderStart.h));redraw();};
 slider.onchange=()=>{if(sliderStart){finishGesture(sliderStart);sliderStart=null;}};
 im.onload=()=>{if(record!==r||step!==4)return;base=im;draw();};im.onerror=()=>{hint.textContent="Foto konnte nicht geladen werden.";};im.src=photoURL(id);
 return {reset(){if(!base||same(crop,FULL))return;remember();crop={...FULL};commit();},async finish(){
 if(!base){error(Error("Foto noch nicht verfügbar."));return false;}
 if(gesture||drag){error(Error("Bitte Bildgeste zuerst abschließen."));return false;}
 if(sliderStart){finishGesture(sliderStart);sliderStart=null;}
 if(!changed)return true;
 d.masks??={};d.crops??={};d.photoUndo??={};d.masks[id]=structuredClone(masks);d.crops[id]={...crop};d.photoUndo[id]=structuredClone(history);d.privacyChecked=false;d.exports={};
 const checkbox=$("step-body").querySelector("input[data-privacy-check]");if(checkbox)checkbox.checked=false;$("next").disabled=true;
 await save(r);return true;
 }};
}
async function buildExports(r){
 const outputs={},pending=[];
 for(const id of r.data.photos){
  const source=r.pending.find(p=>p.id===id)?.file||await (async()=>{const response=await fetch("/api/reports/"+r.id+"/"+id,{headers:{"X-Radweg-Owner":r.owner}});if(!response.ok)throw Error("Originalfoto nicht verfügbar.");return response.blob();})();
  const bitmap=await createImageBitmap(source);
  try{
   const canvas=document.createElement("canvas");paintPhoto(canvas,bitmap,r.data.masks?.[id]||[],normalizedRect(r.data.crops?.[id])||FULL);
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

let installEvent=null;
window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installEvent=e;$("install-button").hidden=false;});
$("install-button").onclick=run(async()=>{if(!installEvent)return;await installEvent.prompt();await installEvent.userChoice;installEvent=null;$("install-button").hidden=true;});
window.addEventListener("appinstalled",()=>{$("install-button").hidden=true;installEvent=null;});

$("app-version").textContent="Radweg frei! · "+VERSION;
for(const [id,name,label] of [["camera-button","camera","Neue Aufnahme"],["gallery-button","images","Foto auswählen"],["menu-button","menu",""],["menu-home","folder","Startseite"],["menu-open","folder","Offene Vorfälle"],["menu-history","history","Historie"],["menu-map","map","Vorfallkarte"],["app-settings-button","settings","App-Einstellungen"],["user-settings-button","user","Benutzereinstellungen"],["admin-button","users","Benutzerverwaltung"],["logout","logout","Abmelden"],["sub-back","back",""]])decorate($(id),name,label);
for(const [id,name] of [["open-button","folder"],["history-button","history"],["map-button","map"]])$(id).prepend(icon(name));
$("sub-back").onclick=goBack;$("menu-home").onclick=run(home);$("menu-open").onclick=()=>$("open-button").click();$("menu-history").onclick=()=>$("history-button").click();$("menu-map").onclick=()=>$("map-button").click();$("map-button").onclick=run(async()=>{await refresh();overview();});
document.addEventListener("click",e=>{const path=e.composedPath();if(menuOpen&&!path.includes($("menu"))&&!path.includes($("menu-button"))){menuToggle(false,false);if(history.state?.overlay==="menu")history.back();}},true);
for(const id of ["archive-query","archive-from","archive-to"])$(id).addEventListener("input",drawList);
for(const [v,label] of [["all","Alle"],["0","Heute"],["6","7 Tage"],["29","30 Tage"],["year","Dieses Jahr"]]){button($("archive-presets"),label,()=>{const today=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});$("archive-from").value=v==="all"?"":v==="year"?today.slice(0,4)+"-01-01":new Date(Date.now()-Number(v)*86400000).toLocaleDateString("sv-SE",{timeZone:"Europe/Vienna"});$("archive-to").value=v==="all"?"":today;drawList();}).className="secondary";}

$("reset-warning").onclick=run(async()=>{await api("warning-preference",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({dismissed:false})});status("Sicherheitshinweis wird wieder angezeigt.","success");});

async function loadDeliverySettings(){
 let panel=$("delivery-settings");if(!panel){panel=el("div","",$("app-settings"));panel.id="delivery-settings";panel.className="delivery-settings";}
 const owner=user?.id;panel.replaceChildren();el("h3","Meldungsversand",panel);el("p","Versandmodus wird geprüft …",panel);
 const info=await api("mail-mode");if(user?.id!==owner||user?.role!=="admin"||!panel.isConnected)return;
 panel.replaceChildren();el("h3","Meldungsversand",panel);const labels={test:"Testbetrieb · nur p@stein.fun",production:"Echtbetrieb · MA67 + CC",disabled:"Versand gesperrt"};
 el("p","Aktuell: "+labels[info.mode],panel).className="notice";
 const l=el("label","Versandmodus",panel),select=el("select","",l);
 for(const mode of ["test","production","disabled"]){const opt=el("option",labels[mode],select);opt.value=mode;opt.disabled=info.serverLocked&&mode!=="disabled";}select.value=info.mode;
 if(info.serverLocked)el("small","Versand durch Serverkonfiguration gesperrt.",panel);
 const apply=button(panel,"Versandmodus übernehmen",async()=>{const mode=select.value;if(mode===info.mode)return;if(!confirm(mode==="production"?"Echtbetrieb freischalten? Künftige ausdrücklich versandte Meldungen gehen an die MA67, mit Kopie an den Benutzer.":mode==="disabled"?"Meldungsversand für alle Benutzer sperren? Bereits begonnene SMTP-Transaktionen können nicht zurückgerufen werden.":"Zurück in den Testbetrieb wechseln?"))return;apply.disabled=true;try{const result=await api("mail-mode",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({mode,confirm:true})});status("Versandmodus: "+labels[result.mode],"success");await loadDeliverySettings();}finally{apply.disabled=false;}});apply.disabled=true;select.onchange=()=>{apply.disabled=select.value===info.mode;};
 el("small","Die Einstellung gilt für alle Benutzer und bleibt bei Updates erhalten. Der SMTP-Funktionstest bleibt eine reine Testmail.",panel);
}
