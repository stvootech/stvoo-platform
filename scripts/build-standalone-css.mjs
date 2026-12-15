import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import postcss from 'postcss';
import tailwindcss from 'tailwindcss';
const require=createRequire(import.meta.url),library=path.resolve('packages/stvoo-ui');
const result=await postcss([tailwindcss({presets:[require(library+'/tailwind-preset.cjs')],content:[library+'/src/**/*.{ts,tsx}'],important:'.stvoo-ui',corePlugins:{preflight:false}})]).process('@tailwind base;\n@tailwind utilities;',{from:undefined});
// Tailwind initialization variables are scoped too; no global preflight/reset.
result.root.walkRules(rule=>{if(rule.selector&&!rule.selector.includes('.stvoo-ui')&&rule.nodes?.some(node=>node.prop?.startsWith('--tw-')))rule.selector=rule.selector.split(',').map(selector=>'.stvoo-ui '+selector.trim()).join(',');});
fs.writeFileSync(library+'/standalone.css',result.root.toString()+'\n.stvoo-ui .focus-ring:focus-visible { outline: 2px solid var(--stvoo-focus-color, #1e5eff); outline-offset: 2px; }\n');
console.log('Scoped standalone UI stylesheet generated.');
