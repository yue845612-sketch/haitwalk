import {build} from 'esbuild';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

const here=fileURLToPath(new URL('.',import.meta.url));
const load=name=>readFile(new URL('./src/client/'+name,import.meta.url),'utf8');
const credits=await load('credits.txt');
await mkdir(new URL('./dist/assets/',import.meta.url),{recursive:true});
await build({
  absWorkingDir:here,
  entryPoints:['src/client/load.js'],
  outfile:'dist/assets/player.js',
  platform:'browser',
  bundle:true,
  target:'es2020',
  format:'iife',
  define:{__QA__:'false'},
  banner:{js:'/*! Haitwalk © 2026 月栖 · 原创程序禁止商用 · See LICENSE\n'+credits+'*/'}
});

const css=await load('winter.css')+'\n'+await load('festival.css');
const controls=await load('festival.html');
const html=(await load('frame.html'))
  .replace('/*CSS*/',()=>css)
  .replace('<!--FESTIVAL-->',()=>controls)
  +'<script src="/assets/player.js"></script></body></html>\n';
await writeFile(new URL('./dist/index.html',import.meta.url),html);
console.log('演示页已生成到 dist/');
