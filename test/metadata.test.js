import test from "node:test";import assert from "node:assert/strict";import {exif,viennaTime} from "../public/metadata.js";
test("no invented EXIF data",()=>assert.deepEqual(exif(new ArrayBuffer(16)),{}));
test("truncated JPEG",()=>assert.deepEqual(exif(Uint8Array.from([255,216,255,225,0,100]).buffer),{}));
test("Vienna winter and summer time",()=>{assert.equal(viennaTime(new Date("2026-12-10T12:00:00Z")),"2026-12-10T13:00");assert.equal(viennaTime(new Date("2026-07-10T12:00:00Z")),"2026-07-10T14:00");});