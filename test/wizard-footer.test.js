import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";
const css=readFileSync(new URL("../public/style.css",import.meta.url),"utf8");
test("wizard footer stays at viewport bottom and reserves content space",()=>{assert.match(css,/\.in-wizard #wizard-actions\{position:fixed;inset:auto 0 0/);assert.match(css,/\.in-wizard #wizard\{padding-bottom:var\(--wizard-footer-height\)/);assert.match(css,/env\(safe-area-inset-bottom,0px\)/);assert.match(css,/wizard-actions:not\(:has\(>button:not\(\[hidden\]\)\)\)\{display:none/);});
