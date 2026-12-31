import test from 'node:test';
import assert from 'node:assert/strict';
import {openStore} from '../server/store.js';
test('optional real Mongo CAS prevents concurrent over-allocation and isolates sessions',{skip:!process.env.TEST_MONGODB_URI},async()=>{
 const {store,close}=await openStore(process.env.TEST_MONGODB_URI);
 try{
  const a=await store.create(),b=await store.create();
  const run=id=>store.command(a,{action:'reserve',requestId:id,payload:{lotId:1,needId:5,quantity:40}});
  const result=await Promise.allSettled([run('mongo-first'),run('mongo-second')]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);assert.equal((await store.read(a)).metrics.reserved,40);assert.equal((await store.read(b)).metrics.reserved,0);
 }finally{await close();}
});
