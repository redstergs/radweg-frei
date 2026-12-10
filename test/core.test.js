import test from "node:test";import assert from "node:assert/strict";import {composeReport} from "../public/core.js";
const sample={date:"2026-12-10T12:15",address:"Teststraße 1",plate:"w test",vehicle:"Taxi",description:"Ich musste stehen bleiben."};
test("uses supplied facts and Austrian date",()=>{const r=composeReport(sample);assert.match(r.body,/10\.12\.2026, 12:15 Uhr/);assert.match(r.body,/W TEST/);assert.match(r.body,/Ich musste stehen bleiben\./);});
test("rejects missing facts",()=>assert.throws(()=>composeReport({...sample,address:""})));
test("rejects invalid date format",()=>assert.throws(()=>composeReport({...sample,date:"today"})));