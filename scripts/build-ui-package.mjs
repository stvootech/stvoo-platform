import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
import {uiSourceDigest} from './lib/ui-source-digest.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const library=path.join(root,'packages/stvoo-ui');
const metadata=JSON.parse(fs.readFileSync(path.join(library,'package.json'),'utf8'));
if(!/^\d+\.\d+\.\d+$/.test(metadata.version)||metadata.name!=='@stvoo/ui')throw new Error('Invalid UI package release metadata.');
const currentArchive=path.join(root,'vendor',`stvoo-ui-${metadata.version}.tgz`),pin=path.join(root,'ui-release.json');
if(fs.existsSync(currentArchive)){
  const release=fs.existsSync(pin)?JSON.parse(fs.readFileSync(pin,'utf8')):null;
  if(release?.version===metadata.version&&release.sourceSha256===uiSourceDigest(library)&&release.sha256===createHash('sha256').update(fs.readFileSync(currentArchive)).digest('hex')){
    console.log(`UI ${metadata.version} is already released; canonical source and archive match. No release files changed.`);process.exit(0);
  }
  throw new Error('This version already has a release archive. Bump packages/stvoo-ui/package.json version before releasing changes.');
}
const styles=spawnSync(process.execPath,[path.join(root,'scripts/build-standalone-css.mjs')],{cwd:root,stdio:'inherit',windowsHide:true});
if(styles.error||styles.status!==0)throw Error('Standalone UI stylesheet build failed.');
const sources=fs.readdirSync(path.join(library,'src')).filter(name=>/\.tsx?$/.test(name)).map(name=>path.join(library,'src',name));
const program=ts.createProgram(sources,{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,moduleResolution:ts.ModuleResolutionKind.Node10,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true,strict:true,skipLibCheck:true,declaration:true,newLine:ts.NewLineKind.LineFeed,rootDir:path.join(library,'src'),outDir:path.join(library,'dist')});
const diagnostics=ts.getPreEmitDiagnostics(program);if(diagnostics.length){console.error(ts.formatDiagnosticsWithColorAndContext(diagnostics,{getCanonicalFileName:p=>p,getCurrentDirectory:()=>root,getNewLine:()=> '\n'}));process.exit(1);}
if(program.emit().emitSkipped)throw new Error('UI compilation failed.');
// Package the existing platform brand asset without a consumer-owned copy.
const {DEFAULT_LOGO_DATA_URL}=await import(new URL('../packages/stvoo-access/default-logo.mjs',import.meta.url));
const classesFile=path.join(library,'dist/classes.js');
fs.writeFileSync(classesFile,fs.readFileSync(classesFile,'utf8').replace('__STVOO_PLATFORM_LOGO__',DEFAULT_LOGO_DATA_URL));
const files={};
function hash(directory,relative=''){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const key=path.posix.join(relative,entry.name);if(entry.isDirectory())hash(path.join(directory,entry.name),key);else if(entry.name!=='ui-manifest.json')files[key]=createHash('sha256').update(fs.readFileSync(path.join(directory,entry.name))).digest('hex');}}
for(const item of metadata.files){const file=path.join(library,item);if(item==='ui-manifest.json')continue;if(fs.statSync(file).isDirectory())hash(file,item);else files[item]=createHash('sha256').update(fs.readFileSync(file)).digest('hex');}
files['package.json']=createHash('sha256').update(fs.readFileSync(path.join(library,'package.json'))).digest('hex');
fs.writeFileSync(path.join(library,'ui-manifest.json'),JSON.stringify({name:metadata.name,version:metadata.version,sourceDigest:uiSourceDigest(library),files},null,2)+'\n');
const destination=path.join(root,'.tmp/ui-release');fs.mkdirSync(destination,{recursive:true});
const npm=process.env.npm_execpath;
if(!npm)throw new Error('Run through npm run ui:build so the active npm executable is known.');
const packed=spawnSync(process.execPath,[npm,'pack',library,'--ignore-scripts','--json','--pack-destination',destination],{cwd:root,encoding:'utf8',windowsHide:true});
if(packed.status!==0)throw new Error('UI package creation failed: '+packed.stderr);
const [archive]=JSON.parse(packed.stdout),source=path.join(destination,archive.filename),vendor=path.join(root,'vendor',archive.filename);
fs.mkdirSync(path.dirname(vendor),{recursive:true});
if(fs.existsSync(vendor)&&!fs.readFileSync(vendor).equals(fs.readFileSync(source)))throw new Error('A different archive already exists for this version. Bump packages/stvoo-ui/package.json version before releasing changes.');
fs.copyFileSync(source,vendor);
fs.writeFileSync(path.join(root,'ui-release.json'),JSON.stringify({name:metadata.name,version:metadata.version,archive:'vendor/'+archive.filename,sha256:createHash('sha256').update(fs.readFileSync(vendor)).digest('hex'),manifestSha256:createHash('sha256').update(fs.readFileSync(path.join(library,'ui-manifest.json'))).digest('hex'),sourceSha256:uiSourceDigest(library)},null,2)+'\n');
console.log(`UI ${metadata.version} compiled and packed: vendor/${archive.filename}`);
