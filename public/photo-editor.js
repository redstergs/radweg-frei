export const FULL=Object.freeze({x:0,y:0,w:1,h:1});
export const COVER="#E5E7EB";
const clamp=n=>Math.max(0,Math.min(1,n));
export function rectangle(a,b){const x=clamp(Math.min(a.x,b.x)),y=clamp(Math.min(a.y,b.y));return {x,y,w:clamp(Math.max(a.x,b.x))-x,h:clamp(Math.max(a.y,b.y))-y};}
export function normalizedRect(r){if(!r||![r.x,r.y,r.w,r.h].every(Number.isFinite)||r.w<=0||r.h<=0)return null;const q=rectangle(r,{x:r.x+r.w,y:r.y+r.h});return q.w>0&&q.h>0?q:null;}
export function pixelRect(r,w,h){const q=normalizedRect(r);if(!q)return null;const x=Math.floor(q.x*w),y=Math.floor(q.y*h);return {x,y,w:Math.min(w,Math.ceil((q.x+q.w)*w))-x,h:Math.min(h,Math.ceil((q.y+q.h)*h))-y};}
export function moveCrop(corner,crop,p){const q=normalizedRect(crop)||FULL;const left=corner.includes("w"),top=corner.includes("n");const opposite={x:left?q.x+q.w:q.x,y:top?q.y+q.h:q.y};return rectangle(opposite,{x:left?Math.min(p.x,opposite.x-.02):Math.max(p.x,opposite.x+.02),y:top?Math.min(p.y,opposite.y-.02):Math.max(p.y,opposite.y+.02)});}
export function createCanvas(w,h){const c=document.createElement("canvas");c.width=w;c.height=h;return c;}
export function imageSize(source){const w=source.naturalWidth||source.width,h=source.naturalHeight||source.height,s=Math.min(1,1800/Math.max(w,h));return {w:Math.max(1,Math.round(w*s)),h:Math.max(1,Math.round(h*s))};}
export function paintPhoto(canvas,source,masks=[],crop=FULL,{outline=false,overlay=false}={}){
 const {w,h}=imageSize(source),full=createCanvas(w,h),ctx=full.getContext("2d");if(!ctx)throw Error("Bildbearbeitung nicht verfügbar.");
 ctx.drawImage(source,0,0,w,h);
 for(const mask of masks){const r=pixelRect(mask,w,h);if(!r||!r.w||!r.h)continue;
  if(mask.mode==="pixel"){
   // Deliberately coarse blocks, flattened into the output. Opaque cover is safer for sensitive details.
   const tiny=createCanvas(Math.max(1,Math.floor(r.w/48)),Math.max(1,Math.floor(r.h/48)));
   tiny.getContext("2d").drawImage(full,r.x,r.y,r.w,r.h,0,0,tiny.width,tiny.height);
   ctx.imageSmoothingEnabled=false;ctx.drawImage(tiny,r.x,r.y,r.w,r.h);ctx.imageSmoothingEnabled=true;
  }else{
   ctx.fillStyle=COVER;ctx.fillRect(r.x,r.y,r.w,r.h);
   ctx.save();ctx.beginPath();ctx.rect(r.x,r.y,r.w,r.h);ctx.clip();ctx.strokeStyle="#4B5563";ctx.lineWidth=2;ctx.strokeRect(r.x+1,r.y+1,Math.max(0,r.w-2),Math.max(0,r.h-2));ctx.restore();
  }
 }
 const c=pixelRect(crop,w,h)||{x:0,y:0,w,h};
 const area=overlay?{x:0,y:0,w,h}:c;
 if(canvas.width!==area.w)canvas.width=area.w;if(canvas.height!==area.h)canvas.height=area.h;
 const out=canvas.getContext("2d");out.drawImage(full,area.x,area.y,area.w,area.h,0,0,area.w,area.h);
 if(overlay&&outline){out.fillStyle="rgba(0,0,0,.55)";out.fillRect(0,0,w,c.y);out.fillRect(0,c.y+c.h,w,h-c.y-c.h);out.fillRect(0,c.y,c.x,c.h);out.fillRect(c.x+c.w,c.y,w-c.x-c.w,c.h);out.strokeStyle="#FACC15";out.lineWidth=Math.max(2,w/300);out.strokeRect(c.x,c.y,c.w,c.h);const size=Math.max(8,w/85);out.fillStyle="#FACC15";for(const x of [c.x,c.x+c.w])for(const y of [c.y,c.y+c.h])out.fillRect(Math.max(0,Math.min(w-size,x-size/2)),Math.max(0,Math.min(h-size,y-size/2)),size,size);}
 return area;
}
export function pointInCrop(p,crop){return {x:crop.x+clamp(p.x)*crop.w,y:crop.y+clamp(p.y)*crop.h};}

/** A zoomed view is a crop in original-image coordinates. Preserve the focal point while zooming. */
export function zoomCrop(crop,scale,focus={x:.5,y:.5},destination=focus){
 const q=normalizedRect(crop)||FULL;
 if(!Number.isFinite(scale)||scale<=0)return q;
 const factor=Math.max(Math.max(q.w,q.h),Math.min(Math.min(q.w,q.h)*4,scale));
 // Bound each dimension independently so an older, non-uniform crop can be zoomed out safely.
 const w=Math.min(1,q.w/factor),h=Math.min(1,q.h/factor);
 const bound=(v,size)=>Math.max(0,Math.min(1-size,v));
 return {x:bound(q.x+q.w*clamp(focus.x)-w*clamp(destination.x),w),y:bound(q.y+q.h*clamp(focus.y)-h*clamp(destination.y),h),w,h};
}
export function panCrop(crop,dx,dy){const q=normalizedRect(crop)||FULL;return {...q,x:Math.max(0,Math.min(1-q.w,q.x-dx*q.w)),y:Math.max(0,Math.min(1-q.h,q.y-dy*q.h))};}

export function toggleMaskTool(current,selected){if(!["pixel","cover"].includes(selected))return current;return current===selected?"hand":selected;}
