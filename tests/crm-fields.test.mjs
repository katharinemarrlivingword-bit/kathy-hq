import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {packSyncData,unpackSyncData} from '../public/sync-data.js';
const rules=runInNewContext(readFileSync(new URL('../public/crm-field-rules.js',import.meta.url),'utf8')+'\nTinyCRMFields;');
const json=v=>JSON.parse(JSON.stringify(v));
const fixtures={
 clients:{
  'C001':{name:'One',fields:{'Client ID':'C001','Owner Name':'One',Email:'one@example.invalid',Active:false,Deposit:0,Notes:'',Empty:'',Spaces:'   '}},
  'C002':{name:'Two',fields:{'Client ID':'C002','Owner Name':'Two',Notes:'First line\nSecond line',Mobile:'0123456',Mixed:'Yes',Deposit:20}},
 },
 properties:{
  'P001':{name:'Sample property',fields:{'Property ID':'P001','Property Name':'Sample property','Client ID':'C001',Bedrooms:2,Pool:false}},
  'P002':{name:'Other property',fields:{'Property ID':'P002','Property Name':'Other property',Instructions:'Lock gate'}},
 },
 contractors:{
  'T001':{name:'Sample contractor',fields:{'Contractor ID':'T001','Company Name':'Sample contractor',Trade:'Electrician',Insured:false}},
  'T002':{name:'Other contractor',fields:{'Contractor ID':'T002','Company Name':'Other contractor',Email:'sample@example.invalid'}}
 }
};
test('Field union is per group; false and zero count; missing/whitespace-only values do not',()=>{
 const c=rules.fields('clients',fixtures.clients);
 for(const key of ['Client ID','Owner Name','Email','Active','Deposit','Notes','Mobile','Mixed'])assert.ok(c.includes(key),key);
 for(const key of ['Empty','Spaces','Pool','Trade'])assert.ok(!c.includes(key),key);
 const p=rules.fields('properties',fixtures.properties);
 assert.ok(p.includes('Client ID')&&p.includes('Pool')&&p.includes('Instructions')&&!p.includes('Email'));
 const t=rules.fields('contractors',fixtures.contractors);
 assert.ok(t.includes('Trade')&&t.includes('Insured')&&t.includes('Email')&&!t.includes('Pool'));
 assert.deepEqual(json(rules.fields('properties',{})),['Property Name','Property ID','Client ID']);
});
test('Existing account edit keeps record ID, original types, unshown values and metadata',()=>{
 const before=fixtures.clients.C001,copy=structuredClone(before);
 const next=rules.merge('clients',before,'C001',[
  {key:'Client ID',raw:'OTHER',initial:'C001',type:'string'},
  {key:'Email',raw:'new@example.invalid',initial:'one@example.invalid',type:'string'},
  {key:'Active',raw:'false',initial:'false',type:'boolean'},
  {key:'Deposit',raw:'0',initial:'0',type:'number'},
  {key:'Notes',raw:'',initial:'',type:'string'},
  {key:'Mobile',raw:'',initial:'',type:'string'},
 ]);
 assert.equal(next.fields['Client ID'],'C001');
 assert.equal(next.fields.Email,'new@example.invalid');
 assert.equal(next.fields.Active,false);
 assert.equal(next.fields.Deposit,0);
 assert.equal(next.fields.Empty,'');
 assert.equal(next.fields.Spaces,'   ');
 assert.equal(next.fields.Mobile,undefined);
 assert.deepEqual(before,copy);
});
test('Create and edit preserve typed numeric/boolean values and multi-line strings; no name or ID overwrite',()=>{
 const fields=rules.merge('contractors',null,'T003',[
  {key:'Company Name',raw:'New contractor',initial:'',type:'string'},
  {key:'Insured',raw:'false',initial:'',type:'boolean'},
  {key:'Trade',raw:'',initial:'',type:'string'}
 ]).fields;
 assert.equal(fields['Contractor ID'],'T003');
 assert.equal(fields.Insured,false);
 assert.equal(fields.Trade,undefined);
 assert.equal(rules.kind('clients','Deposit',fixtures.clients,null),'number');
 assert.equal(rules.kind('properties','Pool',fixtures.properties,fixtures.properties.P002),'boolean');
 assert.equal(rules.encode('0','number'),0);
 assert.throws(()=>rules.encode('no','boolean'));
 assert.throws(()=>rules.encode('infinite','number'));
 assert.equal(rules.encode('line one\nline two','string'),'line one\nline two');
 assert.equal(rules.relation('properties','Client ID'),'clients');
 assert.equal(rules.relation('clients','Property ID'),'properties');
 assert.equal(rules.relation('clients','Client ID'),null);
});
test('Account edits preserve all stable storage keys, property links and sync round-trip',()=>{
 const crm=structuredClone(fixtures);
 crm.clients.C001=json(rules.merge('clients',crm.clients.C001,'C001',[{key:'Owner Name',raw:'Renamed owner',initial:'One',type:'string'}]));
 const note={title:'Client history',lines:[{text:'Existing note',style:'text',checked:false}],pinned:false,edited:1,category:'client',relatedId:'C001'};
 const full={crm,notes:{history:note}};
 const round=unpackSyncData(packSyncData(full,[]));
 assert.deepEqual(json(round.food.crm),crm);
 assert.equal(round.food.crm.properties.P001.fields['Client ID'],'C001');
 assert.equal(round.food.notes.history.relatedId,'C001');
});

test('Client form prioritises essential fields and keeps optional legacy details available',()=>{
 const records={first:{fields:{'Owner Name':'Sample',Email:'x@example.invalid',Country:'Cyprus',Priority:'High',Language:'Greek',Type:'Owner',Status:'Active',_score:0,'Property ID':'P001'}},second:{fields:{Type:'Tenant',Status:' On hold ',Country:'UK'}}};
 const list=rules.orderedFields('clients',records);
 assert.deepEqual(json(list.slice(0,2)),['Owner Name','Client ID']);
 assert.ok(list.indexOf('Status')<list.indexOf('Country'));
 for(const field of ['Country','Priority','Language','_score']){assert.ok(list.includes(field));assert.equal(rules.clientOptional(field),true);}
 assert.deepEqual(json(rules.choices('clients','Type',records,null)),['Owner','Tenant']);
 assert.ok(rules.choices('clients','Status',records,null).includes(' On hold '));
 assert.equal(rules.choices('properties','Status',records,null),null);
 assert.equal(rules.choices('clients','Email',records,null),null);
 assert.deepEqual(json(rules.orderedFields('properties',fixtures.properties)),json(rules.fields('properties',fixtures.properties)));
});
