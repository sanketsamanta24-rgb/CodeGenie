import {existsSync,writeFileSync} from 'node:fs'

if (!existsSync('server/.env')) {
  writeFileSync('server/.env', [
    'PORT=4000',
    'HOST=127.0.0.1',
    'RUNNER_MODE=docker',
    'GOOGLE_CLIENT_ID=',
    'GOOGLE_CLIENT_SECRET=',
    'GOOGLE_REDIRECT_URI=http://localhost:4000/api/auth/google/callback',
    'GOOGLE_FRONTEND_URL=http://localhost:5173',
    'GEMINI_API_KEY=',
    'GEMINI_MODEL=',
    'MONGODB_URI=',
    'MONGODB_URI_TEST=',
    '',
  ].join('\n'))
}
console.log('Server settings: server/.env. Existing settings preserved.')
