import test from 'node:test';
import assert from 'node:assert/strict';
import {makeZip,readZip,crc32} from '../src/utils/zip.js';
test('ZIP round trip preserves text, nested paths and empty folders',async()=>{const files={'src/main.js':'console.log("你好");','index.html':'<h1>Test</h1>','empty.txt':''};const result=await readZip(makeZip(files,['empty-folder']));assert.deepEqual({...result.files},files);assert.deepEqual(result.folders,['empty-folder']);});
test('rejects traversal, invalid archives and corruption',async()=>{assert.throws(()=>makeZip({'../bad.txt':'x'}),/Invalid ZIP path/);await assert.rejects(readZip(new Blob(['bad'])),/Invalid/);const bytes=new Uint8Array(await makeZip({'x.txt':'hello'}).arrayBuffer());bytes[35]^=1;await assert.rejects(readZip(new Blob([bytes])),/integrity/);});
test('CRC32 known test vector',()=>assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926));
