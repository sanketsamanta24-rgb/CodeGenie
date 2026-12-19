import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewCode} from '../services/review.js';
import {previewCode} from '../services/preview.js';
import {runCode} from '../services/runner.js';
import {RUNNER_MODE} from '../config/env.js';
test('review reflects submitted code',()=>{const a=reviewCode('const x=1;','JavaScript'),b=reviewCode('const password="abc123";\neval(input);','JavaScript');assert.equal(a.score,100);assert.ok(b.score<a.score);assert.equal(b.findings.length,2);});
test('HTML/CSS preview combines project files and restricts network',async()=>{const p=await previewCode({files:{'index.html':'<h1>Test</h1>','style.css':'h1{color:red}'},activeFile:'index.html',language:'HTML'});assert.match(p.html,/h1\{color:red\}/);assert.match(p.html,/Content-Security-Policy/);assert.match(p.html,/<h1>Test<\/h1>/);});
test('JSX preview compiles React component',async()=>{const p=await previewCode({files:{'src/App.jsx':'export default function App(){return <h1>Hello JSX</h1>}'},activeFile:'src/App.jsx',language:'React JSX'});assert.match(p.html,/Hello JSX/);assert.match(p.html,/ReactDOM.createRoot/);});
test('runner rejects traversal',async()=>{await assert.rejects(runCode({files:{'../evil.js':'console.log(1)'},activeFile:'../evil.js',language:'JavaScript'}),/Invalid project/);});
for(const [language,file,code,input,expected] of [
 ['JavaScript','main.js','console.log(2+3);','','5'],
 ['Python','main.py','print(input().upper())','hello\n','HELLO'],
 ['C','main.c','#include <stdio.h>\nint main(void){int x; scanf("%d", &x); printf("%d\\n", x*2); return 0;}','6\n','12'],
 ['C++','main.cpp','#include <iostream>\nint main(){std::cout << 7*3 << std::endl;}','','21'],
 ['Java','Main.java','public class Main { public static void main(String[] args) { System.out.println(8*4); } }','','32']
])test(`execute ${language} on configured local toolchain`,{skip:RUNNER_MODE!=='trusted-local'},async()=>{const result=await runCode({files:{[file]:code},activeFile:file,language,input});assert.equal(result.exitCode,0,result.stderr);assert.equal(result.stdout.trim(),expected);});

test('runner handles an already cancelled request',async()=>{const controller=new AbortController();controller.abort();const result=await runCode({files:{'main.js':'console.log(1)'},activeFile:'main.js',language:'JavaScript'},{signal:controller.signal});assert.notEqual(result.exitCode,0);assert.match(result.stderr,/cancelled/i);});
