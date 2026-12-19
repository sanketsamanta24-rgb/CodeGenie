import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const envFile = fileURLToPath(new URL('../.env',import.meta.url));
if(existsSync(envFile)) process.loadEnvFile(envFile);
export const PORT=Number(process.env.PORT||4000);
export const HOST=process.env.HOST||'127.0.0.1';
export const RUNNER_MODE=process.env.RUNNER_MODE||'docker';
export const DATA_DIR=process.env.CODE_GENIE_DATA_DIR||fileURLToPath(new URL('../data/',import.meta.url));
export const GOOGLE_CLIENT_ID=process.env.GOOGLE_CLIENT_ID||'';
export const GOOGLE_CLIENT_SECRET=process.env.GOOGLE_CLIENT_SECRET||'';
export const GOOGLE_REDIRECT_URI=process.env.GOOGLE_REDIRECT_URI||'http://localhost:4000/api/auth/google/callback';
export const GOOGLE_FRONTEND_URL=process.env.GOOGLE_FRONTEND_URL||'http://localhost:5173';

export const MONGODB_URI=process.env.MONGODB_URI||'';
