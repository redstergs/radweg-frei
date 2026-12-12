import test from "node:test";import assert from "node:assert/strict";import {draftMail,selectedSurfaces,incidentDescription} from "../public/core.js";
const data={date:"2026-12-11T12:00",address:"Testgasse 1",plate:"W 123 AB",surfaces:["radweg","schutzweg","mehrzweck"],observations:[1],description:incidentDescription([0,3],"Zusatz"),photos:["x"]};
test("multiple cycle surfaces and optional factual observations",()=>{const m=draftMail(data,"Test Person");assert.match(m.body,/Radweg, Mehrzweckstreifen, Schutzweg/);assert.match(m.body,/Personen stiegen ein oder aus/);assert.match(m.body,/Ich musste einen Umweg fahren/);assert.doesNotMatch(m.body,/Ladetätigkeit/);});
test("legacy surfaces and explicit empty selection",()=>{assert.deepEqual(selectedSurfaces({obstruction:"streifen"}),["streifen"]);assert.deepEqual(selectedSurfaces({obstruction:"radweg",surfaces:[]}),[]);});

import {readFileSync} from "node:fs";
test("optional observation block removed from incident screen",()=>{const a=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");assert.doesNotMatch(a,/choices\("Weitere Beobachtungen/);assert.match(a,/observationDescription\(d\)/);});
