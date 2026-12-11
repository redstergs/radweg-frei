import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
test("outside click uses original event path before icon replacement",()=>{const a=readFileSync(new URL("../public/app.js",import.meta.url),"utf8");assert.match(a,/const path=e.composedPath\(\);if\(menuOpen&&!path.includes\(\$\("menu"\)\)&&!path.includes\(\$\("menu-button"\)\)/);});
