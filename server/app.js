import {api} from './routes/api.js';
import {send} from './middleware/http.js';
export async function app(req,res){try{await api(req,res);}catch(e){if(!res.headersSent&&!res.destroyed)send(res,e.status||500,{error:e.status?e.message:'Server operation failed. Check server logs.'});if(!e.status)console.error(e);}}
