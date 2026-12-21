import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css=readFileSync(new URL('../public/style.css',import.meta.url),'utf8');
test('Sena page and internal panes hide scrollbars without disabling their scrolling',()=>{
 assert.match(css,/html\s*,\s*body\s*,\s*body \*\s*\{\s*scrollbar-width:\s*none\s*;?\s*\}/);
 assert.match(css,/html::\-webkit-scrollbar\s*,\s*body::\-webkit-scrollbar\s*,\s*body \*::\-webkit-scrollbar\s*\{[^}]*display:\s*none/);
 assert.doesNotMatch(css,/html\s*,\s*body\s*,\s*body \*\s*\{[^}]*overflow/);
});
