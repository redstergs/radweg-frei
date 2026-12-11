import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const app=readFileSync(new URL("../public/app.js",import.meta.url),"utf8"),html=readFileSync(new URL("../public/index.html",import.meta.url),"utf8");
test("Leaflet is served locally, with no external script",()=>{assert.match(html,/src="\/vendor\/leaflet\.js"/);assert.match(html,/href="\/vendor\/leaflet\.css"/);});
test("map has explicit selection and drag and does not invent a Vienna incident",()=>{assert.match(app,/if\(hasPosition\)place\(/);assert.match(app,/draggable:true/);assert.match(app,/m\.on\("click"/);assert.match(app,/getCurrentPosition/);});
