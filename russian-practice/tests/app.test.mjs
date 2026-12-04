import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {bank} from '../worker/bank.js';
const call=(path,body,env={})=>worker.fetch(new Request('http://localhost:4173'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
const config={level:'A1',topic:'Tổng hợp',count:5,hints:true,mode:'sample'};
test('sample flows all six levels: hidden answer keys, hints, scores and blank answers',async()=>{
 for(const level of Object.keys(bank))for(const hints of [true,false]){
 const r=await call('/api/exam',{...config,level,hints,count:8});assert.equal(r.status,200);const e=await r.json();assert.equal(e.questions.length,8);
 for(const q of e.questions){assert.equal('answer' in q,false);assert.equal('explanation' in q,false);assert.equal(q.hint!==null,hints);assert.equal(new Set(q.options).size,4);}
 const answers=e.token.ids.map(id=>bank[level][id][2]);
 const grade=await(await call('/api/grade',{token:e.token,answers})).json();assert.equal(grade.score,100);
 const blank=await(await call('/api/grade',{token:e.token,answers:answers.map(()=> '')})).json();assert.equal(blank.score,0);
 }
});
test('reject malformed options, tokens, answers, origins and unavailable AI',async()=>{
 assert.equal((await call('/api/exam',{...config,level:'D1'})).status,400);
 assert.equal((await call('/api/exam',{...config,mode:'ai'})).status,503);
 assert.equal((await call('/api/exam',{...config,topic:'Viết'})).status,400);
 assert.equal((await call('/api/grade',{token:{level:'A1',ids:[0,0,0,0,0]},answers:[]})).status,400);
 const request=new Request('http://localhost:4173/api/exam',{method:'POST',headers:{origin:'https://evil.example'},body:JSON.stringify(config)});assert.equal((await worker.fetch(request)).status,403);
});
test('AI generated exam is sealed, free-text grading accepts alternatives and rejects tampering',async()=>{
 const originalFetch=globalThis.fetch;
 const env={OPENAI_API_KEY:'unit-test-secret-not-real'};
 globalThis.fetch=async(url,opts)=>{
 assert.equal(url,'https://api.openai.com/v1/responses');const request=JSON.parse(opts.body);assert.equal(request.store,false);
 const generation=request.text.format.schema.properties.questions;
 const payload=generation?{title:'Practice',questions:Array.from({length:5},(_,id)=>({prompt:'Вопрос '+id,context:'',type:id===0?'writing':'choice',options:id===0?[]:['A','B','C','D'],answer:'A',alternatives:[],hint:'Подумайте',explanation:'Giải thích'}))}:{summary:'Góp ý',items:[{id:0,score:80,feedback:'Dùng đúng cách.',correction:'Исправление'}]};
 return Response.json({status:'completed',output:[{content:[{type:'output_text',text:JSON.stringify(payload)}]}]});};
 try{
 const e=await(await call('/api/exam',{...config,mode:'ai'},env)).json();assert.equal(typeof e.token,'string');assert.ok(!e.token.includes('Giải thích'));
 assert.equal((await call('/api/grade',{token:e.token+'bad',answers:Array(5).fill('A')},env)).status,500);
 const result=await(await call('/api/grade',{token:e.token,answers:['Мой текст','A','A','A','A']},env)).json();assert.equal(result.score,96);assert.equal(result.items[0].score,80);
 }finally{globalThis.fetch=originalFetch;}
});
test('network failure preserves retry and returns readable error',async()=>{
 const f=globalThis.fetch;globalThis.fetch=async()=>new Response('',{status:429});try{const r=await call('/api/exam',{...config,mode:'ai'},{OPENAI_API_KEY:'unit-test-only'});assert.equal(r.status,500);assert.match((await r.json()).error,/hạn mức/);}finally{globalThis.fetch=f;}
});
