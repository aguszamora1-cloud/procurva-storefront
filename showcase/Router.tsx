import React,{useEffect} from 'react'
import {MemoryRouter,useLocation,useNavigate} from 'react-router-dom'
import {useCart} from '@/context/CartContext'
function Bridge(){
 const {close}=useCart()
 const nav=useNavigate(),{pathname}=useLocation()
 useEffect(()=>{close();window.scrollTo(0,0)},[pathname])
 useEffect(()=>{
   const go=(s:unknown)=>{if(typeof s==='string'&&/^\/(?:productos|categorias|carrito|checkout|(?:categoria|producto|combo)\/[\w%.-]+)?$/.test(s)&&s!==pathname)nav(s)}
   const route=(e:Event)=>go((e as CustomEvent).detail)
   const message=(e:MessageEvent)=>{
     if(e.source!==parent||e.data?.type!=='pc-example')return
     if(e.data.action==='path')go(e.data.value)
     if(e.data.action==='scroll' && Number.isFinite(e.data.value))scrollTo(0,max()*Math.min(1,Math.max(0,e.data.value)))
   }
   const max=()=>Math.max(0,document.documentElement.scrollHeight-innerHeight)
   let last=0
   const wheel=()=>{last=performance.now()}
   const scroll=()=>{if(last&&performance.now()-last<500)parent.postMessage({type:'pc-example',action:'scroll',value:scrollY/Math.max(1,max())},'*')}
   addEventListener('wheel',wheel);addEventListener('touchmove',wheel)
   addEventListener('scroll',scroll);addEventListener('message',message);addEventListener('demo-route',route)
   parent.postMessage({type:'pc-example',action:'path',value:pathname},'*')
   return ()=>{removeEventListener('scroll',scroll);removeEventListener('wheel',wheel);removeEventListener('touchmove',wheel);removeEventListener('message',message);removeEventListener('demo-route',route)}
 },[nav,pathname])
 return null
}
export function ExampleRouter({children}:{children:React.ReactNode}){
 return <MemoryRouter><Bridge/>{children}</MemoryRouter>
}