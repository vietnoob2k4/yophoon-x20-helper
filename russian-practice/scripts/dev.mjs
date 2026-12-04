import http from 'node:http';
import worker from '../dist/server/index.js';
const server=http.createServer(async(req,res)=>{try{let body='';for await(const chunk of req){body+=chunk;if(body.length>60000){res.writeHead(413);res.end();return;}}const request=new Request('http://localhost:4173'+req.url,{method:req.method,headers:req.headers,...(['GET','HEAD'].includes(req.method)?{}:{body})});const response=await worker.fetch(request,process.env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));}catch{res.writeHead(500);res.end('Server error');}});
server.listen(4173,'127.0.0.1',()=>console.log('Local: http://localhost:4173'));
