import test from "node:test";import assert from "node:assert/strict";import {incidentDescription,outsideViennaBounds,composeReport} from "../public/core.js";
test("multiple checkboxes and additional text",()=>assert.equal(incidentDescription([2,0,0],"  Ein Taxi. "),"Ich musste auf die Fahrbahn ausweichen. Ich musste absteigen. Ein Taxi."));
test("free text alone and empty selection",()=>{assert.equal(incidentDescription([],"Test"),"Test");assert.equal(incidentDescription([],""),"");});
test("outside coarse Vienna bounds",()=>{assert.equal(outsideViennaBounds(48.2,16.37),false);assert.equal(outsideViennaBounds(48.2,15),true);assert.equal(outsideViennaBounds(undefined,undefined),false);});
