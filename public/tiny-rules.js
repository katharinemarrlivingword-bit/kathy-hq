/* Lightweight, locally evaluated Tiny workflows. No external services. */
(() => {
  const noteDue=n=>n.simpleCapture?.destination==='draft'?n.simpleCapture.date:n.inboxDue;
  const dueOrder = (entries, dueKey) => [...entries].sort(([aid,a],[bid,b]) =>
    (dueKey(noteDue(a)) || '9999-12-31').localeCompare(dueKey(noteDue(b)) || '9999-12-31') ||
    (a.edited || 0)-(b.edited || 0) || aid.localeCompare(bid));
  const splitDump = text => String(text).split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  const formatClock = seconds => String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0');
  const normalGreek = value => String(value??'').normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('el-GR')
    .replace(/ς/g,'σ').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  const matchesGreek = (heard,expected) => Boolean(normalGreek(heard))&&expected.some(word=>normalGreek(word)===normalGreek(heard));
  function greekLookup(text,words){
    const value=String(text||'').trim().slice(0,160);
    if(!/\p{Script=Greek}/u.test(value))return null;
    const exact=words.find(row=>matchesGreek(value,[row[0]]));
    if(exact)return {text:value,exact:true,meaning:exact[1]};
    const tokens=normalGreek(value).split(/\s+/).filter(Boolean);
    const matches=[];
    for(const token of new Set(tokens)){
      const row=words.find(r=>matchesGreek(token,[r[0]]));
      if(row)matches.push(row[0]+' = '+row[1]);
    }
    return {text:value,exact:false,meaning:matches.length?'Known words: '+matches.join('; ')+'. Other words may need translation.':'Not in Tiny’s current word list. You can still listen to it.'};
  }
  function literaryKind(n){
    if(n.deleted||n.filed||n.brainBank||n.monthEndQuery||n.wardrobe||n.greekPractice||n.waitingFor&&!n.waitingFor.returned)return null;
    if(n.category==='writing'||n.title?.startsWith('Writing ·')||(n.simpleCapture?.destination==='draft'&&n.simpleCapture.draftChoice?.destination==='writing'))return 'writing';
    if(n.title?.startsWith('Reading · Audiobook ·'))return 'audio';
    if(n.title?.startsWith('Reading · Book ·'))return 'book';
    return null;
  }
  function literaryEntries(notes,kind='all',query=''){
    const term=String(query||'').trim().toLowerCase();
    return Object.entries(notes).filter(([,n])=>{
      const type=literaryKind(n);
      return type&&(kind==='all'||type===kind)&&(!term||[n.title,...n.lines.map(l=>l.text)].join(' ').toLowerCase().includes(term));
    }).sort(([,a],[,b])=>(b.edited||0)-(a.edited||0));
  }
  // Variety from explicit logs, never an exercise prescription or a required schedule.
  function fitnessChoice(notes,activities,current,seen=[],gentle=false){
    const choices=activities.filter(value=>typeof value==='string'&&value&&value!=='Something else'&&(!gentle||['Walk','Stretch or mobility'].includes(value)));
    if(!choices.length)return '';
    const latest=new Map();
    for(const n of Object.values(notes)){
      if(n.deleted||n.filed||!n.title?.startsWith('Fitness ·'))continue;
      const activity=n.lines.find(l=>l.text.startsWith('Activity: '))?.text.slice(10).split('\n')[0].trim();
      if(choices.includes(activity))latest.set(activity,Math.max(latest.get(activity)||0,n.edited||0));
    }
    const notCurrent=choices.filter(c=>c!==current);
    let available=notCurrent.filter(c=>!seen.includes(c));
    if(!available.length)available=notCurrent.length?notCurrent:choices;
    return [...available].sort((a,b)=>(latest.get(a)||0)-(latest.get(b)||0)||choices.indexOf(a)-choices.indexOf(b))[0];
  }
  // One reversible, fixed-vocabulary record per card; no speech transcript.
  const greekPracticeId=(mode,label)=>'greek-practice:'+mode+':'+encodeURIComponent(label);
  const greekPracticeKept=(notes,mode,label)=>{
    const n=notes[greekPracticeId(mode,label)];
    return !!(n&&!n.deleted&&n.greekPractice?.version===1&&n.greekPractice.keep===true);
  };
  const greekPracticeRecord=(mode,label,keep,edited)=>({
    title:'Greek practice · '+label,lines:[{text:label,style:'text',checked:false}],pinned:false,filed:true,edited,
    greekPractice:{version:1,mode,label,keep}
  });
  const phraseKey=value=>String(value??'').trim().normalize('NFKC').toLocaleLowerCase('en-GB').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
  function phraseRecord(mode,label,meaning,keep,edited){
    return {...greekPracticeRecord(mode,label,keep,edited),lines:[{text:label,style:'text',checked:false},{text:meaning||'',style:'text',checked:false}],greekPractice:{version:1,mode,label,meaning:meaning||'',keep}};
  }
  const savedPhrases=notes=>Object.entries(notes).filter(([,n])=>!n.deleted&&n.greekPractice?.version===1&&n.greekPractice.keep===true&&['useful-phrase','phrase-request'].includes(n.greekPractice.mode)).sort(([,a],[,b])=>(b.edited||0)-(a.edited||0));
  // Keep saved request IDs unchanged; expand contractions only for matching.
  const phraseMatchKey=value=>phraseKey(String(value??'').replace(/\bI['’]d\b/gi,'I would').replace(/\bI['’]m\b/gi,'I am').replace(/\bdon['’]t\b/gi,'do not').replace(/\bcan['’]t\b/gi,'cannot'));
  function findPhrase(english,deck){
    const query=phraseMatchKey(english);if(!query)return null;
    const keys=row=>[row[1],...(Array.isArray(row[3])?row[3]:[])].map(phraseMatchKey);
    const exact=deck.filter(row=>keys(row).includes(query));if(exact.length)return exact.length===1?exact[0]:null;
    if(query.length<4)return null;
    const partial=deck.filter(row=>keys(row).some(k=>(' '+k+' ').includes(' '+query+' ')));
    return partial.length===1?partial[0]:null;
  }
  Object.defineProperty(globalThis,'TinyRules',{value:Object.freeze({dueOrder,splitDump,formatClock,matchesGreek,greekLookup,greekPracticeId,greekPracticeKept,greekPracticeRecord,phraseKey,phraseRecord,savedPhrases,findPhrase,literaryKind,literaryEntries,fitnessChoice}),configurable:true});
})();
