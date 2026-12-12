import test from "node:test";import assert from "node:assert/strict";import {FLOW,adjacentStep,draftMail,finalMail} from "../public/core.js";
const data={date:"2026-12-11T12:00",address:"Testgasse 1",plate:"W 123 AB",description:"Ich musste anhalten.",obstruction:"radweg",photos:["x"]};
test("new wizard order preserves legacy step identifiers",()=>{assert.deepEqual(FLOW,[0,4,2,1,3,5]);assert.equal(adjacentStep(4,1),2);assert.equal(adjacentStep(1,-1),2);});
test("mail describes blockage and adds profile signature",()=>{const m=draftMail(data,"Test Person");assert.match(m.body,/Das angeführte Fahrzeug behinderte die Durchfahrt auf dem Radweg/);assert.match(m.body,/Test Person\n\nErstellt mit Radweg frei!/);});
test("edited mail is exactly preserved",()=>{const mailDraft={subject:"Eigener Betreff",body:"Mein Text\n"};assert.deepEqual(finalMail({...data,mailDraft},"Test"),mailDraft);assert.throws(()=>finalMail({...data,mailDraft:{subject:"x\nBcc: x",body:"x"}},"Test"));});
