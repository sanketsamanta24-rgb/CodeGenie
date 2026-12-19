import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {dirname,join,posix} from 'node:path';
import {fileURLToPath} from 'node:url';
import ts from 'typescript';
const clientRequire=createRequire(new URL('../../client/package.json',import.meta.url));
const csp=`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'">`;
const scriptSafe=s=>s.replace(/<\/script/gi,'<\\/script');
const cssSafe=s=>s.replace(/<\/style/gi,'<\\/style');
const fail=message=>{throw Object.assign(new Error(message),{status:400});};
const pathOK=p=>typeof p==='string'&&p.length<180&&/^[\w.-]+(?:\/[\w.-]+)*$/.test(p)&&p.split('/').every(x=>x!=='.'&&x!=='..');
let libs;
async function runtime(){if(!libs){const defs={react:['react','react.production.js'],'react/jsx-runtime':['react','react-jsx-runtime.production.js'],'react-dom':['react-dom','react-dom.production.js'],'react-dom/client':['react-dom','react-dom-client.production.js'],scheduler:['scheduler','scheduler.production.js']};libs=Promise.all(Object.entries(defs).map(async([id,[pkg,file]])=>{const root=dirname(clientRequire.resolve(pkg+'/package.json'));return [id,await readFile(join(root,'cjs',file),'utf8')];}));}return libs;}
export async function previewCode({files,activeFile,language},{guest=false}={}){
 if(!files||typeof files!=='object'||!pathOK(activeFile)||typeof files[activeFile]!=='string')fail('Invalid project.');const entries=Object.entries(files);if(entries.length>60||entries.some(([f,v])=>!pathOK(f)||typeof v!=='string')||entries.reduce((n,[f,v])=>n+v.length,0)>250000)fail('Project exceeds preview limits.');
 if(guest){
  const names={HTML:'index.html',CSS:'style.css',JavaScript:'script.js'};
  if(!Object.hasOwn(names,language)||activeFile!==names[language]||entries.some(([f])=>!Object.values(names).includes(f)))fail('Guest preview supports HTML, CSS and browser JavaScript only.');
  return guestPreview(files);
 }
 const styles=entries.filter(([f])=>f.endsWith('.css')).map(([f,v])=>v).join('\n');
 if(language==='React JSX'){
  const modules=Object.fromEntries(await runtime());
  for(const [file,code] of entries){if(!/\.(jsx?|mjs)$/.test(file))continue;const result=ts.transpileModule(code,{fileName:file,reportDiagnostics:true,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}});const errors=(result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);if(errors.length)fail(`${file}: ${errors.map(d=>ts.flattenDiagnosticMessageText(d.messageText,' ')).join('; ')}`);modules[file]=result.outputText;}
  // Build a tiny CommonJS loader in an opaque-origin iframe. No arbitrary host code execution.
  const factories=Object.entries(modules).map(([id,src])=>`${JSON.stringify(id)}:function(module,exports,require){\n${src}\n}`).join(',\n');
  const script=`const process={env:{NODE_ENV:'production'}};const factories={${factories}};const cache=Object.create(null);function resolve(id,parent){if(id.endsWith('.css'))return id;if(id.startsWith('.')){const a=parent.split('/');a.pop();for(const p of id.split('/')){if(p==='..')a.pop();else if(p!=='.')a.push(p);}const f=a.join('/');for(const n of [f,f+'.jsx',f+'.js',f+'/index.jsx',f+'/index.js'])if(Object.hasOwn(factories,n))return n;throw Error('Cannot resolve '+id+' from '+parent);}return id;}function load(id,parent=''){id=resolve(id,parent);if(id.endsWith('.css'))return {};if(cache[id])return cache[id].exports;if(!Object.hasOwn(factories,id))throw Error('Preview supports React and local JS/JSX/CSS imports only: '+id);const m={exports:{}};cache[id]=m;factories[id](m,m.exports,x=>load(x,id));return m.exports;}try{const React=load('react');const ReactDOM=load('react-dom/client');const m=load(${JSON.stringify(activeFile)});const App=m.default||m.App;if(App)ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(App));else if(!document.getElementById('root').hasChildNodes())document.getElementById('message').textContent='Export a default React component (or mount your own component).';}catch(e){document.getElementById('message').textContent=e.message;}window.addEventListener('error',e=>document.getElementById('message').textContent=e.message);`;
  return {html:`<!doctype html><html><head>${csp}<style>${cssSafe(styles)}</style></head><body><div id="root"></div><pre id="message" style="color:#b42318;white-space:pre-wrap"></pre><script>${scriptSafe(script)}</script></body></html>`};
 }
 if(!['HTML','CSS','JavaScript'].includes(language))fail('Preview is available for HTML, CSS, JavaScript and React JSX. Use Run for compiled languages.');
 let html=language==='HTML'?files[activeFile]:entries.find(([f])=>f.endsWith('.html'))?.[1]||'<main><h1>Preview</h1><p>Edit your HTML and CSS to see the result.</p></main>';
 // Include local linked styles/scripts inline, otherwise CSS files are applied together.
 const resolve=(ref,parent)=>posix.normalize(posix.join(posix.dirname(parent),ref));const htmlFile=language==='HTML'?activeFile:entries.find(([f])=>f.endsWith('.html'))?.[0]||'index.html';
 html=html.replace(/<link\b[^>]*href=["']([^"']+)["'][^>]*>/gi,(tag,ref)=>files[resolve(ref,htmlFile)]!==undefined&&ref.endsWith('.css')?'':tag);
 const loaded=new Set();html=html.replace(/<script\b([^>]*?)src=["']([^"']+)["']([^>]*)>\s*<\/script>/gi,(tag,a,ref,b)=>{const name=resolve(ref,htmlFile);if(typeof files[name]!=='string')return tag;loaded.add(name);return `<script${a}${b}>${scriptSafe(files[name])}</script>`;});
 const extra=language==='JavaScript'&&!loaded.has(activeFile)?`<script>${scriptSafe(files[activeFile])}</script>`:'';
 // CSP is inserted before any submitted markup; iframe has no same-origin access.
 return {html:`<!doctype html><html><head>${csp}<style>${cssSafe(styles)}</style></head><body>${html}${extra}</body></html>`};
}

