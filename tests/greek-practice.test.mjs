import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/tiny-rules.js';
const {matchesGreek}=globalThis.TinyRules;
test('Greek word matching ignores accents, case, punctuation and final sigma but not different words',()=>{
 assert.ok(matchesGreek('ΠΑΤΑΤΕΣ!', ['πατάτες']));
 assert.ok(matchesGreek('πατατεσ', ['πατάτες']));
 assert.ok(matchesGreek('άλφα.', ['άλφα','Α','α']));
 assert.ok(matchesGreek('α', ['άλφα','Α','α']));
 assert.ok(!matchesGreek('πατάτα', ['πατάτες']));
 assert.ok(!matchesGreek('', ['πατάτες']));
});
function harness(supported=true){
 const nodes=new Map(), listeners=new Map(), calls=[];
 function node(id){
  if(!nodes.has(id))nodes.set(id,{textContent:'',hidden:true,disabled:false,value:'',selectedIndex:0,options:[1,2],setAttribute(k,v){this[k]=v},replaceChildren(...args){this.children=args},append(){},focus(){}});
  return nodes.get(id);
 }
 let last;
 class Recognition {
  constructor(){last=this}
  start(){calls.push('start');this.onstart?.()}
  stop(){this.onend?.()}
  abort(){calls.push('abort');this.onend?.()}
  result(text){this.onresult?.({results:[{isFinal:true,0:{transcript:text}}]})}
 }
 const speech={getVoices:()=>[],cancel(){calls.push('cancel playback')},speak(){}};
 const doc={getElementById:node,createElement:()=>({className:'',textContent:'',append(){}}),addEventListener:(name,fn)=>{(listeners.get(name)||listeners.set(name,[]).get(name)).push(fn)},querySelector(){return {click(){}}}};
 const win={speechSynthesis:speech,SpeechRecognition:supported?Recognition:undefined,addEventListener(){}};
 const daily=readFileSync(new URL('../public/daily-tools.js',import.meta.url),'utf8');
 runInNewContext(daily,{document:doc,window:win,TinyRules:globalThis.TinyRules,Intl,Date,setInterval:()=>1,clearInterval(){},notesFoodActions:{read:()=>({}),openPersonalDraft(){},addPersonalRecord(){throw Error('Practice must not be stored')}},show(){}});
 return {node,calls,recognition:()=>last,dispatch:(name,event)=>listeners.get(name)?.forEach(f=>f(event))};
}
test('Only explicit speaking practice starts Greek recognition, text is temporary and no pronunciation score is given',()=>{
 const h=harness();
 assert.equal(h.calls.filter(c=>c==='start').length,0);
 h.node('greekSpeak').onclick();
 assert.equal(h.recognition().lang,'el-GR');
 assert.equal(h.recognition().interimResults,false);
 h.recognition().result('ΠΑΤΑΤΕΣ.');
 assert.match(h.node('greekPracticeStatus').textContent,/expected word.*not a pronunciation score/);
 assert.equal(h.node('greekHeard').textContent,'ΠΑΤΑΤΕΣ.');
 h.recognition().stop();
 assert.equal(h.node('greekSpeak').disabled,false);
 h.node('greekNext').onclick();
 assert.equal(h.node('greekHeard').textContent,'');
 h.node('greekSpeak').onclick();
 h.recognition().result('λάθος');
 assert.match(h.node('greekPracticeStatus').textContent,/recognition can be wrong/);
});
test('Switching cards and leaving Greek aborts recognition and ignores stale callbacks; unavailable browser gets fallback',()=>{
 const h=harness();
 h.node('greekSpeak').onclick();
 const old=h.recognition(),late=old.onresult;
 h.node('greekLetters').onclick();
 assert.equal(old.onresult,null);
 late({results:[{isFinal:true,0:{transcript:'πατάτες'}}]});
 assert.equal(h.node('greekHeard').textContent,'');
 h.node('greekSpeak').onclick();
 h.dispatch('screen-shown',{target:{id:'home'}});
 assert.equal(h.recognition().onresult,null);
 assert.ok(h.calls.includes('abort'));
 const fallback=harness(false);
 fallback.node('greekSpeak').onclick();
 assert.match(fallback.node('greekPracticeStatus').textContent,/not available/);
});
