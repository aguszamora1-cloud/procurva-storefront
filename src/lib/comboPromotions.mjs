// COMBO-1: motor experimental, no conectado a ventas ni a base de datos.
// Importes enteros en centavos; porcentaje en puntos básicos (20% = 2000).
// Cada resultado conserva unidades concretas y descuentos para auditoría/devoluciones.
// Una regla por cálculo; vigencia, canal, moneda, conflictos, precios autorizados
// y permisos deben ser validados por la integración. No confiar en datos del cliente.
export function calculateCombo(lines, rule) {
  const invalid = (reason) => ({status:'invalid', reason, combos:[], missing:[], savings:0});
  const safe = Number.isSafeInteger;
  const str = (v) => typeof v === 'string' && v.length > 0 && v.length <= 256;
  const cmp = (a,b) => a < b ? -1 : a > b ? 1 : 0;
  if (!Array.isArray(lines) || lines.length > 500 || !rule || !Array.isArray(rule.groups) || rule.groups.length < 2 || rule.groups.length > 12) return invalid('shape');
  const groups = rule.groups;
  const ids = new Set();
  let unitsPerCombo = 0;
  for (const g of groups) {
    if (!g || !str(g.id) || ids.has(g.id) || !safe(g.qty) || g.qty < 1 || g.qty > 30 || !Array.isArray(g.items) || !g.items.length || g.items.length > 500 || !g.items.every(i => i && ['product','category','product_color'].includes(i.type) && str(i.id) && (i.type !== 'product_color' || str(i.color)))) return invalid('group');
    ids.add(g.id); unitsPerCombo += g.qty;
  }
  if (unitsPerCombo > 60) return invalid('group_size');
  const b = rule.benefit;
  if (!b || !['price','percent','amount'].includes(b.type) || !safe(b.value) || b.value < 0 || (b.type === 'percent' && (b.value < 1 || b.value > 10000)) || (b.type === 'amount' && b.value < 1) || !b.target || !['all','cheapest','group'].includes(b.target.type) || (b.type === 'price' && b.target.type !== 'all') || (b.target.type === 'group' && !ids.has(b.target.groupId))) return invalid('benefit');
  const keys = new Set();
  let qty = 0, subtotal = 0;
  for (const l of lines) {
    if (!l || !str(l.key) || keys.has(l.key) || !str(l.productId) || !Array.isArray(l.categories) || !l.categories.every(str) || !safe(l.qty) || l.qty < 1 || !safe(l.unitPrice) || l.unitPrice < 0 || (l.color != null && typeof l.color !== 'string') || (l.priceEdited != null && typeof l.priceEdited !== 'boolean')) return invalid('line');
    keys.add(l.key); qty += l.qty; subtotal += l.unitPrice * l.qty;
    if (qty > 2000 || !safe(subtotal)) return invalid('cart_size');
  }
  const norm = s => s.trim().toLowerCase();
  const matches = (l,g) => g.items.some(i => i.type === 'category' ? l.categories.includes(i.id) : i.id === l.productId && (i.type !== 'product_color' || (typeof l.color === 'string' && norm(l.color) === norm(i.color))));
  // Stable priority: higher list price, then line key; never depend on cart order.
  // This maximizes complete sets, NOT the total discount across competing campaigns.
  const eligible = lines.filter(l => !l.priceEdited && l.unitPrice > 0 && groups.some(g => matches(l,g))).slice().sort((a,b) => b.unitPrice-a.unitPrice || cmp(a.key,b.key));
  const N = eligible.length, G = groups.length;
  // Capacitated bipartite matching. A unit can flow into exactly one requirement.
  function allocate(k, capacities) {
    const source=0, firstLine=1, firstGroup=1+N, sink=1+N+G;
    const graph=Array.from({length:sink+1},()=>[]);
    const edge=(from,to,cap)=>{const e={to,cap,rev:graph[to].length};graph[from].push(e);graph[to].push({to:from,cap:0,rev:graph[from].length-1});return e;};
    const refs=eligible.map((l,i)=>{
      edge(source,firstLine+i,capacities[i]);
      return groups.map((g,j)=>matches(l,g)?edge(firstLine+i,firstGroup+j,capacities[i]):null);
    });
    const ends=groups.map((g,j)=>edge(firstGroup+j,sink,g.qty*k));
    let flow=0;
    for (;;) {
      const prev=Array(graph.length).fill(null), queue=[source];
      prev[source]=[-1,-1];
      for(let h=0;h<queue.length && !prev[sink];h++){
        const u=queue[h];
        for(let i=0;i<graph[u].length;i++){
          const e=graph[u][i];
          if(e.cap>0&&!prev[e.to]){prev[e.to]=[u,i];queue.push(e.to);if(e.to===sink)break;}
        }
      }
      if(!prev[sink])break;
      let d=Infinity;
      for(let v=sink;v!==source;){const [u,i]=prev[v];d=Math.min(d,graph[u][i].cap);v=u;}
      for(let v=sink;v!==source;){const [u,i]=prev[v],e=graph[u][i];e.cap-=d;graph[v][e.rev].cap+=d;v=u;}
      flow+=d;
    }
    return {flow, missing:ends.map(e=>e.cap), counts:refs.map(row=>row.map(e=>e?graph[e.to][e.rev].cap:0))};
  }
  const capacities=eligible.map(l=>l.qty);
  let lo=0,hi=Math.floor(capacities.reduce((a,v)=>a+v,0)/unitsPerCombo);
  while(lo<hi){const mid=Math.ceil((lo+hi)/2);if(allocate(mid,capacities).flow===mid*unitsPerCombo)lo=mid;else hi=mid-1;}
  const count=lo;
  const assigned=allocate(count,capacities).counts;
  const remain=capacities.map((v,i)=>v-assigned[i].reduce((a,x)=>a+x,0));
  const combos=[];
  let savings=0;
  for(let index=0;index<count;index++){
    const units=[];
    for(let j=0;j<G;j++){
      let needed=groups[j].qty;
      for(let i=0;i<N&&needed;i++){
        const take=Math.min(needed,assigned[i][j]);
        for(let u=0;u<take;u++)units.push({lineKey:eligible[i].key,groupId:groups[j].id,unitOriginal:eligible[i].unitPrice,discount:0});
        assigned[i][j]-=take;needed-=take;
      }
    }
    const original=units.reduce((a,u)=>a+u.unitOriginal,0);
    let targets=units;
    if(b.target.type==='group')targets=units.filter(u=>u.groupId===b.target.groupId);
    if(b.target.type==='cheapest')targets=[units.slice().sort((a,c)=>a.unitOriginal-c.unitOriginal||cmp(a.lineKey,c.lineKey)||cmp(a.groupId,c.groupId))[0]];
    const base=targets.reduce((a,u)=>a+u.unitOriginal,0);
    let discount=b.type==='price'?Math.max(0,original-b.value):b.type==='amount'?Math.min(base,b.value):Number((BigInt(base)*BigInt(b.value)+5000n)/10000n);
    discount=Math.min(base,discount);
    // Preserve every cent: proportional largest-remainder allocation, tie by order.
    if(discount>0){
      const shares=targets.map((u,i)=>{const p=BigInt(discount)*BigInt(u.unitOriginal);u.discount=Number(p/BigInt(base));return {u,i,rem:p%BigInt(base)};});
      let rest=discount-targets.reduce((a,u)=>a+u.discount,0);
      shares.sort((a,c)=>a.rem===c.rem?a.i-c.i:a.rem>c.rem?-1:1);
      for(let i=0;i<rest;i++)shares[i].u.discount++;
      combos.push({index,original,discount,total:original-discount,units:units.map(u=>({...u,unitFinal:u.unitOriginal-u.discount}))});
      savings+=discount;
    }
  }
  // Missing for one additional set. Only suggest if at least one eligible unit
  // remains; hide empty-cart nudges. Do not invent a price for an unknown item.
  const partial=allocate(1,remain);
  const missing=partial.flow>0&&partial.flow<unitsPerCombo?groups.map((g,i)=>({groupId:g.id,qty:partial.missing[i]})).filter(g=>g.qty>0):[];
  return {status:'ok',combos,missing,savings};
}