// Guest scripts are returned as markup, never executed on the server.
// Console messages stay inside the opaque-origin preview iframe.
function guestPreview(files){
 const markup=files['index.html']?.trim()?files['index.html']:'<main><h1>Preview</h1><p>Your HTML and CSS appear here.</p><button>Example button</button></main>';
 const styles=files['style.css']||'';
 const script=files['script.js']||'';
 const consoleCapture=`(()=>{const messages=[];let output;function show(){if(!output){output=document.createElement('pre');output.style.cssText='padding:12px;white-space:pre-wrap;overflow-wrap:anywhere;border-top:1px solid #aaa;font:13px monospace';document.body.append(output);}output.textContent='Console output\\n'+messages.join('\\n');}function add(args){if(messages.length>=200)return;messages.push(args.map(v=>{try{return typeof v==='string'?v:JSON.stringify(v)??String(v);}catch{return String(v);}}).join(' ').slice(0,2000));if(document.readyState!=='loading')show();}for(const name of ['log','info','warn','error','debug']){const original=console[name].bind(console);console[name]=(...args)=>{original(...args);add(args);};}window.addEventListener('error',e=>add([e.message]));window.addEventListener('unhandledrejection',e=>add([String(e.reason)]));document.addEventListener('DOMContentLoaded',()=>{if(messages.length)show();});})();`;
 return {html:`<!doctype html><html><head>${csp}<style>${cssSafe(styles)}</style><script>${consoleCapture}</script></head><body>${markup}<script>${scriptSafe(script)}</script></body></html>`};
}
