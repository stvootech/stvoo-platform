import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url)),args=process.argv.slice(2),at=args.indexOf('--target');
if(at<0||!args[at+1]||args.some((arg,index)=>!['--target','--apply','--allow-auth-upgrade'].includes(arg)&&index!==at+1))throw Error('Use --target APP [--apply] [--allow-auth-upgrade]. Default is preview.');
const target=path.resolve(args[at+1]),modular=fs.existsSync(path.join(target,'apps/api/package.json'));
if(target===path.resolve(root))throw Error('Cannot sync into platform.');
const pin=JSON.parse(fs.readFileSync(path.join(root,'access-npm-release.json'),'utf8'));
console.log(`${args.includes('--apply')?'Applying':'Preview'} shared access ${pin.version} -> ${target}. No deployment or database changes.`);
if(!args.includes('--apply'))process.exit(0);
if(!modular&&!args.includes('--allow-auth-upgrade'))throw Error('Business/Admin auth snapshots stay pinned. Add --allow-auth-upgrade only after reviewing the access release.');
if(modular){
 const bytes=fs.readFileSync(path.join(root,pin.archive));if(createHash('sha256').update(bytes).digest('hex')!==pin.sha256)throw Error('Access archive checksum mismatch.');
 const destination=path.join(target,pin.archive);if(fs.existsSync(destination)&&!fs.readFileSync(destination).equals(bytes))throw Error('Immutable access archive conflict.');
 const packageFile=path.join(target,'apps/api/package.json'),metadata=JSON.parse(fs.readFileSync(packageFile,'utf8'));
 metadata.dependencies['@stvoo/access']='file:../../'+pin.archive;
 const changes=new Map([[destination,bytes],[path.join(target,'platform-access-release.json'),Buffer.from(JSON.stringify(pin,null,2)+'\n')],[packageFile,Buffer.from(JSON.stringify(metadata,null,2)+'\n')],[path.join(target,'scripts/check-platform-access.mjs'),fs.readFileSync(path.join(root,'scripts/check-platform-access.mjs'))]]);
 const ownerFile=path.join(target,'package.json'),owner=JSON.parse(fs.readFileSync(ownerFile,'utf8'));owner.scripts['access:check']='node scripts/check-platform-access.mjs';
 if(!owner.scripts['build:hosted'].includes('check-platform-access'))owner.scripts['build:hosted']='node scripts/check-platform-access.mjs && '+owner.scripts['build:hosted'];
 changes.set(ownerFile,Buffer.from(JSON.stringify(owner,null,2)+'\n'));
 const before=new Map([...changes.keys(),path.join(target,'pnpm-lock.yaml')].map(file=>[file,fs.existsSync(file)?fs.readFileSync(file):null]));
 try{for(const[file,content]of changes){fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,content);}
  const result=spawnSync(process.platform==='win32'?'pnpm.cmd':'pnpm',['install','--lockfile-only','--ignore-scripts'],{cwd:target,stdio:'inherit',windowsHide:true,shell:process.platform==='win32'});if(result.error||result.status!==0)throw Error('Access lockfile update failed.');
 }catch(error){for(const[file,content]of before){if(content===null){if(fs.existsSync(file))fs.unlinkSync(file);}else fs.writeFileSync(file,content);}throw error;}
}else{
 const manifest={version:1,packages:{}};
 for(const name of ['stvoo-access','stvoo-email']){
  manifest.packages[name]={};const source=path.join(root,'packages',name);
  const copy=(directory,relative='')=>{for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const next=path.posix.join(relative,entry.name),file=path.join(directory,entry.name);if(entry.isDirectory())copy(file,next);else if(/\.(mjs|mts|ts|tsx|json)$/.test(entry.name)&&entry.name!=='access-package-manifest.json'){
   const bytes=Buffer.from(fs.readFileSync(file,'utf8').replaceAll('\r\n','\n'));const destination=path.join(target,'packages',name,next);fs.mkdirSync(path.dirname(destination),{recursive:true});fs.writeFileSync(destination,bytes);manifest.packages[name][next]=createHash('sha256').update(bytes).digest('hex');
  }}};copy(source);
 }
 fs.writeFileSync(path.join(target,'access-release.json'),JSON.stringify(manifest,null,2)+'\n');
}
console.log('Access pin updated. Validate authentication and build the consumer before deployment.');
