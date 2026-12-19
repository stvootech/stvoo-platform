import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash,createHmac} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import postcss from 'postcss';
import {Button} from '@stvoo/ui/button';
import {Input} from '@stvoo/ui/input';
import {accountServiceProof,verifyAccountServiceProof,pkceChallenge} from '../packages/stvoo-access/protocol.mjs';

test('UI archives are immutable, the original 0.1.8 is preserved and consumers need no app checkout',()=>{
 const pin=JSON.parse(fs.readFileSync('ui-release.json','utf8'));
 const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 assert.equal(hash('vendor/stvoo-ui-0.1.8.tgz'),'c5c192e16496bd969dab0fc9eceac5379e18192cd7c8bbc5bd5eec27d203f519');
 assert.equal(hash(pin.archive),pin.sha256);
 const result=spawnSync(process.execPath,['scripts/check-ui-package.mjs'],{encoding:'utf8',windowsHide:true});assert.equal(result.status,0,result.stderr);
});

test('shared controls preserve required values, types, disabled state and labels',()=>{
 const input=renderToStaticMarkup(createElement(Input,{name:'email',type:'email',required:true,defaultValue:'fixture@example.invalid','aria-label':'Email'}));
 assert.match(input,/name="email"/);assert.match(input,/required=""/);assert.match(input,/value="fixture@example.invalid"/);
 const button=renderToStaticMarkup(createElement(Button,{type:'submit',disabled:true},'Continue'));
 assert.match(button,/type="submit"/);assert.match(button,/disabled=""/);assert.match(button,/Continue/);
});

test('standalone stylesheet has scoped selectors and no global application reset',()=>{
 const css=postcss.parse(fs.readFileSync('packages/stvoo-ui/standalone.css','utf8'));
 let utilities=0;css.walkRules(rule=>{
  let keyframe=false;for(let parent=rule.parent;parent;parent=parent.parent)if(parent.type==='atrule'&&/keyframes$/.test(parent.name))keyframe=true;
  if(keyframe)return;
  for(const selector of rule.selector.split(','))assert.ok(selector.trim().startsWith('.stvoo-ui'),selector);
  utilities++;
 });assert.ok(utilities>50);
});

test('shared Modular proof is byte-for-byte compatible, body/path bound and expiring',()=>{
 const secret='fixture-not-real-secret'.padEnd(48,'s'),stamp=String(Date.now()),url='/api/account-service',body='{"operation":"verify"}';
 const expected=createHmac('sha256',secret).update(`account-service-v1\nPOST\n${url}\n${stamp}\n${createHash('sha256').update(body).digest('hex')}`).digest('hex');
 const proof=accountServiceProof(secret,stamp,url,body);
 assert.equal(proof,expected);assert.equal(verifyAccountServiceProof(secret,stamp,url,body,proof),true);
 assert.equal(verifyAccountServiceProof(secret,stamp,url,body+' ',proof),false);
 assert.equal(verifyAccountServiceProof(secret,stamp,url+'/other',body,proof),false);
 assert.equal(verifyAccountServiceProof(secret,stamp,url,body,proof,Date.now()+60000),false);
 assert.equal(pkceChallenge('fixture').length,43);
});

test('UI sync defaults to preview and does not modify target files or install dependencies',()=>{
 fs.mkdirSync('.tmp',{recursive:true});const target=fs.mkdtempSync(path.resolve('.tmp/consumer-'));
 fs.writeFileSync(path.join(target,'package.json'),'{"name":"fixture-consumer"}');
 const result=spawnSync(process.execPath,['scripts/sync-ui-release.mjs','--target',target],{encoding:'utf8',windowsHide:true});
 assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/Preview/);assert.deepEqual(fs.readdirSync(target),['package.json']);
});

test('access release stays idempotent on a clean Linux-style LF checkout',()=>{
 fs.mkdirSync('.tmp',{recursive:true});const target=fs.mkdtempSync(path.resolve('.tmp/lf-release-'));
 fs.mkdirSync(path.join(target,'packages'),{recursive:true});fs.cpSync('packages/stvoo-access',path.join(target,'packages/stvoo-access'),{recursive:true});
 function normalize(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())normalize(file);else fs.writeFileSync(file,fs.readFileSync(file,'utf8').replaceAll('\r\n','\n'));}}
 normalize(path.join(target,'packages/stvoo-access'));
 fs.mkdirSync(path.join(target,'scripts'));fs.mkdirSync(path.join(target,'vendor'));
 fs.copyFileSync('scripts/release-access.mjs',path.join(target,'scripts/release-access.mjs'));fs.copyFileSync('access-npm-release.json',path.join(target,'access-npm-release.json'));
 const pin=JSON.parse(fs.readFileSync('access-npm-release.json','utf8'));fs.copyFileSync(pin.archive,path.join(target,pin.archive));
 const result=spawnSync(process.execPath,['scripts/release-access.mjs'],{cwd:target,encoding:'utf8',windowsHide:true});assert.equal(result.status,0,result.stderr);assert.match(result.stdout,/unchanged/);
});

test('standalone consumers receive the canonical application frame, surfaces, overview and existing logo',async()=>{
 const {applicationUI,platformLogo}=await import('@stvoo/ui/classes');
 const {DEFAULT_LOGO_DATA_URL}=await import('../packages/stvoo-access/default-logo.mjs');
 assert.equal(platformLogo,DEFAULT_LOGO_DATA_URL);
 const css=postcss.parse(fs.readFileSync('packages/stvoo-ui/standalone.css','utf8'));
 const selectors=new Set();css.walkRules(rule=>selectors.add(rule.selector));
 for(const name of [applicationUI.header,applicationUI.main,applicationUI.navigation,'workspace-spotlight','workspace-pulse','surface'])assert.ok(selectors.has('.stvoo-ui .'+name),'Missing canonical style: '+name);
});

test('account mail payloads satisfy Admin validation without forwarding extra fields', async () => {
 const { loginAlertPayload, workspaceInvitationPayload } = await import('../packages/stvoo-access/account-mail-payload.mjs');
 const { validateAccountEmail } = await import('../packages/stvoo-access/mail-delivery.mjs');
 const recipient = { name: 'Fixture', email: 'member@example.invalid', passwordHash: 'unused' };
 const signedInAt = new Date('2026-12-19T12:00:00.000Z');
 const token = 'a'.repeat(64);
 const wire = value => validateAccountEmail(JSON.parse(JSON.stringify(value)));
 assert.deepEqual(wire(loginAlertPayload(recipient, { deviceLabel: 'Browser', ipAddress: null, signedInAt, role: 'unused' })), {
  kind: 'login-alert', name: recipient.name, email: recipient.email, deviceLabel: 'Browser', ipAddress: null, signedInAt: signedInAt.toISOString()
 });
 for (const invitation of [{ centralAccount: true }, { centralAccount: true, token }, { centralAccount: false, token }]) {
  assert.deepEqual(wire(workspaceInvitationPayload(recipient, { ...invitation, role: 'unused' })), {
   kind: 'workspace-invitation', name: recipient.name, email: recipient.email, ...invitation
  });
 }
});
