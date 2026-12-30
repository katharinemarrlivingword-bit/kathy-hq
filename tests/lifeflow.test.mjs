import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/lifeflow-rules.js';
const R=globalThis.TinyLifeRules, day='2026-12-29';
const t=(id,title,due=day,priority=0,dueTime='')=>({id,title,due,priority,dueTime,group:'Home'});
const items=[t('first','Late task','2026-12-28'),t('second','Important',day,5),t('third','Ordinary')];
const time=hm=>new Date(day+'T'+hm+':00');
const agenda={day,status:'connected',missing:[],events:[{start:day+'T09:00:00',end:day+'T10:00:00',title:'Work',source:'Mick Work',allDay:false}]};
test('Suggest overdue then flagged tasks, never automatically confirm, deduplicate stable IDs',()=>{
 assert.deepEqual(R.choices([items[2],items[1],items[0],items[0]],day).map(x=>x.id),['first','second','third']);
 assert.match(R.reason(items[0],day),/Overdue/);
 assert.equal(R.cleanState(null,day).confirmed.length,0);
});
test('Daily flow rolls to a fresh day, retains a bounded selection, validates settings',()=>{
 const state=R.cleanState({day,step:4,paused:true,draft:['a','a','b','c'],confirmed:['a','b','c'],settings:{a:{minutes:99,cutoff:'bad'},b:{minutes:15,cutoff:'11:00'}}},day);
 assert.equal(state.step,4);assert.equal(state.paused,true);assert.deepEqual(state.confirmed,['a','b']);
 assert.equal(state.settings.a.minutes,30);assert.equal(state.settings.b.cutoff,'11:00');
 assert.deepEqual(R.cleanState(state,'2026-12-30').confirmed,[]);
});
test('Only confirmed outstanding tasks with a known missed cutoff get an in-app check',()=>{
 const state=R.cleanState({day,confirmed:['first','second'],settings:{first:{cutoff:'11:00'},second:{cutoff:'14:00'},third:{cutoff:'08:00'}}},day);
 assert.deepEqual(R.late(items,state,time('12:00')).map(x=>x.item.id),['first']);
 assert.deepEqual(R.late(items.slice(1),state,time('12:00')),[]);
 assert.deepEqual(R.late(items,state,time('09:00')),[]);
});
test('Slot suggestions respect existing calendar, lunch, buffers, duration and finish-by time',()=>{
 const state=R.cleanState({day,confirmed:['first','second'],settings:{first:{minutes:45,cutoff:'12:00'},second:{minutes:60}}},day);
 const slots=R.slots(items,state,agenda,time('08:40'));
 assert.equal(slots.length,2);
 assert.equal(slots[0].start,+time('10:15'));
 assert.equal(slots[0].end,+time('11:00'));
 assert.equal(slots[1].start,+time('11:00'));
 assert.equal(slots[1].end,+time('12:00'));
 assert.equal(R.slots(items,state,agenda,time('11:45'))[0].start,+time('13:00'));
 assert.equal(R.slots(items,state,{...agenda,missing:['Mick Work']},time('08:00')).length,0);
 assert.equal(R.slots(items,state,{...agenda,status:'partial'},time('08:00')).length,0);
 assert.equal(R.slots(items,state,{...agenda,events:[{allDay:true}]},time('08:00')).length,0);
});
test('Calendar changes produce a different short checksum, which does not include titles',()=>{
 assert.equal(R.agendaVersion(agenda.events),R.agendaVersion([...agenda.events]));
 assert.notEqual(R.agendaVersion(agenda.events),R.agendaVersion([{...agenda.events[0],start:day+'T09:30:00'}]));
 assert.doesNotMatch(R.agendaVersion(agenda.events),/Work/);
});
test('Default actual timed deadline is respected unless chosen cutoff overrides it',()=>{
 assert.equal(R.cutoffFor(t('timed','Task',day,0,day+'T15:15:00'),{},day),'15:15');
 assert.equal(R.cutoffFor(t('timed','Task',day,0,day+'T15:15:00'),{cutoff:'13:00'},day),'13:00');
});

test('Only preselect priorities when there are more than two available tasks',()=>{
 assert.deepEqual(R.prioritySelection([],null),[]);
 assert.deepEqual(R.prioritySelection(items.slice(0,1),null),[]);
 assert.deepEqual(R.prioritySelection(items.slice(0,2),null),[]);
 assert.deepEqual(R.prioritySelection(items,null),['first','second']);
 assert.deepEqual(R.prioritySelection(items.slice(0,2),['second','missing']),['second']);
 assert.deepEqual(R.prioritySelection(items,[]),[]);
});
