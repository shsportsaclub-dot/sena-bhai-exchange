import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
test('temporary details are highlighted, independently selectable, and copyable',()=>{
 const ui=readFileSync(new URL('../public/app.js',import.meta.url),'utf8');
 assert.match(ui,/id="credential-password"[^>]+readonly/);
 assert.match(ui,/Copy Password/);
 assert.match(ui,/Copy Welcome Message/);
 assert.match(ui,/Open WhatsApp/);
});
test('welcome includes name, ID, temporary password and thanks, but WhatsApp URL contains no credentials',async()=>{
 const {accountMessage,whatsAppNumber}=await import('../public/account-welcome.mjs');
 const c={kind:'welcome',name:'Test Player',id:'player-1',pw:'TempoPass1!',mobile:'+919876543210'};
 const msg=accountMessage(c);
 assert.match(msg,/Welcome[\s\S]*Test Player|Hi Test Player[\s\S]*Welcome/);
 assert.match(msg,/Thank you/);
 assert.match(msg,/Login ID: player-1/);
 assert.match(msg,/Temporary password: TempoPass1!/);
 assert.match(accountMessage({...c,kind:'reset'}),/password was reset/);
 assert.equal(whatsAppNumber(c.mobile),'https://wa.me/919876543210');
 assert.equal(whatsAppNumber('https://example.com'),null);
 assert.equal(whatsAppNumber(''),null);
});
