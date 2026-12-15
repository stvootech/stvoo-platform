import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {compareUiVersions} from './lib/ui-release-plan.mjs';
const root=fileURLToPath(new URL('../',import.meta.url)),args=process.argv.slice(2),at=args.indexOf('--target');
if(at<0||!args[at+1]||args.some((arg,index)=>!['--target','--apply','--allow-rollback'].includes(arg)&&index!==at+1))throw Error('Use --target APP [--apply] [--allow-rollback]. Default is preview.');
const target=path.resolve(args[at+1]);if(target===path.resolve(root))throw Error('Cannot sync into the platform.');
const release=JSON.parse(fs.readFileSync(path.join(root,'ui-release.json'),'utf8'));
const bytes=fs.readFileSync(path.join(root,release.archive));
if(createHash('sha256').update(bytes).digest('hex')!==release.sha256)throw Error('UI archive checksum mismatch.');
const modular=fs.existsSync(path.join(target,'apps/web/package.json'));
const consumer=modular?path.join(target,'apps/web'):target,packageFile=path.join(consumer,'package.json');
const metadata=JSON.parse(fs.readFileSync(packageFile,'utf8')),pin=path.join(target,'ui-release.json');
if(fs.existsSync(pin)&&compareUiVersions(release.version,JSON.parse(fs.readFileSync(pin,'utf8')).version)<0&&!args.includes('--allow-rollback'))throw Error('UI downgrade refused.');
const destination=path.join(target,release.archive);
if(fs.existsSync(destination)&&!fs.readFileSync(destination).equals(bytes))throw Error('Immutable archive conflict.');
console.log(`${args.includes('--apply')?'Applying':'Preview'}: ${metadata.name} -> @stvoo/ui ${release.version}. No Git, deployment or database actions.`);
if(!args.includes('--apply'))process.exit(0);
const changes=new Map(),backup=new Map();
changes.set(destination,bytes);changes.set(pin,fs.readFileSync(path.join(root,'ui-release.json')));
metadata.dependencies={...metadata.dependencies,'@stvoo/ui':'file:'+path.relative(consumer,destination).replaceAll('\\','/')};
if(modular&&!metadata.scripts.build.includes('check-ui-package'))metadata.scripts.build='node ../../scripts/check-ui-package.mjs && '+metadata.scripts.build;
changes.set(packageFile,Buffer.from(JSON.stringify(metadata,null,2)+'\n'));
const ownerFile=path.join(target,'package.json'),owner=JSON.parse(fs.readFileSync(ownerFile,'utf8'));
if(modular){owner.scripts['ui:check']='node scripts/check-ui-package.mjs';if(!owner.scripts['build:hosted'].includes('node scripts/check-ui-package.mjs'))owner.scripts['build:hosted']='node scripts/check-ui-package.mjs && '+owner.scripts['build:hosted'];changes.set(ownerFile,Buffer.from(JSON.stringify(owner,null,2)+'\n'));}
changes.set(path.join(target,'scripts/check-ui-package.mjs'),fs.readFileSync(path.join(root,'scripts/check-ui-package.mjs')));
// Business retains only an integrity-checked source snapshot for existing tests.
if(fs.existsSync(path.join(target,'packages/stvoo-ui'))){
 const copy=(directory,relative='')=>{for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const next=path.join(relative,entry.name),file=path.join(directory,entry.name);if(entry.isDirectory())copy(file,next);else changes.set(path.join(target,'packages/stvoo-ui',next),fs.readFileSync(file));}};
 copy(path.join(root,'packages/stvoo-ui'));
}
const lock=path.join(target,modular?'pnpm-lock.yaml':'package-lock.json');
for(const file of [...changes.keys(),lock])backup.set(file,fs.existsSync(file)?fs.readFileSync(file):null);
try{
 for(const[file,content]of changes){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
 const executable=modular?(process.platform==='win32'?'pnpm.cmd':'pnpm'):process.execPath;
 const command=modular?['install','--lockfile-only','--ignore-scripts']: [process.env.npm_execpath,'install','--package-lock-only','--ignore-scripts','--no-audit','--no-fund'];
 if(!modular&&!process.env.npm_execpath)throw Error('Run through npm run ui:sync.');
 const result=spawnSync(executable,command,{cwd:target,stdio:'inherit',windowsHide:true,shell:modular&&process.platform==='win32'});
 if(result.error||result.status!==0)throw Error('Consumer lockfile update failed.');
}catch(error){for(const[file,content]of backup){if(content===null){if(fs.existsSync(file))fs.unlinkSync(file);}else fs.writeFileSync(file,content);}throw error;}
console.log('Pinned UI updated. Install, test and build this consumer before deployment.');
