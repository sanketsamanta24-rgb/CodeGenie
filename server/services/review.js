// Deterministic static checks, not an LLM. Findings are based on submitted text.
export function reviewCode(code,language){
 const findings=[];const add=(type,title,message,line)=>findings.push({type,title,message,line});
 const lines=code.split('\n');
 lines.forEach((line,i)=>{const n=i+1;
  if(/\b(?:eval|exec)\s*\(/.test(line))add('security','Dynamic execution','Avoid evaluating untrusted input; use a parser or explicit operations.',n);
  if(/(?:password|api[_-]?key|secret|token)\s*[:=]\s*['"][^'"]{4,}['"]/i.test(line))add('security','Possible hard-coded credential','Move credentials to environment variables or a secret store.',n);
  if(/\.innerHTML\s*=/.test(line))add('security','HTML injection risk','Use textContent or sanitize untrusted HTML.',n);
  if(/\b(?:gets|strcpy|sprintf)\s*\(/.test(line)&&['C','C++'].includes(language))add('security','Unsafe buffer operation','Use bounded operations and validate input sizes.',n);
  if(/\bTODO\b|\bFIXME\b/.test(line))add('warning','Unfinished work','Resolve or track this TODO/FIXME.',n);
  if(line.length>120)add('warning','Long line','Consider splitting this line for readability.',n);
  if(/\bcatch\s*\([^)]*\)\s*\{\s*\}/.test(line)||/except\s*:\s*pass/.test(line))add('warning','Swallowed exception','Handle or report the exception rather than ignoring it.',n);
  if(/\bdebugger\b/.test(line)&&/JavaScript|React/.test(language))add('warning','Debugger statement','Remove debugging statements before shipping.',n);
  if(/\bvar\s+/.test(line)&&/JavaScript|React/.test(language))add('warning','Function-scoped variable','Prefer const or let when possible.',n);
 });
 if(!findings.length)add('good','No basic issues detected','The configured checks found no matching issues. This does not prove correctness or security.',null);
 return {engine:'Local static analysis',score:Math.max(0,100-findings.reduce((s,f)=>s+(f.type==='security'?15:f.type==='warning'?5:0),0)),findings};
}
