// Generate a stand-alone sample only for pilot builds. No tenant data or .env files.
import {createHash} from 'node:crypto'
import {mkdirSync} from 'node:fs'
import {build} from 'vite'
import {readFileSync,writeFileSync} from 'node:fs'
import {resolve,dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import react from '@vitejs/plugin-react'
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..')
if (process.env.VITE_DESIGN_PILOT !== '1') process.exit(0)
const output=resolve(root,'dist/plantillas/ejemplo.html')
const fonts=resolve(root,'src/design/fonts')
const photos=resolve(root,'showcase/media')
const manifest=JSON.parse(readFileSync(resolve(root,'showcase/provenance.json'),'utf8')).files
const media={}
const data=readFileSync(resolve(root,'showcase/catalog.json'),'utf8')
for(const path of new Set(data.match(/\/fotos\/[a-z-]+\.png/g))){
 const name=path.slice(7)
 const bytes=readFileSync(resolve(photos,name.replace('.png','.webp')))
 if (createHash('sha256').update(bytes).digest('hex')!==manifest[name]?.webpSHA256)
   throw Error('Revisar procedencia de '+name)
 if(bytes.toString('ascii',8,12)!=='WEBP')throw Error('Formato incorrecto')
 media[path]='data:image/webp;base64,'+bytes.toString('base64')
}
const bundle=await build({
 root,configFile:false,envFile:false,envPrefix:'SHOWCASE_OFFLINE_',publicDir:false,mode:'showcase',
 define:{'process.env.NODE_ENV':'"production"','import.meta.env.VITE_TEMPLATE_APPS':'"1"','import.meta.env.VITE_DESIGN_PILOT':'"1"',
 'import.meta.env.VITE_SUPABASE_URL':'"https://offline.invalid"','import.meta.env.VITE_SUPABASE_ANON_KEY':'"demo"'},
 resolve:{alias:{'@/pages/Checkout':resolve(root,'showcase/Checkout.tsx'),'@':resolve(root,'src')}},
 plugins:[{
 name:'offline-showcase',enforce:'pre',
 resolveId(id){

   if(id==='offline:photos')return '\0offline:photos'
 },
 load(id){if(id==='\0offline:photos')return 'export default '+JSON.stringify(media)},
 transform(code,id){
   const file=id.replaceAll('\\','/')
   if(!file.includes('/src/'))return
   // Only embedded WebP images, in this build only. Classic normally accepts site URLs.
   if(file.endsWith('/components/Hero.tsx')||file.endsWith('/templates/shared/useHeroSlides.ts'))return code.replace("return u.startsWith('http://')", "return u.startsWith('data:image/webp;base64,') || u.startsWith('http://')")
   if(file.endsWith('/templates/host/useRecipeFonts.ts'))return 'export function useRecipeFonts(){}'
   if(file.endsWith('/templates/TemplateApp.tsx'))code=code.replace('useFonts(kit.fontsHref);','')
   if(file.endsWith('/lib/tenant.ts'))return "export const resolveTenant=()=>({kind:'slug',slug:'ejemplo'})"
   if(file.endsWith('/design/comparisonFrame.ts'))return 'export const comparisonFrame=true'
   if(file.endsWith('/lib/previewMode.ts'))return 'export const isPreviewMode=()=>true'
   if(file.endsWith('/lib/theme.ts'))return code.replace('function loadFonts(config: StoreConfig): void {','function loadFonts(config: StoreConfig): void { return;')
   if(code.includes('BrowserRouter') && code.includes('react-router-dom')){
     return "import {ExampleRouter as BrowserRouter} from '"+resolve(root,'showcase/Router.tsx').replaceAll('\\','/')+"';\n"+
       code.replace(/import\s*\{\s*BrowserRouter,/, 'import {')
   }
 }
 },react()],
 build:{write:false,assetsInlineLimit:2**26,cssCodeSplit:false,lib:{entry:resolve(root,'showcase/main.tsx'),name:'CatalogDemo',formats:['iife']},
 rollupOptions:{output:{inlineDynamicImports:true}}}
})
const files=(Array.isArray(bundle)?bundle[0]:bundle).output
const js=files.find(f=>f.type==='chunk').code.replace(/<\/script/gi,'<\\/script')
const face=(family,file)=>"@font-face{font-family:'"+family+"';font-weight:100 900;src:url(data:font/woff2;base64,"+readFileSync(resolve(file==='hanken'?resolve(root,'showcase'):fonts,file+'.woff2')).toString('base64')+") format('woff2')}"
const embedded=face('Hanken Grotesk','hanken')+face('Jost','jost-latin-wght-normal')+face('Manrope','manrope-latin-wght-normal')
const css=embedded+files.filter(f=>f.fileName.endsWith('.css')).map(f=>f.source).join('\n')
if(!css || !js.includes('Revisar compra simulada') || Object.keys(media).length!==15||Object.keys(manifest).length!==15)throw Error('Paquete incompleto')
const licenses=['Hanken','anton','archivo','barlow-condensed','bodoni-moda','dm-sans','fraunces','ibm-plex-mono','ibm-plex-sans','jost','manrope','newsreader','source-sans-3','space-grotesk','work-sans'].map(f=>readFileSync(resolve(f==='Hanken'?resolve(root,'showcase'):fonts,f+'-LICENSE.txt'),'utf8')).join('\n').replaceAll('<','&lt;')
mkdirSync(dirname(output),{recursive:true})
writeFileSync(output,`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="robots" content="noindex,nofollow"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; connect-src 'none'; base-uri 'none'; form-action 'none'"><meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style></head><body><div id="root"></div><script>${js}</script><pre hidden>${licenses}</pre></body></html>`)
console.log('Offline',js.length,css.length,Object.keys(media).length)
