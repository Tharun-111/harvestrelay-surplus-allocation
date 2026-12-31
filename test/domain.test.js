import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,inspect,seed,options,needRemaining,lotRemaining,DomainError} from '../server/domain.js';
let serial=0;
const exec=(s,action,payload={},id='request-'+(++serial))=>apply(s,{requestId:id,action,payload});
test('initial route sequence prioritizes expiry then slack and respects time/category',()=>{
 const s=seed(),matches=options(s);
 assert.equal(matches[0].lotId,2);assert.equal(matches[0].needId,6);
 for(const r of matches){const l=s.lots.find(x=>x.id===r.lotId),n=s.needs.find(x=>x.id===r.needId);assert.equal(l.type,n.type);assert.ok(r.pickup>=l.ready);assert.ok(r.arrival>=n.opens);assert.ok(r.arrival<=Math.min(l.expiry,n.closes));assert.equal(r.max,Math.min(l.quantity,n.quantity));}
});
test('reserve decreases shared lot and recipient capacity across alternative routes',()=>{
 const s=seed();exec(s,'reserve',{lotId:1,needId:5,quantity:32});
 assert.equal(lotRemaining(s,1),16);assert.equal(needRemaining(s,5),18);
 assert.equal(options(s).find(r=>r.lotId===1&&r.needId===7).max,16);
 assert.equal(options(s).find(r=>r.lotId===3&&r.needId===5).max,18);
});
test('overbooking and incompatibility rejected',()=>{
 const s=seed();exec(s,'reserve',{lotId:1,needId:5,quantity:48});
 assert.throws(()=>exec(s,'reserve',{lotId:1,needId:7,quantity:1}),DomainError);
 assert.throws(()=>exec(s,'reserve',{lotId:2,needId:5,quantity:1}),DomainError);
 assert.throws(()=>exec(s,'reserve',{lotId:999,needId:5,quantity:1}),DomainError);
});
test('cancel releases both capacities and does not record delivery',()=>{
 const s=seed();exec(s,'reserve',{lotId:1,needId:5,quantity:20});exec(s,'cancel',{id:s.transfers[0].id});
 assert.equal(lotRemaining(s,1),48);assert.equal(needRemaining(s,5),50);assert.equal(inspect(s).metrics.delivered,0);
});
test('timed lifecycle requires collection and valid arrival, then preserves spent stocks',()=>{
 const s=seed();exec(s,'reserve',{lotId:2,needId:6,quantity:24});const t=s.transfers[0];
 assert.throws(()=>exec(s,'collect',{id:t.id}),/not started/);
 assert.throws(()=>exec(s,'deliver',{id:t.id}),/collected/);
 exec(s,'advance',{minute:t.pickup});exec(s,'collect',{id:t.id});
 assert.throws(()=>exec(s,'deliver',{id:t.id}),/travel time/);
 exec(s,'advance',{minute:t.arrival});exec(s,'deliver',{id:t.id});
 assert.equal(inspect(s).metrics.delivered,24);assert.equal(lotRemaining(s,2),6);assert.equal(needRemaining(s,6),0);
 assert.throws(()=>exec(s,'cancel',{id:t.id}),/reserved/);
});
test('late uncollected reservation auto-releases; expired inventory is not matched',()=>{
 const s=seed();exec(s,'reserve',{lotId:2,needId:6,quantity:20});
 exec(s,'advance',{minute:576});
 assert.equal(s.transfers[0].status,'cancelled');assert.equal(needRemaining(s,6),24);
 assert.ok(options(s).every(r=>r.lotId!==2));assert.equal(inspect(s).metrics.expiredUnallocated,30);
});
test('collected cargo cannot be restored through cancellation; failed receipt releases only demand',()=>{
 const s=seed();exec(s,'reserve',{lotId:2,needId:6,quantity:20});const t=s.transfers[0];
 exec(s,'advance',{minute:t.pickup});exec(s,'collect',{id:t.id});
 exec(s,'advance',{minute:577});assert.throws(()=>exec(s,'deliver',{id:t.id}),/outside/);assert.throws(()=>exec(s,'cancel',{id:t.id}),/reserved/);
 exec(s,'fail',{id:t.id});assert.equal(lotRemaining(s,2),10);assert.equal(needRemaining(s,6),24);assert.equal(inspect(s).metrics.unsuccessful,20);
});
test('duplicate idempotency key applies once but changed data is rejected',()=>{
 const s=seed(),p={lotId:1,needId:5,quantity:10};
 assert.equal(exec(s,'reserve',p,'request-same'),true);assert.equal(exec(s,'reserve',p,'request-same'),false);
 assert.equal(s.transfers.length,1);assert.throws(()=>exec(s,'reserve',{...p,quantity:11},'request-same'),/already used/);
});
test('valid lot and recipient create new matching route and invalid ranges rejected',()=>{
 const s=seed();exec(s,'lot',{name:'Sample lot',zone:'Central Hub',type:'Chilled',quantity:10,ready:490,expiry:620});
 exec(s,'need',{name:'Sample need',zone:'Central Hub',type:'Chilled',quantity:12,opens:490,closes:630});
 assert.ok(options(s).some(r=>r.lot==='Sample lot'&&r.need==='Sample need'&&r.max===10));
 assert.throws(()=>exec(s,'lot',{name:'Bad',zone:'Central Hub',type:'Chilled',quantity:10,ready:620,expiry:600}),/Cutoff/);
 assert.throws(()=>exec(s,'advance',{minute:100}),/integer/);
});
test('invalid values rejected and audit state is separate from secret request metadata',()=>{
 const s=seed();assert.throws(()=>exec(s,'need',{name:'Bad',zone:'invalid',type:'Chilled',quantity:10,opens:500,closes:600}),/Invalid zone/);
 assert.throws(()=>exec(s,'reserve',{lotId:1,needId:5,quantity:1.5}),/integer/);
 exec(s,'reserve',{lotId:1,needId:5,quantity:5});assert.equal(inspect(s).requests,undefined);assert.equal(inspect(s).audit[0].action,'Reserved');
});
