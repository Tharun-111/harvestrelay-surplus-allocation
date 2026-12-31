import {randomUUID} from 'node:crypto';
import {MongoClient} from 'mongodb';
import {seed,apply,DomainError,inspect} from './domain.js';
const TTL=1000*60*60*24;
const token=()=>randomUUID();
const validate=t=>{if(typeof t!=='string'||!/^[a-f0-9-]{36}$/.test(t))throw new DomainError('Start a demo session first',401);};
export class MemoryStore{
  sessions=new Map();
  async create(){
    const now=Date.now();
    for(const [id,s] of this.sessions)if(s.expires<now)this.sessions.delete(id);
    if(this.sessions.size>=500)throw new DomainError('Demo capacity reached; try later',429);
    const id=token();this.sessions.set(id,{state:seed(),expires:now+TTL});return id;
  }
  lookup(id){validate(id);const doc=this.sessions.get(id);if(!doc||doc.expires<Date.now())throw new DomainError('Demo session expired; reset it',404);return doc;}
  async read(id){return inspect(this.lookup(id).state);}
  async command(id,cmd){
    const doc=this.lookup(id);
    const draft=structuredClone(doc.state);
    if(apply(draft,cmd))doc.state=draft;
    return inspect(doc.state);
  }
  async reset(id){this.lookup(id).state=seed();return this.read(id);}
}
export class MongoStore{
  constructor(collection){this.collection=collection;}
  async create(){
    const id=token();await this.collection.insertOne({_id:id,revision:0,state:seed(),expiresAt:new Date(Date.now()+TTL)});return id;
  }
  async doc(id){validate(id);const doc=await this.collection.findOne({_id:id,expiresAt:{$gt:new Date()}});if(!doc)throw new DomainError('Demo session expired; reset it',404);return doc;}
  async read(id){return inspect((await this.doc(id)).state);}
  async mutate(id,fn){
    for(let attempt=0;attempt<8;attempt++){
      const d=await this.doc(id),state=structuredClone(d.state);
      if(!fn(state)) return inspect(state);
      const result=await this.collection.updateOne({_id:id,revision:d.revision,expiresAt:{$gt:new Date()}},{$set:{state},$inc:{revision:1}});
      if(result.modifiedCount===1)return inspect(state);
    }throw new DomainError('Concurrent updates: retry',409);
  }
  async command(id,cmd){return this.mutate(id,s=>apply(s,cmd));}
  async reset(id){return this.mutate(id,s=>{Object.assign(s,seed());return true;});}
}
export async function openStore(uri){
  if(!uri)return {store:new MemoryStore(),mode:'memory',close:async()=>{}};
  const client=new MongoClient(uri);await client.connect();
  const coll=client.db().collection('harvestrelay_sessions');
  await coll.createIndex({expiresAt:1},{expireAfterSeconds:0});
  return {store:new MongoStore(coll),mode:'mongo',close:()=>client.close()};
}
