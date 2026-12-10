import {composeReport} from "./core.js";
const $=id=>document.getElementById(id);
const canvas=$("canvas"),ctx=canvas.getContext("2d");let base=null,masks=[],start=null,loadId=0;
function render(){if(!base)return;ctx.drawImage(base,0,0,canvas.width,canvas.height);ctx.fillStyle="#000";for(const r of masks)ctx.fillRect(r.x,r.y,r.w,r.h);$("undo").disabled=!masks.length;}
$("photo").addEventListener("change",async()=>{const id=++loadId;const file=$("photo").files[0];base?.close();base=null;masks=[];canvas.hidden=true;$("undo").disabled=true;if(!file)return;try{const bitmap=await createImageBitmap(file);if(id!==loadId){bitmap.close();return;}base=bitmap;const scale=Math.min(1,1800/Math.max(base.width,base.height));canvas.width=Math.max(1,Math.round(base.width*scale));canvas.height=Math.max(1,Math.round(base.height*scale));canvas.hidden=false;render();}catch{alert("Bild konnte nicht geöffnet werden.");}});
function point(e){const r=canvas.getBoundingClientRect();return {x:Math.max(0,Math.min(canvas.width,(e.clientX-r.left)*canvas.width/r.width)),y:Math.max(0,Math.min(canvas.height,(e.clientY-r.top)*canvas.height/r.height))};}
canvas.addEventListener("pointerdown",e=>{if(!base||!e.isPrimary)return;start=point(e);canvas.setPointerCapture(e.pointerId);});
canvas.addEventListener("pointerup",e=>{if(!start||!e.isPrimary)return;const p=point(e);const x=Math.floor(Math.min(p.x,start.x)),y=Math.floor(Math.min(p.y,start.y));masks.push({x,y,w:Math.ceil(Math.max(p.x,start.x))-x,h:Math.ceil(Math.max(p.y,start.y))-y});start=null;render();});
canvas.addEventListener("pointercancel",()=>{start=null;});
$("undo").addEventListener("click",()=>{masks.pop();render();});
$("report").addEventListener("submit",e=>{e.preventDefault();try{const r=composeReport(Object.fromEntries(["date","address","plate","vehicle","description"].map(id=>[id,$(id).value])));$("mail").textContent=r.subject+"\n\n"+r.body;$("preview").hidden=false;$("preview").scrollIntoView();}catch(error){alert(error.message);}});