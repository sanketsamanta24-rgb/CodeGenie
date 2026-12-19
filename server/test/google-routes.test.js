import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';

process.env.GOOGLE_CLIENT_ID='';
process.env.GOOGLE_CLIENT_SECRET='';
const {app}=await import('../app.js');

test('Google OAuth routes return clear redirects when configuration or state is missing',async t=>{
 const server=createServer(app);
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(async()=>new Promise(resolve=>server.close(resolve)));
 const base=`http://127.0.0.1:${server.address().port}/api/auth/google`;
 const start=await fetch(`${base}/start`,{redirect:'manual'});
 assert.equal(start.status,302);
 assert.equal(new URL(start.headers.get('location')).searchParams.get('google_error'),'not_configured');
 const callback=await fetch(`${base}/callback?state=unknown`,{redirect:'manual'});
 assert.equal(callback.status,302);
 assert.equal(new URL(callback.headers.get('location')).searchParams.get('google_error'),'invalid_state');
});
