import {McpServer} from '@modelcontextprotocol/sdk/server/mcp.js';
import {WebStandardStreamableHTTPServerTransport} from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import {z} from 'zod';
import {RESOURCE,WORKER_ORIGIN,READ,WRITE,TASKS,ITEMS,checkAuth,boundedText,response} from './policy.mjs';
const result=structuredContent=>({content:[{type:'text',text:JSON.stringify(structuredContent)}],structuredContent});
const toolError=()=>({isError:true,content:[{type:'text',text:'Sample inbox unavailable. Nothing else was accessed.'}]});
const empty=z.strictObject({});
const properties={openWorldHint:false,destructiveHint:false,idempotentHint:true};
function authError(status,scope=READ){
 return response(status===401?'Test sign-in required.':'Test scope not granted.',status,{'WWW-Authenticate':
  'Bearer error="'+(status===401?'invalid_token':'insufficient_scope')+'", resource_metadata="'+WORKER_ORIGIN+'/.well-known/oauth-protected-resource/mcp", scope="'+scope+'"'});
}
function createServer(state,write){
 const server=new McpServer({name:'tiny-ai-connection-test',version:'1.0.0'});
 const readOnly={...properties,readOnlyHint:true};
 server.registerTool('search_sample_tasks',{description:'Search fixed imaginary tasks only. Cannot access actual Tiny records.',inputSchema:z.strictObject({query:z.string().trim().min(1).max(100)}),annotations:readOnly},async({query})=>
  result({syntheticOnly:true,tasks:TASKS.filter(t=>t.title.toLowerCase().includes(query.toLowerCase()))}));
 server.registerTool('read_sample_task',{description:'Read one of two imaginary tasks.',inputSchema:z.strictObject({id:z.enum(['demo-task-1','demo-task-2'])}),annotations:readOnly},
  async({id})=>result({syntheticOnly:true,task:TASKS.find(t=>t.id===id)}));
 server.registerTool('list_sample_inbox',{description:'List imaginary suggestions in the separate test inbox.',inputSchema:empty,annotations:readOnly},async()=>{
  try{const items=await state.list();return result({syntheticOnly:true,items});}catch{return toolError();}
 });
 // A read-only authorization cannot discover or invoke the write tool.
 if(write)server.registerTool('add_sample_inbox_item',{description:'Add one of two fixed imaginary inbox items. Does not touch real Tiny.',inputSchema:z.strictObject({sampleId:z.enum(Object.keys(ITEMS))}),annotations:{...properties,readOnlyHint:false}},
 async({sampleId})=>{try{return result({syntheticOnly:true,...await state.add(sampleId)});}catch{return toolError();}});
 return server;
}
export async function handleMcp(req,env,ctx){
 if(req.url!==RESOURCE)return response('Not found',404);
 if(req.headers.get('origin')&&req.headers.get('origin')!==WORKER_ORIGIN)return response('Origin not allowed',403);
 const verified=checkAuth(ctx,env);
 if(verified!==200)return authError(verified);
 if(req.method!=='POST')return response('Use POST.',405,{Allow:'POST'});
 if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||''))return response('JSON required',415);
 let payload;try{payload=JSON.parse(await boundedText(req));}catch(error){return response('Invalid or oversized JSON',error instanceof RangeError?413:400);}
 if(!payload||typeof payload!=='object'||Array.isArray(payload)||payload.jsonrpc!=='2.0'||typeof payload.method!=='string')return response('Invalid request',400);
 if(payload.method==='tools/call'&&(!Object.hasOwn(payload,'id')||!['string','number'].includes(typeof payload.id)))return response('Notifications cannot call tools',400);
 const write=ctx.auth.scope.includes(WRITE);
 if(payload.method==='tools/call'&&payload.params?.name==='add_sample_inbox_item'&&!write)return authError(403,READ+' '+WRITE);
 // SDK owns MCP negotiation and tool schema validation. Fresh stateless transport per request.
 const state=env.SAMPLE_STATE.getByName('synthetic-inbox-v1');
 const server=createServer(state,write);
 const transport=new WebStandardStreamableHTTPServerTransport({sessionIdGenerator:undefined,enableJsonResponse:true,maxRequestBodySize:8192});
 try{
  await server.connect(transport);
  return await transport.handleRequest(req,{parsedBody:payload});
 }catch{return response('Test service unavailable',503);}
}
