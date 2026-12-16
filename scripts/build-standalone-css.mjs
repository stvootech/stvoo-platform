import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
const require=createRequire(import.meta.url),library=path.resolve('packages/stvoo-ui');
const result=await postcss([tailwindcss({presets:[require(library+'/tailwind-preset.cjs')],content:[library+'/src/**/*.{ts,tsx}',path.resolve('packages/stvoo-access/ui/**/*.{ts,tsx}')],important:'.stvoo-ui',corePlugins:{preflight:false}})]).process(fs.readFileSync(library+'/styles.css','utf8'),{from:library+'/styles.css'});
// Scope canonical application/component styles as well as generated utilities.
// Preserve keyframe steps and avoid prefixing already-scoped Tailwind selectors.
result.root.walkRules(rule=>{
 let parent=rule.parent;
 while(parent){if(parent.type==='atrule'&&/keyframes$/.test(parent.name))return;parent=parent.parent;}
 if(!rule.selector)return;
 rule.selector=rule.selector.split(',').map(selector=>{
  const value=selector.trim();
  if(value.includes('.stvoo-ui'))return value;
  if([':root','html','body'].includes(value))return '.stvoo-ui';
  return '.stvoo-ui '+value;
 }).join(',');
});
fs.writeFileSync(library+'/standalone.css',result.root.toString()+'\n.stvoo-ui .focus-ring:focus-visible { outline: 2px solid var(--stvoo-focus-color, #1e5eff); outline-offset: 2px; }\n');
console.log('Scoped standalone UI stylesheet generated.');
