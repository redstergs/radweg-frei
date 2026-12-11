import test from "node:test";import assert from "node:assert/strict";import {parseVehicle} from "../src/recognize.js";
test("unquoted plate number of in prose",()=>{const r=parseVehicle({response:"The vehicle is a white Toyota RAV4, with a license plate number of W:123 ABC."});assert.equal(r.plate,"W 123 ABC");assert.equal(r.make,"Toyota");assert.equal(r.model,"RAV4");assert.equal(r.color,"Weiß");});
test("unquoted uncertain plate remains empty",()=>assert.equal(parseVehicle({response:"The vehicle is a white Toyota RAV4, with a license plate number of possibly W:123 ABC."}).plate,undefined));
test("conflicting unquoted registrations rejected",()=>assert.deepEqual(parseVehicle({response:"The license plate number of W:123 ABC. The license plate number of W:456 DEF."}),{}));
