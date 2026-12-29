import {build} from "esbuild";
import {readFile, writeFile} from "node:fs/promises";
await build({
  entryPoints:["scripts/pages-preview/entry.tsx"], outfile:"preview-assets/site.js", bundle:true, minify:true,
  jsx:"automatic", loader:{".css":"empty"}, define:{"process.env.NODE_ENV":'"production"', "process.env":"{}"},
  plugins:[{name:"preview-navigation", setup(builder){
    builder.onResolve({filter:/^next\/navigation$/}, () => ({path:"navigation",namespace:"preview"}));
    builder.onLoad({filter:/.*/, namespace:"preview"}, () => ({contents:'export function usePathname(){return new URLSearchParams(location.search).get("page") || "/"}'}));
  }}]
});
const globals = await readFile("src/app/globals.css","utf8");
const marketing = await readFile("src/components/marketing-refresh.css","utf8");
await writeFile("preview-assets/site.css",(globals.replace('@import "tailwindcss";',"")+marketing).replaceAll("/fonts/","../public/fonts/"));
