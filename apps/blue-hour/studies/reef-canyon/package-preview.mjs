import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const output=resolve(here,'../../../../dist/visual-lab');
execFileSync(process.execPath,[resolve(here,'build.mjs'),'--compact'],{stdio:'inherit'});
const staging=await mkdtemp(resolve(output,'.reef-zip-'));
try{
  const candidate=resolve(staging,'upload.zip');
  execFileSync('zip',['-q','-X','-9','-r',candidate,'.'],{cwd:resolve(output,'reef-canyon-compact')});
  execFileSync('unzip',['-qt',candidate]);
  const entries=execFileSync('unzip',['-Z1',candidate],{encoding:'utf8'}).trim().split('\n')
    .filter(file=>!file.endsWith('/'));
  const supported=/\.(?:html|css|js|json|png|jpe?g|gif|webp|svg|woff2?)$/;
  if(entries.filter(file=>file.endsWith('.html')).join()!=='index.html'
      ||entries.some(file=>!supported.test(file)||file.split('/').some(part=>part.startsWith('.')))){
    throw new Error('包内须有唯一的根入口 index.html，且只可包含支持的静态资源。');
  }
  const bytes=await readFile(candidate);
  if(bytes.length>=10_000_000)throw new Error(`ZIP 为 ${bytes.length} B，未低于 10 MB。`);
  const path=resolve(output,'reef-canyon-preview.zip');
  const sha256=createHash('sha256').update(bytes).digest('hex');
  await rename(candidate,path);
  await writeFile(resolve(output,'reef-canyon-preview.json'),JSON.stringify({
    filename:'reef-canyon-preview.zip',bytes:bytes.length,sha256,files:entries.length,
  },null,2)+'\n');
  console.log(JSON.stringify({path,bytes:bytes.length,sha256,files:entries.length},null,2));
}finally{
  await rm(staging,{recursive:true,force:true});
}
