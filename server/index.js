import {openStore} from './store.js';
import {createApp} from './app.js';
const {store,mode,close}=await openStore(process.env.MONGODB_URI);
const server=createApp(store,mode).listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('HarvestRelay listening ('+mode+')'));
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>server.close(async()=>{await close();process.exit(0);}));
