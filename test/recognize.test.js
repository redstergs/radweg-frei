import test from "node:test";import assert from "node:assert/strict";import {parseVehicle,recognizeVehicle} from "../src/recognize.js";
test("valid vehicle suggestions",()=>assert.deepEqual(parseVehicle({response:'{"plate":"W 123 AB","make":"VW","vehicle":"PKW"}'}),{plate:"W 123 AB",make:"VW",vehicle:"PKW"}));
test("invalid response is not a suggestion",()=>assert.deepEqual(parseVehicle({response:"unknown"}),{}));
test("unknown values rejected",()=>assert.deepEqual(parseVehicle({response:'{"plate":"?","make":"<script>","vehicle":"unknown"}'}),{plate:"",make:"",vehicle:""}));