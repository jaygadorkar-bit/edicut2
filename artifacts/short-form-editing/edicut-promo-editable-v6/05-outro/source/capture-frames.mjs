import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('.', import.meta.url);
const chrome = 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const profile = fileURLToPath(new URL('./.chrome-profile/', root));
const frames = fileURLToPath(new URL('./frames/', root));
await mkdir(frames, { recursive: true });
const proc = spawn(chrome, ['--headless=new','--no-first-run','--no-default-browser-check','--disable-gpu','--hide-scrollbars','--allow-file-access-from-files','--remote-allow-origins=*','--remote-debugging-port=9338',`--user-data-dir=${profile}`,'about:blank'], { stdio:'ignore', windowsHide:true });
let ws;
try {
  let browserInfo;
  for(let i=0;i<100;i++) { try { browserInfo=await (await fetch('http://127.0.0.1:9338/json/version')).json(); break; } catch { await new Promise(r=>setTimeout(r,100)); } }
  if(!browserInfo) throw new Error('Chrome DevTools did not start');
  const target=await (await fetch('http://127.0.0.1:9338/json/new?about:blank',{method:'PUT'})).json();
  ws=new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject});
  let nextId=0; const pending=new Map();
  ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
  const call=(method,params={})=>new Promise(resolve=>{const id=++nextId;pending.set(id,resolve);ws.send(JSON.stringify({id,method,params}))});
  await call('Page.enable');
  await call('Page.setDeviceMetricsOverride',{width:1920,height:1080,deviceScaleFactor:1,mobile:false});
  await call('Page.navigate',{url:pathToFileURL(fileURLToPath(new URL('./outro.html',root))).href});
  await new Promise(r=>setTimeout(r,400));
  for(let i=0;i<96;i++){
    const t=i/24;
    await call('Runtime.evaluate',{expression:`window.renderAt(${t.toFixed(8)})`});
    await new Promise(r=>setTimeout(r,25));
    const shot=await call('Page.captureScreenshot',{format:'png',fromSurface:true,captureBeyondViewport:false});
    if(shot.error) throw new Error(JSON.stringify(shot.error));
    await writeFile(new URL(`frame-${String(i).padStart(3,'0')}.png`,new URL('./frames/',root)),Buffer.from(shot.result.data,'base64'));
  }
  console.log('Captured 96 deterministic SVG frames at 1920x1080.');
} finally { try{ws?.close()}catch{} proc.kill(); }
