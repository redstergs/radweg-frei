export function viennaAddress(result){
 const rows=Array.isArray(result?.features)?result.features:[];
 for(const row of rows){const p=row?.properties;if(!p)continue;const street=typeof p.Adresse==="string"?p.Adresse.trim():[p.StreetName,p.StreetNumber].filter(Boolean).join(" ");const zip=String(p.PostalCode||"");if(!street||!/^1\d{3}$/.test(zip))continue;return {address:street+", "+zip+" Wien",source:"Stadt Wien - data.wien.gv.at"};}return null;
}
export async function reverseVienna(lat,lon,fetcher=fetch){
 if(lat<48.10||lat>48.35||lon<16.15||lon>16.60)return null;
 const url=new URL("https://data.wien.gv.at/daten/OGDAddressService.svc/ReverseGeocode");
 url.searchParams.set("location",lon+","+lat);url.searchParams.set("crs","EPSG:4326");url.searchParams.set("type","A1");
 const response=await fetcher(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("Adressdienst nicht erreichbar");
 let data=await response.json();if(typeof data==="string")data=JSON.parse(data);
 return viennaAddress(data);
}

export function viennaCandidates(result){
 const out=[],seen=new Set();
 for(const feature of result?.features||[]){
  const p=feature?.properties,coords=feature?.geometry?.coordinates;
  if(feature?.geometry?.type!=="Point"||!Array.isArray(coords)||!p)continue;
  const [lon,lat]=coords;
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||lat<48.10||lat>48.35||lon<16.15||lon>16.60)continue;
  const address=viennaAddress({features:[feature]})?.address;
  if(!address||seen.has(address+"|"+lat+"|"+lon))continue;
  seen.add(address+"|"+lat+"|"+lon);out.push({address,lat,lon});
  if(out.length===8)break;
 }return out;
}
export async function searchVienna(address,fetcher=fetch){
 const url=new URL("https://data.wien.gv.at/daten/OGDAddressService.svc/GetAddressInfo");
 url.searchParams.set("Address",address.trim());url.searchParams.set("crs","EPSG:4326");
 const response=await fetcher(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("Adressdienst nicht erreichbar");
 let data=await response.json();if(typeof data==="string")data=JSON.parse(data);
 return viennaCandidates(data);
}

export function viennaSuggestions(result,query){
 const out=[],seen=new Set(),hasNumber=/\d/.test(query);
 for(const feature of Array.isArray(result?.features)?result.features:[]){
  const p=feature?.properties;if(!p)continue;
  const raw=typeof p.Adresse==="string"?p.Adresse.trim():"";
  const street=typeof p.StreetName==="string"?p.StreetName.trim():raw.replace(/\s+\d.*$/,"").trim();
  if(!street)continue;
  const full=viennaCandidates({features:[feature]})[0];
  const row=hasNumber&&full?{...full,kind:"address"}:{address:street,kind:"street"};
  if(seen.has(row.address))continue;seen.add(row.address);out.push(row);if(out.length===8)break;
 }return out;
}
export async function suggestVienna(query,fetcher=fetch){
 const url=new URL("https://data.wien.gv.at/daten/OGDAddressService.svc/GetAddressInfo");
 url.searchParams.set("Address",query.trim());url.searchParams.set("crs","EPSG:4326");
 const response=await fetcher(url,{headers:{Accept:"application/json"},signal:AbortSignal.timeout(10000)});
 if(!response.ok)throw Error("Adressdienst nicht erreichbar");
 let data=await response.json();if(typeof data==="string")data=JSON.parse(data);
 return viennaSuggestions(data,query);
}
