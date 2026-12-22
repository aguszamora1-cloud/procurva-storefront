import {useState} from 'react'
import {useCart} from '@/context/CartContext'
import { Link } from 'react-router-dom'
export function Checkout(){
 const [review,confirm]=useState(false)
 const {items}=useCart()
 return <section style={{maxWidth:580,margin:'4vh auto',padding:24,display:'grid',gap:20}}>
 <p>Ejemplo · No se envían pedidos ni se procesan pagos.</p>
 <h1 style={{fontSize:26}}>{review?'Revisión de la compra':'Entrega y pago'}</h1>
 {items.map((p,i)=><div key={i}>{p.qty} × {p.name} · {p.color} {p.size}</div>)}
 {!items.length ? <Link to="/productos">Elegí prendas para probar el carrito</Link> :
 <><fieldset disabled={review}><legend>Entrega</legend><label><input type="radio" name="envio" defaultChecked/> Retiro en el local</label><br/><label><input type="radio" name="envio"/> Envío a domicilio</label></fieldset>
 <fieldset disabled={review}><legend>Pago</legend><label><input type="radio" name="pago" defaultChecked/> Transferencia</label><br/><label><input type="radio" name="pago"/> Tarjeta</label></fieldset>
 <button style={{background:'#50242a',padding:14,color:'white'}} onClick={()=>confirm(!review)}>{review?'Modificar opciones':'Revisar compra simulada'}</button></>}
 <Link to="/carrito">Volver al carrito</Link></section>
}