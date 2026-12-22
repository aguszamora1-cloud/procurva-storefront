import App from '@/App'
import {mountType} from '@/design/typeRuntime'
import {profiles} from '@/design/profiles'
import type {Root} from 'react-dom/client'
export function mount(root:Root,templateRef:any){
  let cleanup:(()=>void)|undefined
  function choose(id:string){
    const choice=profiles.find(p=>p.id===id)
    cleanup?.()
    if(choice) cleanup=mountType({templateRef,typePreference:{schema:1,mode:'preset',preset:id}} as any)
  }
  addEventListener('message',e=>{if(e.source===parent&&e.data?.type==='pc-example'&&e.data.action==='font')choose(e.data.value)})
  root.render(<App/>)
}