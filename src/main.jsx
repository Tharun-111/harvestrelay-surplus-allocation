import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import './style.css';
const ZONES=['North Hub','Central Hub','South Hub'],TYPES=['Shelf-stable','Chilled'];
const fmt=m=>String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');
const asMinute=t=>{const [h,m]=t.split(':').map(Number);return h*60+m;};
const title=t=>t[0].toUpperCase()+t.slice(1);
const SESSION='harvestrelay-demo-v1';
let token=sessionStorage.getItem(SESSION);
async function api(path,method='GET',body){
  const headers={'Content-Type':'application/json'};
  if(token)headers['X-Demo-Session']=token;
  const response=await fetch('/api'+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
  const data=await response.json();
  if(!response.ok)throw Object.assign(new Error(data.error||'Request failed'),{status:response.status});
  return data;
}
async function initialize(){
  if(token){try{return await api('/state');}catch(e){if(e.status!==404&&e.status!==401)throw e;}}
  token=(await api('/session','POST',{})).token;sessionStorage.setItem(SESSION,token);
  return api('/state');
}
function Field({label,children}){return <label className="field"><span>{label}</span>{children}</label>;}
function CreateForm({kind,clock,busy,onCommand,onClose}){
 const isLot=kind==='lot';const [name,setName]=useState(''),[zone,setZone]=useState(ZONES[0]),[type,setType]=useState(TYPES[0]),[qty,setQty]=useState(20);
 const [start,setStart]=useState(fmt(clock)),[end,setEnd]=useState(fmt(Math.min(1439,clock+120)));
 const submit=async e=>{e.preventDefault();const p={name,zone,type,quantity:+qty,[isLot?'ready':'opens']:asMinute(start),[isLot?'expiry':'closes']:asMinute(end)};if(await onCommand(kind,p))onClose();};
 return <form className="form" onSubmit={submit}>
  <h3>{isLot?'Record a fictional lot':'Record a fictional recipient need'}</h3>
  <p>Use sample labels only; never enter real people, addresses or food-safety records.</p>
  <Field label={isLot?'Lot label':'Recipient label'}><input required maxLength="70" value={name} onChange={e=>setName(e.target.value)} placeholder={isLot?'e.g. Sample produce boxes':'e.g. Demo pantry D'}/></Field>
  <div className="form-grid"><Field label="Zone"><select value={zone} onChange={e=>setZone(e.target.value)}>{ZONES.map(x=><option key={x}>{x}</option>)}</select></Field>
   <Field label="Category"><select value={type} onChange={e=>setType(e.target.value)}>{TYPES.map(x=><option key={x}>{x}</option>)}</select></Field>
   <Field label="Portions"><input type="number" required min="1" max="1000" value={qty} onChange={e=>setQty(e.target.value)}/></Field>
   <Field label={isLot?'Ready at':'Accepts from'}><input type="time" required value={start} onChange={e=>setStart(e.target.value)}/></Field>
   <Field label={isLot?'Illustrative cutoff':'Accepts until'}><input type="time" required value={end} onChange={e=>setEnd(e.target.value)}/></Field>
  </div><div className="actions"><button className="btn" disabled={busy}>Save sample</button><button type="button" className="btn secondary" onClick={onClose}>Close</button></div>
 </form>;
}
function MatchCard({route,busy,onReserve}){
 const [quantity,setQuantity]=useState(route.max);
 useEffect(()=>setQuantity(v=>Math.min(+v||1,route.max)),[route.max]);
 return <article className="match-card">
  <div className="match-top"><span className={'pill '+(route.type==='Chilled'?'blue':'green')}>{route.type}</span><span className="slack">{route.slack} min slack</span></div>
  <h3>{route.lot}<span className="arrow">→</span>{route.need}</h3>
  <div className="route-line"><div><small>{route.from}</small><strong>{fmt(route.pickup)}</strong><span>Pickup</span></div><div className="route-dot"><span>{route.duration} min</span><i/></div><div><small>{route.to}</small><strong>{fmt(route.arrival)}</strong><span>Arrival</span></div></div>
  <p className="subdetail">Cutoff {fmt(route.expiry)} · {route.max} available portions</p>
  <form className="reserve" onSubmit={e=>{e.preventDefault();onReserve(route,+quantity);}}>
   <label><span>Portions</span><input aria-label={route.lot+' to '+route.need+' portions'} type="number" min="1" max={route.max} required value={quantity} onChange={e=>setQuantity(e.target.value)}/></label><button className="btn" disabled={busy}>Reserve</button>
  </form>
 </article>;
}
function Register({items,kind,onAdd}){
 const lot=kind==='lot';
 return <section className="panel"><div className="section-head"><div><p className="eyebrow">{lot?'Inventory':'Intake'}</p><h2>{lot?'Surplus lots':'Recipient needs'}</h2></div><button className="btn secondary" onClick={()=>onAdd(kind)}>+ Add sample</button></div>
 <div className="register-list">{items.map(item=><div className="register-row" key={item.id}>
  <div><strong>{item.name}</strong><small>{item.zone} · {item.type}</small><small>{fmt(lot?item.ready:item.opens)}–{fmt(lot?item.expiry:item.closes)}</small></div>
  <div className="quantity"><strong>{item.remaining}<span>/{item.quantity}</span></strong><small>{lot?'unallocated':'unmet'}</small><div className="bar"><i style={{width:Math.round(item.remaining/item.quantity*100)+'%'}}/></div></div>
 </div>)}</div></section>;
}
function Transfers({state,busy,command}){
 const lookup=(a,id)=>a.find(x=>x.id===id)?.name||'Unknown record';
 return <section className="panel"><div className="section-head"><div><p className="eyebrow">Workflow</p><h2>Transfer queue</h2></div><span className="count">{state.transfers.length} records</span></div>
 {!state.transfers.length?<div className="empty">No transfers yet. Reserve an eligible route to begin the handoff simulation.</div>:
 <div className="transfers">{[...state.transfers].reverse().map(t=><article className="transfer" key={t.id}><div><div className="transfer-head"><span className={'pill '+t.status}>{title(t.status)}</span><small>Transfer #{t.id}</small></div><h3>{lookup(state.lots,t.lotId)} → {lookup(state.needs,t.needId)}</h3><p>{t.quantity} portions · Pickup {fmt(t.pickup)} · Arrival {fmt(t.arrival)}</p></div><div className="actions">
 {t.status==='reserved'&&<><button className="btn" disabled={busy||state.clock<t.pickup} onClick={()=>command('collect',{id:t.id})}>Record collection</button><button className="btn secondary" disabled={busy} onClick={()=>command('cancel',{id:t.id})}>Cancel</button></>}
 {t.status==='collected'&&<><button className="btn" disabled={busy||state.clock<t.arrival} onClick={()=>command('deliver',{id:t.id})}>Record delivery</button><button className="btn secondary" disabled={busy} onClick={()=>command('fail',{id:t.id})}>Mark unsuccessful</button></>}
 </div></article>)}</div>}</section>;
}
function App(){
 const [state,setState]=useState(null),[error,setError]=useState(''),[busy,setBusy]=useState(false),[form,setForm]=useState(null),[clock,setClock]=useState('08:00');
 async function load(){setBusy(true);setError('');try{const data=await initialize();setState(data);setClock(fmt(data.clock));}catch(e){setError(e.message);}finally{setBusy(false);}}
 useEffect(()=>{load()},[]);
 async function command(action,payload){
  setBusy(true);setError('');
  try{const result=await api('/commands','POST',{action,payload,requestId:crypto.randomUUID()});setState(result);setClock(fmt(result.clock));return true;}
  catch(e){setError(e.message);return false;}finally{setBusy(false);}
 }
 async function reset(){
  if(!window.confirm('Reset this fictional session and its audit history?'))return;
  setBusy(true);setError('');try{const data=await api('/reset','POST',{});setState(data);setClock(fmt(data.clock));setForm(null);}catch(e){setError(e.message);}finally{setBusy(false);}
 }
 if(!state)return <main><div className="panel opening"><h1>HarvestRelay</h1><p>{busy?'Preparing the sample scenario…':'Could not open the simulation.'}</p>{error&&<p role="alert">{error}</p>}<button className="btn" onClick={load} disabled={busy}>Retry</button></div></main>;
 const m=state.metrics;
 return <>
 <header><div className="header-inner"><div className="brand"><span className="mark" aria-hidden="true">↗</span><div><strong>HarvestRelay</strong><small>SURPLUS ALLOCATION LAB</small></div></div><span className="demo-label"><i/> FICTIONAL DEMO</span></div></header>
 <main>
  <div className="hero"><div><p className="eyebrow">Community logistics · SDG 2 + 12</p><h1>Turn surplus into<br/><em>planned handoffs.</em></h1><p>Explore how cutoff times, intake capacity, travel and category constraints shape food-surplus allocation. All data is fictional.</p></div>
  <div className="clock"><p className="eyebrow">Simulated service day</p><strong className="clock-value">{fmt(state.clock)}</strong><form onSubmit={e=>{e.preventDefault();command('advance',{minute:asMinute(clock)});}}><label className="sr-only" htmlFor="clock">Advance to</label><input id="clock" type="time" required value={clock} onChange={e=>setClock(e.target.value)}/><button className="btn" disabled={busy}>Advance</button></form><button onClick={reset} className="reset" disabled={busy}>Reset this demo</button></div></div>
 <div className="notice"><strong>Simulation only.</strong> No real food donations, safety assessments, dispatch, messaging or recipients. Timings are illustrative assumptions, not handling guidance.</div>
 {error&&<div role="alert" className="error"><strong>Unable to record change:</strong> {error}</div>}
 <section className="metrics" aria-label="Simulation metrics">
  {[['Offered',m.offered,'portions registered'],['Reserved',m.reserved,'portions planned'],['In transit',m.inTransit,'portions collected'],['Delivered',m.delivered,'portions simulated'],['Expired',m.expiredUnallocated,'unallocated portions']].map(([label,value,detail])=><div className="metric" key={label}><small>{label}</small><strong>{value}</strong><span>{detail}</span></div>)}
 </section>
 <section className="panel matching"><div className="section-head"><div><p className="eyebrow">Recommended sequence</p><h2>Eligible matches</h2><p>Earliest cutoff first, then least schedule slack and shortest estimated route. Alternatives share capacity; reserving one recalculates the others.</p></div><span className="count">{state.options.length} matches</span></div>
 {state.options.length?<div className="match-grid">{state.options.map(route=><MatchCard key={route.lotId+'-'+route.needId} route={route} busy={busy} onReserve={(r,quantity)=>command('reserve',{lotId:r.lotId,needId:r.needId,quantity})}/>)}</div>:<div className="empty">No compatible routes at the simulated time. Add sample lots or needs, or reset the scenario.</div>}</section>
 {form&&<CreateForm kind={form} clock={state.clock} busy={busy} onCommand={command} onClose={()=>setForm(null)}/>}
 <div className="registers"><Register items={state.lots} kind="lot" onAdd={setForm}/><Register items={state.needs} kind="need" onAdd={setForm}/></div>
 <Transfers state={state} busy={busy} command={command}/>
 <section className="panel"><div className="section-head"><div><p className="eyebrow">Traceability</p><h2>Activity log</h2></div><span className="count">{state.audit.length} events</span></div>
 {!state.audit.length?<div className="empty">Changes to the simulation appear here.</div>:<ol className="audit">{state.audit.map(a=><li key={a.id}><time>{fmt(a.at)}</time><div><strong>{a.action}</strong><small>{a.detail}</small></div></li>)}</ol>}
 <p className="footnote">Unsuccessful collections: {m.unsuccessful} portions. These do not return to available lot inventory.</p></section>
 </main><footer>HarvestRelay · Fictional single-day coordination prototype · Not an operational or food-safety system</footer>
 </>;
}
createRoot(document.getElementById('root')).render(<App/>);
