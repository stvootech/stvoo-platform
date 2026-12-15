import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=process.cwd(),library=path.join(root,'packages/stvoo-access');
const metadata=JSON.parse(fs.readFileSync(path.join(library,'package.json'),'utf8'));
if(metadata.name!=='@stvoo/access'||!/^\d+\.\d+\.\d+$/.test(metadata.version))throw Error('Invalid access release.');
const sourceFiles={};
const files={};function scan(directory,relative=''){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const next=path.posix.join(relative,entry.name),file=path.join(directory,entry.name);if(entry.isDirectory())scan(file,next);else if(/\.(mjs|mts|ts|tsx|json)$/.test(entry.name)&&entry.name!=='access-package-manifest.json'){const bytes=fs.readFileSync(file);files[next]=createHash('sha256').update(bytes).digest('hex');sourceFiles[next]=createHash('sha256').update(bytes.toString('utf8').replaceAll('\r\n','\n')).digest('hex');}}}
scan(library);
const sourceSha256=createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(sourceFiles).sort(([a],[b])=>a<b?-1:a>b?1:0)))).digest('hex');
const manifest=JSON.stringify({version:metadata.version,files},null,2)+'\n';
const archive=`vendor/stvoo-access-${metadata.version}.tgz`,pin=path.join(root,'access-npm-release.json');
if(fs.existsSync(path.join(root,archive))){if(!fs.existsSync(pin)||JSON.parse(fs.readFileSync(pin,'utf8')).sourceSha256!==sourceSha256)throw Error('Access version already released. Bump its version.');console.log('Access release unchanged.');process.exit(0);}
fs.writeFileSync(path.join(library,'access-package-manifest.json'),manifest);
const result=spawnSync(process.execPath,[process.env.npm_execpath,'pack',library,'--ignore-scripts','--json','--pack-destination',path.join(root,'vendor')],{cwd:root,encoding:'utf8',windowsHide:true});
if(result.error||result.status!==0)throw Error('Access packaging failed.');
fs.writeFileSync(pin,JSON.stringify({name:metadata.name,version:metadata.version,archive,sourceSha256,sha256:createHash('sha256').update(fs.readFileSync(path.join(root,archive))).digest('hex'),manifestSha256:createHash('sha256').update(manifest).digest('hex')},null,2)+'\n');
console.log('Immutable account protocol package prepared: '+archive);
