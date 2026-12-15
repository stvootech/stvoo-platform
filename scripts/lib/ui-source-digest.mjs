import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
export function uiSourceDigest(library) {
  const metadata=JSON.parse(fs.readFileSync(path.join(library,'package.json'),'utf8')),files={};
  // Git checkouts can use CRLF on Windows and LF on build hosts. Verify source
  // content independently of checkout line endings; release bytes stay immutable.
  function hash(relative){const full=path.join(library,relative);if(fs.statSync(full).isDirectory()){for(const name of fs.readdirSync(full).sort())hash(path.posix.join(relative,name));}else files[relative]=createHash('sha256').update(fs.readFileSync(full,'utf8').replaceAll('\r\n','\n')).digest('hex');}
  hash('src');hash('package.json');
  for(const item of metadata.files)if(item!=='dist'&&item!=='ui-manifest.json')hash(item);
  return createHash('sha256').update(JSON.stringify(Object.fromEntries(Object.entries(files).sort(([a],[b])=>a<b?-1:a>b?1:0)))).digest('hex');
}
