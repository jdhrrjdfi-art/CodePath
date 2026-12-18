import {httpServerHandler} from 'cloudflare:node';
import {createTutorServer} from '../../server/app.mjs';
// Local-only compatibility experiment. This provider does not call an AI model.
const fixture={kind:'cloud',engine:'fixture',status:async()=>({available:true,state:'configured'}),respond:async()=>({text:'Тестовый ответ',recommendations:[]})};
let handler;
export default {fetch(request,env,ctx){
  handler??=httpServerHandler(createTutorServer({provider:fixture,tuneServer:false,origin:'http://127.0.0.1:5173'}));
  return handler.fetch(request,env,ctx);
}};
