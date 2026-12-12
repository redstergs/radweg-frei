export function composeReport({date,address,plate,description,make,model,color}) {
  const fields=[date,address,plate,description];
  if(fields.some(v=>typeof v!=="string"||!v.trim())) throw new Error("Bitte alle Felder ausfüllen.");
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(date);
  if(!match) throw new Error("Ungültiger Zeitpunkt.");
  const [,y,m,d,h,min]=match;
  return {subject:"Meldung einer Verkehrsbehinderung",body:"Sehr geehrte Damen und Herren,\n\nich möchte Ihnen folgende Verkehrsbehinderung zur Kenntnis bringen und bitte um Prüfung des Sachverhalts.\n\nZeitpunkt: "+d+"."+m+"."+y+", "+h+":"+min+" Uhr\nOrt: "+address.trim()+"\nKennzeichen: "+plate.trim().toUpperCase()+(make?"\nAutomarke: "+make.trim():"")+(model?"\nModell: "+model.trim():"")+(color?"\nFarbe: "+color.trim():"")+"\n\nHergang:\n"+description.trim()+"\n\nMit freundlichen Grüßen"};
}
export const incidentOptions=Object.freeze(["Ich musste auf die Fahrbahn ausweichen.","Ich musste anhalten.","Ich musste absteigen.","Ich musste einen Umweg fahren."]);
export function incidentDescription(selected=[],extra=""){return [...incidentOptions.filter((_,i)=>selected.includes(i)),String(extra||"").trim()].filter(Boolean).join(" ");}
export function outsideViennaBounds(lat,lon){return Number.isFinite(lat)&&Number.isFinite(lon)&&(lat<48.10||lat>48.35||lon<16.15||lon>16.60);}

export const FLOW=[0,4,2,1,3,5];
export function adjacentStep(step,delta){return FLOW[Math.max(0,Math.min(FLOW.length-1,FLOW.indexOf(step)+delta))];}
export const obstructionTypes=Object.freeze({radweg:["Meldung einer Radwegbehinderung","Das angeführte Fahrzeug behinderte die Durchfahrt auf dem Radweg."],streifen:["Meldung einer Radfahrstreifenbehinderung","Das angeführte Fahrzeug behinderte die Durchfahrt auf dem Radfahrstreifen."],sonstiges:["Meldung einer Verkehrsbehinderung",""]});
export const cycleSurfaces=Object.freeze({radweg:"Radweg",streifen:"Radfahrstreifen",mehrzweck:"Mehrzweckstreifen",gehrad:"Geh- und Radweg",ueberfahrt:"Radfahrerüberfahrt",schutzweg:"Schutzweg",kreuzung:"Kreuzungsbereich"});
export const observations=Object.freeze(["Das Fahrzeug hielt in zweiter Spur.","Personen stiegen ein oder aus.","Es wurde eine Ladetätigkeit beobachtet."]);
export function selectedSurfaces(data){return Array.isArray(data.surfaces)?Object.keys(cycleSurfaces).filter(k=>data.surfaces.includes(k)):Object.hasOwn(cycleSurfaces,data.obstruction)?[data.obstruction]:[];}
export function surfaceDescription(data){const labels=selectedSurfaces(data).map(k=>cycleSurfaces[k]);return labels.length?"Das angeführte Fahrzeug behinderte den Radverkehr. Betroffene Verkehrsflächen: "+labels.join(", ")+".":"";}
export function observationDescription(data){return observations.filter((_,i)=>Array.isArray(data.observations)&&data.observations.includes(i)).join(" ");}
export function draftMail(data,name){
 const modern=Array.isArray(data.surfaces);const kind=modern?["Meldung einer "+(selectedSurfaces(data).length===1&&data.surfaces.includes("radweg")?"Radwegbehinderung":selectedSurfaces(data).length===1&&data.surfaces.includes("streifen")?"Radfahrstreifenbehinderung":"Behinderung des Radverkehrs"),surfaceDescription(data)]:obstructionTypes[data.obstruction]||obstructionTypes.sonstiges;
 const description=modern?[kind[1],observationDescription(data),data.description].filter(Boolean).join("\n\n"):data.description||kind[1]||"";
 const base=composeReport({...data,description});
 const body=base.body.replace("Hergang:\n","Hergang:\n"+(!modern&&kind[1]&&data.description&&data.description!==kind[1]?kind[1]+"\n\n":"")).replace("\n\nMit freundlichen Grüßen","\n\n"+(data.photos?.length===1?"Ein Foto zur Dokumentation befindet sich im Anhang.":"Fotos zur Dokumentation befinden sich im Anhang.")+"\n\nVielen Dank für die Bearbeitung meiner Meldung.\n\nMit freundlichen Grüßen");
 return {subject:(kind[0]+" – "+data.plate.trim().toUpperCase()).slice(0,120),body:body.replace("Zeitpunkt: ","Zeitpunkt: "+weekdayVienna(data.date)+", ")+"\n\n"+name+"\n\nErstellt mit Radweg frei!"};
}
export function finalMail(data,name){const auto=draftMail(data,name);if(!data.mailDraft)return auto;const {subject,body}=data.mailDraft;if(typeof subject!=="string"||!subject.trim()||subject.length>120||/[\r\n]/.test(subject)||typeof body!=="string"||!body.trim()||body.length>20000)throw Error("Bitte gültigen Betreff und Nachricht eingeben.");return {subject,body};}

export function weekdayVienna(value){const m=/^(\d{4})-(\d{2})-(\d{2})T/.exec(value||"");if(!m)return "";const d=new Date(m[1]+"-"+m[2]+"-"+m[3]+"T12:00:00Z");if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==m[1]+"-"+m[2]+"-"+m[3])return "";return new Intl.DateTimeFormat("de-AT",{weekday:"long",timeZone:"Europe/Vienna"}).format(d);}
