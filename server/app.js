import express from 'express';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {DomainError} from './domain.js';
export function createApp(store,mode='memory'){
  const app=express();
  app.disable('x-powered-by');
  app.use(express.json({limit:'32kb'}));
  app.use((req,res,next)=>{res.set({'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY'});if(req.path.startsWith('/api'))res.set('Cache-Control','no-store');next();});
  app.get('/health',(_,res)=>res.json({status:'ok',mode}));
  app.post('/api/session',async(_,res)=>res.status(201).json({token:await store.create()}));
  const id=req=>req.get('x-demo-session');
  app.get('/api/state',async(req,res)=>res.json(await store.read(id(req))));
  app.post('/api/commands',async(req,res)=>res.json(await store.command(id(req),req.body)));
  app.post('/api/reset',async(req,res)=>res.json(await store.reset(id(req))));
  app.use('/api',(_,res)=>res.status(404).json({error:'Endpoint not found'}));
  const dist=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../dist');
  app.use(express.static(dist));
  app.get('/',(_,res)=>res.sendFile(path.join(dist,'index.html')));
  app.use((err,_,res,next)=>{
    if(res.headersSent)return next(err);
    if(err instanceof DomainError)return res.status(err.status).json({error:err.message});
    if(err.type==='entity.parse.failed')return res.status(400).json({error:'Invalid JSON'});
    if(err.type==='entity.too.large')return res.status(413).json({error:'Request too large'});
    console.error(err.name);
    res.status(500).json({error:'Server error; please retry'});
  });
  return app;
}
