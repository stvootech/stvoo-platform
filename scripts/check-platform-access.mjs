import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url)),require=createRequire(path.join(root,'apps/api/package.json'));
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const pin=JSON.parse(fs.readFileSync(path.join(root,'platform-access-release.json'),'utf8'));
if(pin.name!=='@stvoo/access'||pin.archive!==`vendor/stvoo-access-${pin.version}.tgz`||hash(path.join(root,pin.archive))!==pin.sha256)throw Error('Invalid platform access archive.');
const library=path.dirname(require.resolve('@stvoo/access/package.json'));
if(hash(path.join(library,'access-package-manifest.json'))!==pin.manifestSha256)throw Error('Installed access manifest differs.');
const manifest=JSON.parse(fs.readFileSync(path.join(library,'access-package-manifest.json'),'utf8'));
const consumer=JSON.parse(fs.readFileSync(path.join(root,'apps/api/package.json'),'utf8'));
if(consumer.dependencies['@stvoo/access']!=='file:../../'+pin.archive||manifest.version!==pin.version)throw Error('Access dependency pin differs.');
for(const[file,digest]of Object.entries(manifest.files)){const full=path.resolve(library,file);if(!full.startsWith(library+path.sep)||hash(full)!==digest)throw Error('Installed access content differs: '+file);}
console.log('Pinned platform account protocol verified.');
