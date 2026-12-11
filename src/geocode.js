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
