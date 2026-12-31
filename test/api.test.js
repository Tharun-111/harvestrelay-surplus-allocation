import test from 'node:test';
import assert from 'node:assert/strict';
import {createApp} from '../server/app.js';
import {MemoryStore} from '../server/store.js';
const server=createApp(new MemoryStore()).listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
const base='http://127.0.0.1:'+server.address().port;
test.after(()=>new Promise(r=>server.close(r)));
const call=async(path,token,method='GET',body)=>{
 const res=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(token?{'X-Demo-Session':token}:{})},body:body===undefined?undefined:JSON.stringify(body)});
 return {status:res.status,body:await res.json(),headers:res.headers};
};
const session=async()=>{const r=await call('/api/session',null,'POST',{});assert.equal(r.status,201);return r.body.token;};
const reserve=(token,id,quantity)=>call('/api/commands',token,'POST',{action:'reserve',requestId:id,payload:{lotId:1,needId:5,quantity}});
test('health and cache headers, no unauthenticated state exposure',async()=>{
 assert.deepEqual((await call('/health')).body,{status:'ok',mode:'memory'});
 const r=await call('/api/state');assert.equal(r.status,401);assert.equal(r.headers.get('cache-control'),'no-store');
});
test('new sessions have distinct isolated state; reset only active session',async()=>{
 const a=await session(),b=await session();assert.notEqual(a,b);
 await reserve(a,'request-111',12);assert.equal((await call('/api/state',a)).body.metrics.reserved,12);
 assert.equal((await call('/api/state',b)).body.metrics.reserved,0);
 assert.equal((await call('/api/reset',a,'POST',{})).body.metrics.reserved,0);
});
test('concurrent over-allocation cannot reserve more than remaining stock',async()=>{
 const a=await session();
 const results=await Promise.all([reserve(a,'request-one',40),reserve(a,'request-two',40)]);
 assert.equal(results.filter(x=>x.status===200).length,1);assert.equal((await call('/api/state',a)).body.metrics.reserved,40);
});
test('duplicate API request is idempotent and conflicting request id returns 409',async()=>{
 const a=await session();assert.equal((await reserve(a,'request-repeat',20)).status,200);
 assert.equal((await reserve(a,'request-repeat',20)).status,200);
 assert.equal((await reserve(a,'request-repeat',21)).status,409);
 assert.equal((await call('/api/state',a)).body.metrics.reserved,20);
});
test('bad payload leaves state unchanged; unrecognized endpoint returns 404',async()=>{
 const a=await session();assert.equal((await reserve(a,'request-bad',10000)).status,422);
 assert.equal((await call('/api/state',a)).body.metrics.reserved,0);
 assert.equal((await call('/api/missing',a)).status,404);
});
