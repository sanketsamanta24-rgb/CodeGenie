import {createServer} from 'node:http';
import {app} from './app.js';
import {HOST,PORT,RUNNER_MODE} from './config/env.js';
import {connectDatabase} from './models/mongo.js';
if(RUNNER_MODE==='trusted-local'&&!['127.0.0.1','localhost','::1'].includes(HOST))throw new Error('Trusted local execution must bind to loopback.');
await connectDatabase();
createServer(app).listen(PORT,HOST,()=>console.log(`Code Genie API: http://${HOST}:${PORT} (${RUNNER_MODE} runner) · MongoDB connected`));
