import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {createApp} from '../server/app.js';
import {MemoryStore} from '../server/store.js';
import {mkdir} from 'node:fs/promises';
const server=createApp(new MemoryStore()).listen(0,'127.0.0.1');
await new Promise(r=>server.once('listening',r));
let browser;
try{
 const executablePath=process.env.CHROMIUM_PATH;
 browser=await chromium.launch({headless:true,...(executablePath?{executablePath}:{}),args:process.env.CHROMIUM_ARGS?JSON.parse(process.env.CHROMIUM_ARGS):['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1280,height:900}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:'+server.address().port);
 await page.getByRole('heading',{name:'Eligible matches'}).waitFor();
 const first=page.locator('.match-card').first();
 await first.getByRole('button',{name:'Reserve',exact:true}).click();
 await page.locator('.transfer').getByText('Reserved',{exact:true}).waitFor();
 // The sample chilled pickup is 08:20, and arrival is 08:46.
 await page.getByLabel('Advance to').fill('08:20');await page.getByRole('button',{name:'Advance',exact:true}).click();
 await page.getByRole('button',{name:'Record collection'}).click();
 await page.locator('.transfer').getByText('Collected',{exact:true}).waitFor();
 await page.getByLabel('Advance to').fill('08:46');await page.getByRole('button',{name:'Advance',exact:true}).click();
 await page.getByRole('button',{name:'Record delivery'}).click();await page.locator('.transfer').getByText('Delivered',{exact:true}).waitFor();
 assert.match(await page.locator('.metrics').innerText(),/Delivered\s*24/);
 const desktop=page.viewportSize();assert.equal(desktop.width,1280);
 await mkdir('test-results',{recursive:true});await page.screenshot({path:'test-results/desktop.png',fullPage:true});
 await page.setViewportSize({width:375,height:812});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 await page.screenshot({path:'test-results/mobile.png',fullPage:true});
 page.once('dialog',d=>d.accept());await page.getByRole('button',{name:'Reset this demo'}).click();
 await page.getByText('No transfers yet.',{exact:false}).waitFor();assert.deepEqual(errors,[]);
 console.log('PASS: real React dashboard + Express memory API, reserve → advance → collect → advance → deliver, reset, desktop/mobile layout.');
}finally{await browser?.close();await new Promise(r=>server.close(r));}
