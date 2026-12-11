export function exif(buffer){
 const v=new DataView(buffer);if(v.byteLength<4||v.getUint16(0)!==0xffd8)return {};
 try{let p=2;while(p+4<v.byteLength){if(v.getUint8(p)!==255)break;const marker=v.getUint8(p+1);if(marker===218||marker===217)break;const size=v.getUint16(p+2);if(size<2||p+2+size>v.byteLength)break;if(marker===225&&size>=14&&v.getUint32(p+4)===0x45786966&&v.getUint16(p+8)===0){const t=p+10,end=p+2+size,le=v.getUint16(t)===0x4949;const u16=x=>{if(x<t||x+2>end)throw Error();return v.getUint16(x,le);},u32=x=>{if(x<t||x+4>end)throw Error();return v.getUint32(x,le);};if(u16(t+2)!==42)return {};
 const read=(offset)=>{const a=t+offset,n=u16(a),m=new Map();if(n>512)throw Error();for(let j=0;j<n;j++){const q=a+2+j*12,tag=u16(q),type=u16(q+2),count=u32(q+4),unit=({1:1,2:1,3:2,4:4,5:8})[type];if(!unit||count>4096)continue;const len=unit*count,b=len<=4?q+8:t+u32(q+8);if(b<t||b+len>end)continue;let value;if(type===2)value=new TextDecoder().decode(new Uint8Array(buffer,b,len)).replace(/\0.*$/s,"");if(type===3)value=u16(b);if(type===4)value=u32(b);if(type===5)value=Array.from({length:count},(_,i)=>u32(b+i*8)/u32(b+i*8+4));m.set(tag,value);}return m;};
 const root=read(u32(t+4)),e=root.has(34665)?read(root.get(34665)):new Map(),g=root.has(34853)?read(root.get(34853)):new Map();const date=e.get(36867)||root.get(306),out={};if(typeof date==="string"&&/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}:\d{2}$/.test(date))out.date=date.slice(0,16).replace(/:/g,(x,i)=>i<10?"-":":").replace(" ","T");const coord=(a,r)=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite)?(a[0]+a[1]/60+a[2]/3600)*(['S','W'].includes(r)?-1:1):NaN;const lat=coord(g.get(2),g.get(1)),lon=coord(g.get(4),g.get(3));if(Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180&&['N','S'].includes(g.get(1))&&['E','W'].includes(g.get(3)))Object.assign(out,{lat,lon});return out;}p+=2+size;}}catch{}return {};
}
export function viennaTime(date=new Date()){const a=Object.fromEntries(new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Vienna",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(date).map(x=>[x.type,x.value]));return a.year+"-"+a.month+"-"+a.day+"T"+a.hour+":"+a.minute;}

export async function readPhotoMetadata(file,parser=globalThis.exifr){
 const buffer=await file.arrayBuffer(),fallback=exif(buffer);
 if(!parser)return fallback;
 try{
  const result=await parser.parse(buffer,{tiff:true,exif:true,gps:true,reviveValues:false,translateKeys:true,translateValues:false});
  const out={...fallback},raw=result?.DateTimeOriginal||result?.CreateDate;
  if(typeof raw==="string"&&/^\d{4}:\d{2}:\d{2} \d{2}:\d{2}/.test(raw))out.date=raw.slice(0,10).replaceAll(":","-")+"T"+raw.slice(11,16);
  const gps=await parser.gps(buffer).catch(()=>null);
  if(Number.isFinite(gps?.latitude)&&Number.isFinite(gps?.longitude)&&Math.abs(gps.latitude)<=90&&Math.abs(gps.longitude)<=180){out.lat=gps.latitude;out.lon=gps.longitude;}
  return out;
 }catch{return fallback;}
}
