import {spawn} from 'node:child_process';
import {mkdtemp,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {randomBytes} from 'node:crypto';
import {RUNNER_MODE} from '../config/env.js';
const maxOutput=64000;
function processRun(cmd,args,{cwd,input='',timeout=12000,env=process.env,signal}={}){return new Promise(resolve=>{let out='',err='',finished=false,timedOut=false,cancelled=false;if(signal?.aborted){resolve({stdout:'',stderr:'Execution cancelled.',exitCode:1});return;}const child=spawn(cmd,args,{cwd,env,windowsHide:true,detached:process.platform!=='win32',stdio:['pipe','pipe','pipe']});const stop=()=>{try{if(process.platform!=='win32')process.kill(-child.pid,'SIGKILL');else child.kill('SIGKILL');}catch{}};const abort=()=>{cancelled=true;stop();};signal?.addEventListener('abort',abort,{once:true});const timer=setTimeout(()=>{timedOut=true;stop();},timeout);const finish=(code,error)=>{if(finished)return;finished=true;clearTimeout(timer);signal?.removeEventListener('abort',abort);resolve({stdout:out,stderr:err+(error?`\n${error}`:'')+(timedOut?'\nExecution timed out.':'')+(cancelled?'\nExecution cancelled.':''),exitCode:code??1,timedOut});};child.on('error',e=>finish(1,e.message));child.on('close',code=>finish(code));child.stdout.on('data',b=>{out+=(b.toString());if(out.length+err.length>maxOutput){out=out.slice(0,maxOutput);err='Output limit reached.';stop();}});child.stderr.on('data',b=>{err+=b.toString();if(out.length+err.length>maxOutput){err=err.slice(0,maxOutput)+'\nOutput limit reached.';stop();}});child.stdin.on('error',()=>{});child.stdin.end(input);});}
const plans={JavaScript:{image:'node:22-bookworm-slim',run:f=>['node',f]},Python:{image:'python:3.12-slim',run:f=>['python3',f]},C:{image:'gcc:14',compile:f=>['gcc',f,'-o','/tmp/genie-program'],run:()=>['/tmp/genie-program']},'C++':{image:'gcc:14',compile:f=>['g++',f,'-o','/tmp/genie-program'],run:()=>['/tmp/genie-program']},Java:{image:'eclipse-temurin:21-jdk',run:f=>['java','-XX:MaxRAMPercentage=50.0',f]}};
const safePath=p=>typeof p==='string'&&p.length<180&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(p)&&p.split('/').every(x=>x!=='.'&&x!=='..');
let busy=0;
export async function runCode({files,activeFile,language,input=''}, {signal}={}){
 const plan=plans[language];if(!plan)throw Object.assign(new Error('Use Preview for HTML/CSS or JSX; use Run for JavaScript, Python, Java, C or C++.'),{status:400});
 if(!files||typeof files!=='object'||!safePath(activeFile)||typeof files[activeFile]!=='string'||typeof input!=='string'||input.length>32000)throw Object.assign(new Error('Invalid project or input.'),{status:400});
 const entries=Object.entries(files);if(entries.length>60||entries.some(([p,v])=>!safePath(p)||typeof v!=='string')||entries.reduce((s,[p,v])=>s+v.length,0)>250000)throw Object.assign(new Error('Project exceeds execution limits or has an invalid path.'),{status:400});
 if(signal?.aborted)return {stdout:'',stderr:'Execution cancelled.',exitCode:1};
 if(busy>=2)throw Object.assign(new Error('Runner is busy. Try again.'),{status:429});busy++;
 let dir,containerName;
 try {dir=await mkdtemp(join(tmpdir(),'genie-'));for(const [p,v] of entries){const path=join(dir,p);await mkdir(dirname(path),{recursive:true});await writeFile(path,v);}
 const src='./'+activeFile;const bin=join(dir,process.platform==='win32'?'genie-program.exe':'genie-program');
 if(RUNNER_MODE==='trusted-local'){
  // Explicit opt-in for local single-user development ONLY. Never deploy this mode.
  const env={PATH:process.env.PATH,HOME:dir,TMPDIR:dir,TEMP:dir,TMP:dir,SystemRoot:process.env.SystemRoot||'',LANG:'C.UTF-8'};
  if(plan.compile){const [cmd,...args]=plan.compile(src).map(x=>x==='/tmp/genie-program'?bin:x);const result=await processRun(cmd,args,{cwd:dir,env,timeout:12000,signal});if(result.exitCode!==0)return result;}
  const [cmd,...args]=plan.run(src).map(x=>x==='/tmp/genie-program'?bin:x);return await processRun(cmd==='python3'&&process.platform==='win32'?'python':cmd,args,{cwd:dir,input,env,timeout:5000,signal});
 }
 if(RUNNER_MODE!=='docker')throw new Error('Unknown runner mode.');
 const base=['run','--rm','--pull','never','--network','none','--memory','256m','--cpus','0.75','--pids-limit','64','--read-only','--cap-drop','ALL','--security-opt','no-new-privileges','--user','65534:65534','--tmpfs','/tmp:rw,exec,nosuid,size=64m','--mount',`type=bind,source=${dir},target=/workspace,readonly`,'-w','/workspace','-i'];
 // Make the read-only project available to the unprivileged sandbox user.
 await import('node:fs/promises').then(fs=>fs.chmod(dir,0o755));
 containerName='genie-'+randomBytes(8).toString('hex');
 const commands=plan.compile?[plan.compile(src),plan.run(src)]:[plan.run(src)];
 // All command components are fixed or validated file names. Quote every argument.
 const shell=commands.map(c=>c.map(x=>`'${x.replaceAll("'","'\\''")}'`).join(' ')).join(' && ');
 const result=await processRun('docker',[...base,'--name',containerName,plan.image,'sh','-c',shell],{input,timeout:20000,signal});
 if(/ENOENT|Cannot connect to the Docker daemon|Unable to find image/i.test(result.stderr))result.stderr+='\nStart Docker Desktop and pull the required runtime images (see README).';return result;
 }finally{if(containerName)await processRun('docker',['rm','-f',containerName],{timeout:3000});if(dir)await rm(dir,{recursive:true,force:true});busy--;}
}
