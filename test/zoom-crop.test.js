import test from "node:test";import assert from "node:assert/strict";import {FULL,zoomCrop,panCrop,pointInCrop,pixelRect} from "../public/photo-editor.js";
test("zoom is a centered crop at full zoom",()=>{assert.deepEqual(zoomCrop(FULL,2),{x:.25,y:.25,w:.5,h:.5});assert.deepEqual(zoomCrop(FULL,10),{x:.375,y:.375,w:.25,h:.25});});
test("zoom out restores entire image",()=>assert.deepEqual(zoomCrop(zoomCrop(FULL,4),.1),FULL));
test("pan remains within original image",()=>{assert.deepEqual(panCrop(zoomCrop(FULL,2),2,-2),{x:0,y:.5,w:.5,h:.5});});
test("masks map to original coordinates and export uses crop",()=>{const crop=zoomCrop(FULL,2);assert.deepEqual(pointInCrop({x:.5,y:.5},crop),{x:.5,y:.5});assert.deepEqual(pixelRect(crop,800,600),{x:200,y:150,w:400,h:300});});
test("pinch maintains focal point",()=>{const p={x:.25,y:.25};assert.deepEqual(pointInCrop(p,zoomCrop(FULL,2,p)),p);});
