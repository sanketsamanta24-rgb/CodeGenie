import {existsSync,readFileSync,writeFileSync,copyFileSync,constants} from 'node:fs';
import {spawn,spawnSync} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {createConnection} from 'node:net';

const file='server/services/gemini.js';
const api='http://127.0.0.1:4000/api';
const proxy='http://127.0.0.1:5173/api';
const stop=msg=>console.log('\nRESULT: '+msg);
const check=input=>spawnSync(process.execPath,['--input-type=module','--check'],{input,encoding:'utf8'});
function busy(port){return new Promise(resolve=>{
 const s=createConnection(port,'127.0.0.1');
 function done(b){s.destroy();resolve(b)}
 s.once('connect',()=>done(true)).once('error',()=>done(false)).setTimeout(1500,()=>done(true))
})}
async function health(url){
 try{const r=await fetch(url+'/health',{signal:AbortSignal.timeout(1800),redirect:'error'});
 return r.ok&&(await r.json()).ok===true}catch{return false}
}
async function main(){
 if(!existsSync(file)||!existsSync('client/vite.config.js')||!existsSync('package.json'))return stop('Open PowerShell in the code-genie project folder.');
 if(!existsSync('node_modules/concurrently'))return stop('Missing project dependencies. Check the project folder.');
 if(await busy(4000)||await busy(5173))return stop('Port 4000 or 5173 is busy. Stop the previous Code Genie dev terminal with Ctrl+C, then rerun. No process was killed.');
 const src=readFileSync(file,'utf8');
 const syntax=check(src);
 if(syntax.status!==0){
  const line=syntax.stderr?.match(/\[stdin\]:(\d+)/)?.[1]||'?';
  const start=src.indexOf('generationConfig:');
  const end=src.indexOf('}),',start);
  const block=src.slice(start,end);
  const fixed=src.slice(0,start)+'generationConfig: { responseMimeType: "application/json", maxOutputTokens: 4096, ...(model === "gemini-3.8-flash" ? {thinkingConfig:{thinkingLevel:"low"}} : {}) },\n        '+src.slice(end);
  if(start<0||end<start||block.length>450||!block.includes('responseMimeType')||!block.includes('maxOutputTokens')||!/^[-a-zA-Z0-9_{}:,\s"'.\/]*$/.test(block)||check(fixed).status!==0)
    return stop('Syntax error in '+file+' near line '+line+'. No files changed.');
  const bak=file+'.'+Date.now()+'.bak';
  copyFileSync(file,bak,constants.COPYFILE_EXCL);
  writeFileSync(file,fixed);
  console.log('Repaired invalid generationConfig. Backup: '+bak);
 }else console.log('gemini.js syntax OK. No file changed.');
 let ended=false;
 const dev=spawn(process.platform==='win32'?'npm.cmd':'npm',['run','dev'],{shell:process.platform==='win32',stdio:'inherit'});
 dev.once('error',()=>{ended=true;stop('Could not start npm run dev.')});
 dev.once('exit',()=>{ended=true});
 for(let i=0;i<50&&!ended;i++){
  await sleep(800);
  if(await health(api)&&await health(proxy))break;
 }
 const back=await health(api),front=await health(proxy);
 console.log('Backend 4000:',back,' Vite proxy 5173:',front);
 if(!back)return stop('BACKEND OFFLINE. Check the first server startup error above. No Gemini call made.');
 if(!front)return stop('PROXY OFFLINE. Check client/vite.config.js and Vite startup. No Gemini call made.');
 console.log('Testing one sample via /api/review. Allow up to 105 seconds.');
 const t=Date.now();
 try{
  const r=await fetch(proxy+'/review',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},signal:AbortSignal.timeout(105000),body:JSON.stringify({language:'JavaScript',code:'// Multiply unit price by quantity. Expected total for 100 and 5 is 500.\nfunction calculateTotal(price, quantity) { return price + quantity; }'})});
  console.log('Review HTTP',r.status,'Elapsed',Math.round((Date.now()-t)/1000),'seconds');
  if(!r.ok)return stop('REVIEW HTTP '+r.status);
  const data=await r.json();
  if(data.engine==='Gemini AI')return stop('GEMINI OK. Open your usual Code Genie URL, sign in again and select Analyze. Keep this terminal open.');
  const warning=String(data.warning||'');
  const reason=warning.match(/HTTP \d{3}|not configured|did not respond in time|quota|rejected|not found/i)?.[0]||'review unavailable';
  return stop('LOCAL ONLY: '+reason+'. App responded, Gemini review not confirmed. Keep this terminal open.');
 }catch(e){
  stop('REVIEW '+(e.name==='TimeoutError'?'TIMEOUT':'CONNECTION ERROR')+' | Backend '+await health(api)+' | Proxy '+await health(proxy));
 }
}
main().catch(e=>stop('CHECK FAILED: '+(e.code||e.name)));