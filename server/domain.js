// All times are minute of a fictional local service day, not actual food-safety guidance.
export const ZONES = ['North Hub','Central Hub','South Hub'];
export const TYPES = ['Shelf-stable','Chilled'];
const travel = [[8,18,31],[18,8,19],[31,19,8]];
const integer = (value, name, min, max) => {
  if (!Number.isInteger(value) || value < min || value > max) throw new DomainError(name + ' must be an integer from '+min+' to '+max);
  return value;
};
const label = (value,name) => {
  if (typeof value !== 'string'||!value.trim()||value.trim().length>70) throw new DomainError(name+' must contain 1–70 characters');
  return value.trim();
};
const choice = (value, options, name) => { if (!options.includes(value)) throw new DomainError('Invalid '+name); return value; };
export class DomainError extends Error {constructor(message,status=422){super(message);this.status=status;}}
const requireValue=(v,msg,status=409)=>{if(!v)throw new DomainError(msg,status);return v;};
const get = (a,id) => requireValue(a.find(x=>x.id===id),'Record not found',404);
function audit(s, action, detail) {
  s.audit.unshift({id:s.next++,at:s.clock,action,detail});
  s.audit = s.audit.slice(0,200);
}
export function seed(){
  return {clock:480,next:8,lots:[
    {id:1,name:'Orchard crates',zone:'North Hub',type:'Shelf-stable',quantity:48,ready:490,expiry:620},
    {id:2,name:'Mock chilled meals',zone:'Central Hub',type:'Chilled',quantity:30,ready:500,expiry:575},
    {id:3,name:'Pantry grain packs',zone:'South Hub',type:'Shelf-stable',quantity:65,ready:485,expiry:900},
    {id:4,name:'Afternoon fruit boxes',zone:'South Hub',type:'Shelf-stable',quantity:35,ready:615,expiry:840}
  ],needs:[
    {id:5,name:'Community kitchen A',zone:'Central Hub',type:'Shelf-stable',quantity:50,opens:510,closes:720},
    {id:6,name:'Community kitchen B',zone:'North Hub',type:'Chilled',quantity:24,opens:510,closes:600},
    {id:7,name:'Community pantry C',zone:'South Hub',type:'Shelf-stable',quantity:70,opens:540,closes:960}
  ],transfers:[],audit:[],requests:[]};
}
const activeLot = t => ['reserved','collected','delivered','failed'].includes(t.status);
const activeNeed = t => ['reserved','collected','delivered'].includes(t.status);
export function lotRemaining(s,id){return get(s.lots,id).quantity-s.transfers.filter(t=>t.lotId===id&&activeLot(t)).reduce((a,t)=>a+t.quantity,0);}
export function needRemaining(s,id){return get(s.needs,id).quantity-s.transfers.filter(t=>t.needId===id&&activeNeed(t)).reduce((a,t)=>a+t.quantity,0);}
function route(s,l,n){
  if(l.type!==n.type)return null;
  const duration=travel[ZONES.indexOf(l.zone)][ZONES.indexOf(n.zone)]+8; // illustrative travel + handling
  const pickup=Math.max(s.clock,l.ready,n.opens-duration);
  const arrival=pickup+duration;
  const lastArrival=Math.min(l.expiry,n.closes);
  const max=Math.min(lotRemaining(s,l.id),needRemaining(s,n.id));
  if(arrival>lastArrival||max<=0)return null;
  return {lotId:l.id,needId:n.id,lot:l.name,need:n.name,from:l.zone,to:n.zone,type:l.type,expiry:l.expiry,pickup,arrival,duration,slack:lastArrival-arrival,max};
}
export function options(s){
  const matches=[];
  for(const l of s.lots)for(const n of s.needs){const r=route(s,l,n);if(r)matches.push(r);}
  return matches.sort((a,b)=>a.expiry-b.expiry||a.slack-b.slack||a.duration-b.duration||a.lotId-b.lotId||a.needId-b.needId);
}
export function inspect(s){
  const total = status => s.transfers.filter(t=>t.status===status).reduce((a,t)=>a+t.quantity,0);
  return {...s,requests:undefined,lots:s.lots.map(l=>({...l,remaining:lotRemaining(s,l.id)})),needs:s.needs.map(n=>({...n,remaining:needRemaining(s,n.id)})),options:options(s),metrics:{
    offered:s.lots.reduce((a,l)=>a+l.quantity,0),
    requested:s.needs.reduce((a,n)=>a+n.quantity,0),
    delivered:total('delivered'),inTransit:total('collected'),reserved:total('reserved'),
    expiredUnallocated:s.lots.filter(l=>l.expiry<s.clock).reduce((a,l)=>a+lotRemaining(s,l.id),0),
    unsuccessful:total('failed')
  }};
}
export function apply(s,command){
  if (!command || typeof command !== 'object') throw new DomainError('Command must be an object');
  const q = typeof command.requestId==='string' && /^[A-Za-z0-9_-]{8,80}$/.test(command.requestId) ? command.requestId : null;
  if(!q)throw new DomainError('A valid requestId is required');
  const existing=s.requests.find(x=>x.id===q);
  const fingerprint=JSON.stringify(command);
  if(existing){requireValue(existing.fingerprint===fingerprint,'Request identifier was already used');return false;}
  requireValue(s.requests.length<1500,'Demo command limit reached; reset the session',429);
  const {action,payload:p={}}=command;
  if(!p||typeof p!=='object'||Array.isArray(p))throw new DomainError('Payload must be an object');
  if(action==='lot'){
    requireValue(s.lots.length<100,'Demo lot limit reached');
    const l={id:s.next++,name:label(p.name,'Lot name'),zone:choice(p.zone,ZONES,'zone'),type:choice(p.type,TYPES,'category'),quantity:integer(p.quantity,'Portions',1,1000),ready:integer(p.ready,'Ready minute',s.clock,1439),expiry:integer(p.expiry,'Cutoff minute',s.clock,1439)};
    requireValue(l.expiry>l.ready,'Cutoff must be later than ready time',422);s.lots.push(l);audit(s,'Lot recorded',l.name);
  } else if(action==='need'){
    requireValue(s.needs.length<100,'Demo need limit reached');
    const n={id:s.next++,name:label(p.name,'Recipient label'),zone:choice(p.zone,ZONES,'zone'),type:choice(p.type,TYPES,'category'),quantity:integer(p.quantity,'Portions',1,1000),opens:integer(p.opens,'Opens minute',s.clock,1439),closes:integer(p.closes,'Closes minute',s.clock,1439)};
    requireValue(n.closes>n.opens,'Closes must be after opening',422);s.needs.push(n);audit(s,'Need recorded',n.name);
  } else if(action==='reserve'){
    requireValue(s.transfers.length<250,'Demo transfer limit reached');
    const l=get(s.lots,p.lotId),n=get(s.needs,p.needId);
    const r=requireValue(route(s,l,n),'No eligible route remains');
    const quantity=integer(p.quantity,'Portions',1,r.max);
    const t={id:s.next++,lotId:l.id,needId:n.id,quantity,status:'reserved',...{pickup:r.pickup,arrival:r.arrival,duration:r.duration}};
    s.transfers.push(t); audit(s,'Reserved',quantity+' portions · '+l.name+' → '+n.name);
  } else if(action==='advance'){
    const minute=integer(p.minute,'Clock',s.clock,1439);
    s.clock=minute;
    // Missed pickup slots are released only when there is no feasible later pickup.
    for(const t of s.transfers.filter(t=>t.status==='reserved')){
      const l=get(s.lots,t.lotId),n=get(s.needs,t.needId);
      if(minute+t.duration>Math.min(l.expiry,n.closes)){t.status='cancelled';audit(s,'Reservation expired','Transfer #'+t.id+' capacity released');}
    }
    audit(s,'Simulation time advanced',String(minute));
  } else if(['collect','deliver','cancel','fail'].includes(action)){
    const t=get(s.transfers,p.id),l=get(s.lots,t.lotId),n=get(s.needs,t.needId);
    if(action==='collect'){
      requireValue(t.status==='reserved','Only a reserved transfer can be collected');
      requireValue(s.clock>=t.pickup,'Pickup window has not started');
      const arrival=s.clock+t.duration;
      requireValue(arrival<=Math.min(l.expiry,n.closes),'Too late to complete this simulated route');
      t.status='collected'; t.collectedAt=s.clock;t.arrival=arrival;
    } else if(action==='deliver'){
      requireValue(t.status==='collected','Only a collected transfer can be delivered');
      requireValue(s.clock>=t.arrival,'Planned travel time has not elapsed');
      requireValue(s.clock>=n.opens&&s.clock<=Math.min(l.expiry,n.closes),'Arrival is outside the modeled intake/cutoff interval; mark unsuccessful');
      t.status='delivered';t.deliveredAt=s.clock;
    } else if(action==='cancel'){
      requireValue(t.status==='reserved','Only a reserved transfer can be cancelled');t.status='cancelled';
    } else{
      requireValue(t.status==='collected','Only collected transfer can be marked unsuccessful');t.status='failed';
    }
    audit(s,action[0].toUpperCase()+action.slice(1),'Transfer #'+t.id+' · '+t.quantity+' portions');
  } else throw new DomainError('Unknown action',400);
  s.requests.push({id:q,fingerprint});return true;
}
