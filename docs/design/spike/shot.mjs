import {spawn} from 'node:child_process';import fs from 'node:fs';import http from 'node:http';import path from 'node:path';
const mt={'.html':'text/html','.js':'text/javascript','.png':'image/png'};const root=process.cwd();
const srv=http.createServer((q,a)=>{const f=path.join(root,new URL(q.url,'http://x').pathname);fs.readFile(f,(e,b)=>{a.writeHead(e?404:200,{'content-type':mt[path.extname(f)]||'application/octet-stream'});a.end(b)})}).listen(8911,'127.0.0.1');
const c=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless=new','--remote-debugging-port=9377','--user-data-dir='+root+'/prof','--enable-unsafe-webgpu','--window-size=1280,720','--no-first-run','about:blank'],{stdio:'ignore'});
const zz=ms=>new Promise(r=>setTimeout(r,ms));let ts;for(let i=0;i<40;i++){await zz(250);try{ts=await(await fetch('http://127.0.0.1:9377/json')).json();if(ts.length)break}catch{}}
const ws=new WebSocket(ts.find(t=>t.type=='page').webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);let id=0;const w={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id)w[d.id]?.(d.result);else if(d.method=='Runtime.exceptionThrown'||(d.method=='Runtime.consoleAPICalled'&&d.params.type!='log'))console.log(JSON.stringify(d.params).slice(0,400))};
const s=(method,params={})=>new Promise(r=>{w[++id]=r;ws.send(JSON.stringify({id,method,params}))});await s('Runtime.enable');await s('Page.enable');await s('Emulation.setDeviceMetricsOverride',{width:1280,height:720,deviceScaleFactor:1,mobile:false});
for(const[q,o]of process.argv.slice(2).map(a=>a.split('='))){await s('Page.navigate',{url:'http://127.0.0.1:8911/scene.html?'+q});let t='';for(let i=0;i<80;i++){await zz(250);t=(await s('Runtime.evaluate',{expression:'document.title'})).result.value;if(/^(\{|ERR)/.test(t))break}
console.log(q,t);const p=await s('Page.captureScreenshot',{format:'png'});fs.writeFileSync(o+'.png',Buffer.from(p.data,'base64'))}
c.kill();srv.close();process.exit()
