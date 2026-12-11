export function composeReport({date,address,plate,vehicle,description,make,model,color}) {
  const fields=[date,address,plate,vehicle,description];
  if(fields.some(v=>typeof v!=="string"||!v.trim())) throw new Error("Bitte alle Felder ausfüllen.");
  const match=/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(date);
  if(!match) throw new Error("Ungültiger Tatzeitpunkt.");
  const [,y,m,d,h,min]=match;
  return {subject:"Meldung einer Verkehrsbehinderung",body:"Sehr geehrte Damen und Herren,\n\nich möchte folgende Verkehrsbehinderung melden:\n\nTatzeit: "+d+"."+m+"."+y+", "+h+":"+min+" Uhr\nTatort: "+address.trim()+"\nKennzeichen: "+plate.trim().toUpperCase()+"\nFahrzeugtyp: "+vehicle+(make?"\nAutomarke: "+make.trim():"")+(model?"\nModell: "+model.trim():"")+(color?"\nFarbe: "+color.trim():"")+"\n\nSachverhalt:\n"+description.trim()+"\n\nMit freundlichen Grüßen"};
}