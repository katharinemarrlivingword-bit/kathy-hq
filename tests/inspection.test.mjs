import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const load=(file,name)=>runInNewContext(readFileSync(new URL('../public/'+file,import.meta.url),'utf8')+'\n'+name);
const rules=load('inspection-rules.js','TinyInspectionRules');
const fields=load('crm-field-rules.js','TinyCRMFields');
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
const {enabledKey:enabled,lastKey:last}=rules;
const now=Date.parse('2026-12-31T10:00:00Z');
const a={name:'Sunny Villa 2',fields:{'Property ID':'P-32','Property Address':'14 Ocean Road',[enabled]:true}};
const b={name:'Sunny Villa 20',fields:{'Property ID':'P-33','Property Address':'15 Ocean Road'}};
const properties={a,b};
const event=(summary,date,location='',calendarName='Kathy Work')=>({summary,start:{date},end:{date:rules.addDays(date,1)},location,calendarName});
const snapshot=(events,futureStatus='ready',historyStatus='ready')=>({events,futureStatus,historyStatus});
test('matches full names and addresses, not similar names, generic appointments or cancellation',()=>{
 assert.deepEqual(Array.from(rules.matches(event('Inspection Sunny Villa 20','2027-01-02'),properties)),['b']);
 assert.deepEqual(Array.from(rules.matches(event('Inspection','2027-01-02','14 Ocean Road'),properties)),['a']);
 assert.deepEqual(Array.from(rules.matches(event('Inspection Property P-32','2027-01-02'),properties)),['a']);
 assert.deepEqual(Array.from(rules.matches(event('Cleaning Sunny Villa 2','2027-01-02'),properties)),[]);
 assert.deepEqual(Array.from(rules.matches({...event('Inspection Sunny Villa 2','2027-01-02'),status:'cancelled'},properties)),[]);
});
test('ambiguous matches are excluded, including untracked properties',()=>{
 const records={...properties,c:{...a,fields:{...a.fields,[enabled]:false}}};
 const result=rules.stateFor('a',records,snapshot([event('Inspection Sunny Villa 2','2027-01-02')]),now);
 assert.equal(result.ambiguous,true);assert.equal(result.booking,'');assert.equal(result.due,'');assert.equal(result.attention,true);
});
test('28-day due date across a year boundary, future bookings and overdue days',()=>{
 const state=rules.stateFor('a',properties,snapshot([event('Inspection Sunny Villa 2','2026-12-09'),event('Inspection Sunny Villa 2','2027-01-09')]),now);
 assert.equal(state.due,'2027-01-06');assert.equal(state.dueDays,6);assert.equal(state.booking,'2027-01-09');assert.equal(state.bookDays,9);assert.equal(state.lateDays,3);assert.equal(state.attention,true);
 const overdue=rules.stateFor('a',properties,snapshot([event('Inspection Sunny Villa 2','2026-11-29')]),now);
 assert.equal(overdue.dueDays,-4);assert.equal(overdue.severity,'overdue');
 assert.equal(rules.stateFor('b',properties,snapshot([]),now),null);
});
test('today’s appointments count as upcoming unless a timed event has ended; Cyprus calendar day and DST are exact',()=>{
 const state=rules.stateFor('a',properties,snapshot([event('Inspection Sunny Villa 2','2026-12-31')]),now);assert.equal(state.bookDays,0);assert.equal(state.past,'');
 const timed={summary:'Inspection Sunny Villa 2',calendarName:'Work',start:{dateTime:'2026-12-30T22:30:00Z'},end:{dateTime:'2026-12-30T23:00:00Z'}};
 const elapsed=rules.stateFor('a',properties,snapshot([timed]),now);assert.equal(elapsed.past,'2026-12-31');assert.equal(elapsed.due,'2027-01-28');
 assert.equal(rules.distance('2027-03-20','2027-04-17'),28);
});
test('manual last date is a reversible override and unavailable calendar is not called unbooked',()=>{
 const props={...properties,a:{...a,fields:{...a.fields,[last]:'2026-12-07'}}};
 const result=rules.stateFor('a',props,snapshot([event('Inspection Sunny Villa 2','2026-12-20')],'partial'),now);
 assert.equal(result.due,'2027-01-04');assert.match(result.bookingText,/not verified/);assert.equal(result.manual,'2026-12-07');
 const noMatch=rules.stateFor('a',properties,snapshot([],'unavailable','unavailable'),now);assert.equal(noMatch.due,'');assert.equal(noMatch.attention,true);
});
test('inspection settings round trip through sync without changing old fields or appearing in generic forms',()=>{
 const original={crm:{properties,clients:{},contractors:{}}};
 const entries=packSyncData(original,[]);const restored=unpackSyncData(entries,{}).food;
 assert.deepEqual(restored.crm.properties,properties);
 assert.ok(!fields.fields('properties',properties).includes(enabled));
 assert.equal(fields.merge('properties',a,'a',[{key:'Property Name',raw:'Updated villa',initial:'Sunny Villa 2',type:'string'}]).fields[enabled],true);
});
