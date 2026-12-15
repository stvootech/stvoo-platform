import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import {uiSourceDigest} from './lib/ui-source-digest.mjs';
import {planUiRelease} from './lib/ui-release-plan.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const args=process.argv.slice(2);
if(args.some(arg=>arg!=='--check'))throw Error('Use npm run ui:release [-- --check]');
const packageFile=path.join(root,'packages/stvoo-ui/package.json');
const metadata=JSON.parse(fs.readFileSync(packageFile,'utf8'));
const release=JSON.parse(fs.readFileSync(path.join(root,'ui-release.json'),'utf8'));
const plan=planUiRelease({packageVersion:metadata.version,releaseVersion:release.version,
  sourceMatchesRelease:uiSourceDigest(path.dirname(packageFile))===release.sourceSha256,
  archiveExists:version=>fs.existsSync(path.join(root,`vendor/stvoo-ui-${version}.tgz`))});
console.log(`${args.includes('--check')?'Preview':'Preparing'} shared UI ${plan.version}: ${plan.changed?'new release':'existing release'}.`);
if(args.includes('--check'))process.exit(0);
if(!process.env.npm_execpath)throw Error('Run via npm run ui:release');
const run=(executable,args)=>{
  const result=spawnSync(executable,args,{cwd:root,stdio:'inherit',windowsHide:true});
  if(result.error||result.status!==0)throw Error('Shared UI release preparation failed; no commit or deployment was performed.');
};
if(plan.changed){metadata.version=plan.version;fs.writeFileSync(packageFile,JSON.stringify(metadata,null,2)+'\n');}
run(process.execPath,[path.join(root,'scripts/build-ui-package.mjs')]);
const dependency='file:vendor/stvoo-ui-'+plan.version+'.tgz';
const consumer=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
let installed;
try{installed=JSON.parse(fs.readFileSync(path.join(root,'node_modules/@stvoo/ui/package.json'),'utf8')).version;}catch{}
if(consumer.dependencies?.['@stvoo/ui']!==dependency||installed!==plan.version){
  run(process.execPath,[process.env.npm_execpath,'install','./vendor/stvoo-ui-'+plan.version+'.tgz','--ignore-scripts','--no-audit','--no-fund']);
}
run(process.execPath,[path.join(root,'scripts/check-ui-package.mjs')]);
console.log('Shared UI prepared and pinned. No Git commit, push or deployment was performed.');
