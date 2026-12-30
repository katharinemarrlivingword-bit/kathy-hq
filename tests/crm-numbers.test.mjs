import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {packSyncData,unpackSyncData,mergeSyncData} from '../public/sync-data.js';
const source=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const r=runInNewContext(source('crm-field-rules.js')+'\n'+source('crm-number-rules.js')+'\nTinyCRMNumbers;');
const json=v=>JSON.parse(JSON.stringify(v));
const account=(idField,id,name,extra={})=>({name,fields:{[idField]:id,...extra}});
const fixture={
 clients:{C001:account('Client ID','C001','Sample One'),C009:account('Client ID','C009','Sample Nine'),'CLIab12cd34':account('Client ID','CLIab12cd34','Sample Random',{Email:'sample@example.invalid','Property ID':'PROab12cd34'}),'CLIba34cd12':account('Client ID','CLIba34cd12','Sample Random Two')},
 properties:{'P-099':account('Property ID','P-099','Sample Property',{'Client ID':'C009'}),'PROab12cd34':account('Property ID','PROab12cd34','Sample Random Property',{'Client ID':'CLIab12cd34'})},
 contractors:{T09:account('Contractor ID','T09','Sample Trade', {Active:false}),'CONab12cd34':account('Contractor ID','CONab12cd34','Sample Random Trade',{Balance:0})}
};
test('Existing validated sequences produce deterministic previews, preserve zero padding, and repair only the exact old random signature',()=>{
 const original=structuredClone(fixture);
 const c=r.plan('clients',fixture.clients);
 assert.equal(c.issue,'');assert.deepEqual(json(c.changes.map(x=>x.to)),['C010','C011']);assert.equal(c.next,'C012');
 assert.equal(r.plan('properties',fixture.properties).changes[0].to,'P-100');
 assert.equal(r.plan('contractors',fixture.contractors).changes[0].to,'T10');
 assert.deepEqual(fixture,original);
 assert.equal(r.allocateForCreate('clients',fixture.clients),'C010');
 assert.equal(c.createNext,'C010');
 const created={...fixture.clients,'crm-new':account('Client ID','C010','New client')};
 assert.equal(r.allocateForCreate('clients',created),'C011');
 assert.equal(r.plan('clients',created).changes[0].to,'C011');
 assert.equal(created.CLIab12cd34.fields['Client ID'],'CLIab12cd34');
 assert.throws(()=>r.apply('clients',created,c.changes),/changed/);
 const notes={client:{title:'Linked history',lines:[{text:'Keep me',style:'text',checked:false}],pinned:false,edited:1,category:'client',relatedId:'CLIab12cd34'}};
 const crm={...fixture,clients:json(r.apply('clients',fixture.clients,c.changes))};
 assert.equal(crm.clients.C009.fields['Client ID'],'C009');
 assert.equal(crm.clients.CLIab12cd34.fields['Client ID'],'C010');
 assert.equal(crm.clients.CLIab12cd34.fields.Email,'sample@example.invalid');
 assert.equal(crm.properties.PROab12cd34.fields['Client ID'],'CLIab12cd34');
 assert.equal(r.resolve('clients',crm.clients,'C010'),'CLIab12cd34');
 assert.equal(r.allocateForCreate('clients',crm.clients),'C012');
 const packed=unpackSyncData(packSyncData({crm,notes},[]));
 assert.equal(packed.food.notes.client.relatedId,'CLIab12cd34');
 assert.equal(packed.food.crm.clients.CLIab12cd34.fields['Client ID'],'C010');
 assert.deepEqual(json(r.reverse('clients',crm.clients,c.changes)),fixture.clients);
 assert.deepEqual(fixture,original);
});
test('Ambiguous formats, all-digit lookalikes, missing anchors and duplicate public numbers are not silently changed',()=>{
 const make=(key,id=key)=>[key,account('Client ID',id,key)];
 for(const pairs of [
  [make('C001'),make('OTHER-12'),make('CLIab12cd34')],
  [make('CLIab12cd34')],
  [make('C001'),make('CLI12345678')],
  [make('C001'),make('C02')],
  [make('C001'),make('C1')],
 ]){
   const records=Object.fromEntries(pairs),p=r.plan('clients',records);
   assert.ok(p.issue);assert.equal(p.changes.length,0);assert.equal(p.next,null);
 }
 const dup=Object.fromEntries([make('first','C001'),make('second','c001')]);
 assert.equal(r.plan('clients',dup).duplicates,true);
 assert.throws(()=>r.allocateForCreate('clients',dup,'C002'),/conflicting/);
 assert.equal(r.uniqueNumber('clients',dup,'c001'),false);
 assert.equal(r.allocateForCreate('clients',{},'C001'),'C001');
 assert.throws(()=>r.allocateForCreate('clients',{},''),/unique/);
});
test('An outdated correction cannot overwrite changes or an independently changed number',()=>{
 const records=fixture.clients,p=r.plan('clients',records);
 const changed={...records,C010:account('Client ID','C010','New account')};
 assert.throws(()=>r.apply('clients',changed,p.changes),/changed/);
 const applied=json(r.apply('clients',records,p.changes));
 applied.CLIab12cd34.fields['Client ID']='C014';
 assert.throws(()=>r.reverse('clients',applied,p.changes),/changed/);
});
test('Old and new public IDs import to the same permanent key; linked property references are resolved',()=>{
 const corrected=json(r.apply('clients',fixture.clients,r.plan('clients',fixture.clients).changes));
 const older={clients:{CLIab12cd34:account('Client ID','CLIab12cd34','Imported sample',{Extra:'New detail'})},properties:{'P-101':account('Property ID','P-101','New property',{'Client ID':'C010'})},contractors:{}};
 // Corrected record receives additional details without losing its public number.
 const next=r.mergeImport({...fixture,clients:corrected},older);
 assert.equal(next.clients.CLIab12cd34.fields['Client ID'],'C010');
 assert.equal(next.clients.CLIab12cd34.fields.Extra,'New detail');
 assert.equal(next.properties['P-101'].fields['Client ID'],'CLIab12cd34');
 assert.equal(Object.keys(next.clients).length,Object.keys(corrected).length);
 const newer=r.mergeImport(next,{clients:{C010:account('Client ID','C010','Updated sample')},properties:{},contractors:{}});
 assert.equal(newer.clients.CLIab12cd34.name,'Updated sample');
 assert.equal(newer.clients.C010,undefined);
 assert.throws(()=>r.mergeImport(next,{clients:{C010:account('Client ID','C010','Sample'),'CLIab12cd34':account('Client ID','CLIab12cd34','Sample')},properties:{},contractors:{}}),/same account/);
});
test('Concurrent offline creations retain both records, flag duplicate public numbers and do not allocate another automatically',()=>{
 const base=packSyncData({crm:{clients:{C001:account('Client ID','C001','Original')},properties:{},contractors:{}}},[]);
 const left=packSyncData({crm:{clients:{C001:account('Client ID','C001','Original'), 'crm-left':account('Client ID','C002','Device one')},properties:{},contractors:{}}},[]);
 const right=packSyncData({crm:{clients:{C001:account('Client ID','C001','Original'), 'crm-right':account('Client ID','C002','Device two')},properties:{},contractors:{}}},[]);
 const result=unpackSyncData(mergeSyncData(base,left,right).records).food.crm.clients;
 assert.equal(Object.keys(result).length,3);assert.equal(r.plan('clients',result).duplicates,true);
 assert.throws(()=>r.allocateForCreate('clients',result),/conflicting/);
});
