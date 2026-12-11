import test from "node:test";import assert from "node:assert/strict";import {filterRecords,groupSites} from "../public/archive.js";import {VERSION} from "../public/version.js";import {readFileSync} from "node:fs";
const rows=[{id:"a",data:{plate:"W 123-X",date:"2026-12-10T12:00",address:"Am Hauptbahnhof 1, 1100 Wien",lat:48.18,lon:16.37}},{id:"b",data:{plate:"W 456 X",date:"2026-11-10T12:00",address:"Gertrude-Fröhlich-Sandner-Straße 6",lat:48.181,lon:16.371}},{id:"c",data:{date:"2026-12-01T12:00"}}];
test("plate and inclusive date search",()=>{assert.equal(filterRecords(rows,{query:"w123x"}).length,1);assert.equal(filterRecords(rows,{from:"2026-12-01",to:"2026-12-10"}).length,2);});
test("known aliases grouped and missing GPS excluded",()=>{assert.equal(groupSites(rows).length,1);assert.equal(groupSites(rows)[0].rows.length,2);});
test("runtime version matches package",()=>assert.equal(VERSION,JSON.parse(readFileSync(new URL("../package.json",import.meta.url))).version));
