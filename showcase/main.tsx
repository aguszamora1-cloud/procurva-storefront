import { createRoot } from 'react-dom/client'
import data from './catalog.json'
import photos from 'offline:photos'
import '@/styles/globals.css'
import '@/styles/modals.css'

// The sandbox denies cookies and device storage. Store only ephemeral UI state.
function volatile(){
  const map = new Map<string,string>()
  return {get length(){return map.size},getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>map.set(k,String(v)),
    removeItem:(k:string)=>map.delete(k),clear:()=>map.clear(),key:(n:number)=>Array.from(map.keys())[n]??null}
}
for(const k of ['sessionStorage','localStorage'])Object.defineProperty(window,k,{value:volatile()})
const query=new URLSearchParams(location.search)
const selected=query.get('recipe')
const recipe=selected==='galeria'?{id:'galeria',version:1}:selected==='mostrador-v2'?{id:'mostrador',version:2}:null
const c=JSON.parse(JSON.stringify(data),(_key,v)=>typeof v==='string'&&Object.hasOwn(photos,v)?photos[v]:v)
c.store.settings.template=recipe
c.store.settings.banner_url=c.banners[0].image_url
c.store.settings.banner_url_mobile=c.banners[0].image_url_mobile
const tables:Record<string,unknown>={
  storefront_design_galeria:false,
  get_storefront_by_slug:c.store,catalog_category_order:c.categories,catalog_banners:c.banners,
  ecommerce_combos:c.combos,ecommerce_promotions:c.promotions,category_volume_tiers:c.tiers,
  get_company_colors:c.get_company_colors,get_home_section_pins:c.get_home_section_pins,
  get_catalog_shipping_methods:c.methods,catalog_cart_stock_shortfalls:[],tryon_available:false,
}
window.fetch=async(input,init)=>{
  const req=new Request(input,init),u=new URL(req.url),target=u.pathname.split('/').at(-1)!
  if (u.origin!=='https://offline.invalid' || !u.pathname.startsWith('/rest/v1/') ||
      !(req.method==='GET'||req.method==='HEAD'||req.method==='POST' && u.pathname.includes('/rpc/') && Object.hasOwn(tables,target)))
    return new Response('{}',{status:403})
  const get=(k:string)=>u.searchParams.get(k)||''
  const matches=(id:string,cond:string)=>!cond || (cond.startsWith('neq.')?cond.slice(4)!==id:cond.includes(id))
  let out:any=Object.hasOwn(tables,target)?tables[target]:[]
  // Only the embedded retail fixture can satisfy the recipe guard. Never forward a request.
  if(target==='storefront_design_galeria' && req.method==='POST'){
    const args=await req.json().catch(()=>null)
    out=recipe?.id==='galeria' && c.store.slug==='ejemplo' &&
      args?.p_company_id===c.store.company_id && args?.p_store_key==='retail' && c.store.store_key==='retail'
  }
  if(target==='products')out=c.products.filter((p:any)=>matches(p.id,get('id'))&&(!get('categories')||p.categories.some((x:string)=>get('categories').includes(x))))
  if(target==='product_variants')out=c.products.filter((p:any)=>matches(p.id,get('product_id'))).flatMap((p:any)=>p.product_variants)
  const total=out.length??1
  if(Array.isArray(out)){
    const start=Number(get('offset'))||0
    out=out.slice(start,start+(Number(get('limit'))||total))
    if(req.headers.get('accept')?.includes('pgrst.object'))out=out[0]??null
  }
  return Response.json(out,{headers:{'content-range':'0-'+Math.max(0,total-1)+'/'+total}})
}
// The example runs without allow-forms. Only forward Galería's search
// to its existing React handler. Never trigger a native submission.
document.addEventListener('click', event => {
  const button = event.target instanceof Element && event.target.closest('button')
  if (!(button instanceof HTMLButtonElement) || button.type !== 'submit') return
  const form = button.form
  if (!form?.matches('form.ga-search') || !form.querySelector('input[type="search"][name="q"]')) return
  event.preventDefault()
  form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
}, true)
document.addEventListener('submit',e=>e.preventDefault(),true)
document.addEventListener('click',e=>{
 const a=e.target instanceof Element && e.target.closest('a')
 if(a){e.preventDefault();if(a.origin!==location.origin||a.target==='_blank')e.stopImmediatePropagation()
 else dispatchEvent(new CustomEvent('demo-route',{detail:a.pathname}))}
},true)
// The ERP never sends store documents, credentials or a real cart to this origin.
function start(e: MessageEvent) {
  if (parent===window || e.source!==parent || e.data?.type!=='pc-example' || e.data.action!=='start') return
  const local=location.hostname==='127.0.0.1' || location.hostname==='localhost'
  if(e.origin!=='https://procurva.app' && !(local && /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(e.origin))) return
  if(recipe?.id==='galeria' && e.data.value!=='galeria') return
  removeEventListener('message',start)
  void import('./mount').then(({mount})=>mount(createRoot(document.getElementById('root')!),recipe))
}
addEventListener('message',start)
