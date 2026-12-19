import {createRequire} from "node:module";
import {readFile,writeFile,mkdir,cp} from "node:fs/promises";
import {createHash} from "node:crypto";
import {fileURLToPath,pathToFileURL} from "node:url";
import {resolve} from "node:path";
const require=createRequire(import.meta.url);
const esbuild=require(require.resolve("esbuild",{paths:[require.resolve("drizzle-kit")]}));
process.chdir(fileURLToPath(new URL("../",import.meta.url)));
const dir=resolve("outputs/spaceweb");
await mkdir(dir,{recursive:true});
await cp("spaceweb/server",dir,{recursive:true,filter:src=>!src.endsWith("config.php")});
await cp("public",dir+"/public_html",{recursive:true});
const common={bundle:true,jsx:"automatic",alias:{"@":process.cwd()},define:{"process.env.NODE_ENV":'"production"'}};
await esbuild.build({...common,entryPoints:["spaceweb/render.tsx"],platform:"node",format:"esm",packages:"external",
  outfile:"outputs/render-spaceweb.mjs",loader:{".css":"empty"}});
const {initial}=await import(pathToFileURL(resolve("outputs/render-spaceweb.mjs")).href);
const web=await esbuild.build({...common,entryPoints:["spaceweb/client.tsx"],platform:"browser",format:"iife",
  minify:true,write:false,outfile:"site.js",loader:{".css":"empty"}});
const read=path=>readFile(path,"utf8");
const css=(await read("app/globals.css")).replace('@import "tailwindcss";',await read(require.resolve("tailwindcss/preflight.css")))
  +"\n"+await read("components/star/equipment.css");
const script=web.outputFiles[0].contents;
const rev=createHash("sha256").update(script).update(css).digest("hex").slice(0,12);
const cfg=await read("wrangler.toml");
const hashes=Object.fromEntries(["ADMIN","CATALOG"].map(key=>{
  const hash=cfg.match(new RegExp(key+'_KEY_SHA256 = "([a-f0-9]{64})"'))?.[1];
  if(!hash) throw Error("Missing fingerprint "+key);
  return [key,hash];
}));
await writeFile(dir+"/star/site.json",JSON.stringify({...initial,rev,hashes}));
await writeFile(dir+"/public_html/site.js",script);
await writeFile(dir+"/public_html/site.css",css);
console.log("SpaceWeb:",dir,rev);
