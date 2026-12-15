import console from 'node:console';
import {URL} from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const consumer=fs.existsSync(path.join(root,'apps/web/package.json'))?path.join(root,'apps/web'):root;
const require=createRequire(path.join(consumer,'package.json'));
const hash=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const release=JSON.parse(fs.readFileSync(path.join(root,'ui-release.json'),'utf8'));
if(release.name!=='@stvoo/ui'||!/^\d+\.\d+\.\d+$/.test(release.version)||release.archive!==`vendor/stvoo-ui-${release.version}.tgz`)throw Error('Invalid UI pin.');
const library=path.dirname(require.resolve('@stvoo/ui/package.json'));
if(hash(path.join(library,'ui-manifest.json'))!==release.manifestSha256||hash(path.join(root,release.archive))!==release.sha256)throw Error('UI archive/installed manifest differs from approved release.');
const manifest=JSON.parse(fs.readFileSync(path.join(library,'ui-manifest.json'),'utf8'));
const metadata=JSON.parse(fs.readFileSync(path.join(consumer,'package.json'),'utf8'));
if(metadata.dependencies?.['@stvoo/ui']!=='file:'+path.relative(consumer,path.join(root,release.archive)).replaceAll('\\','/')||manifest.version!==release.version)throw Error('UI dependency differs from pinned release.');
for(const[name,digest]of Object.entries(manifest.files)){
 const file=path.resolve(library,name);if(!file.startsWith(library+path.sep)||hash(file)!==digest)throw Error('Installed UI content differs: '+name);
}
const source=path.join(root,'packages/stvoo-ui');
if(fs.existsSync(source)){
 const {uiSourceDigest}=await import('./lib/ui-source-digest.mjs');
 if(uiSourceDigest(source)!==release.sourceSha256)throw Error('UI source snapshot differs. Release/update it from stvoo-platform.');
}
console.log(`Shared UI ${release.version} verified against its pinned archive and content manifest.`);
