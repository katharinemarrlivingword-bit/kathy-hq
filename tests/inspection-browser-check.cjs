const {chromium}=require('playwright');
const {createPreview,fixture}=require('./preview-server.cjs');
const {readFileSync}=require('node:fs');const {runInNewContext}=require('node:vm');
const R=runInNewContext(readFileSync(require('node:path').join(__dirname,'../public/inspection-rules.js'),'utf8')+'\nTinyInspectionRules');
const assert=require('node:assert/strict');
(async()=>{
 const server=createPreview();await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium',headless:true,args:['--no-sandbox']});
  const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Asia/Nicosia'});
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  const today=R.dayFor(),last=R.addDays(today,-24),next=R.addDays(today,5);
  const event=(summary,date,location='')=>({summary,location,description:'',start:{date},end:{date:R.addDays(date,1)}});
  let historyRequests=0;
  await page.route('**/api/google-calendar/**',async route=>{
   const url=new URL(route.request().url());
   if(route.request().method()!=='GET')throw Error('Unexpected calendar write');
   if(url.pathname.endsWith('/feed'))return route.fulfill({json:{calendars:[{id:'sample',name:'Kathy Work'}]}});
   const past=url.searchParams.get('first')<today;
   if(past)historyRequests++;
   await route.fulfill({json:{name:'Kathy Work',events:past?[event('Inspection Example Villa 2',last)]:[event('Inspection Example Villa 2',next),event('Inspection Example Villa 20',next)]}});
  });
  const original={...fixture,crm:{...fixture.crm,properties:{p:{name:'Example Villa 2',fields:{'Property ID':'P-12','Client ID':'client-sample','Property Name':'Example Villa 2','Property Address':'12 Test Road'}},q:{name:'Example Villa 20',fields:{'Property ID':'P-13','Client ID':'client-sample','Property Name':'Example Villa 20'}}}}};
  await page.addInitScript(data=>{if(!localStorage.getItem('kathy_food_planning_v1'))localStorage.setItem('kathy_food_planning_v1',JSON.stringify(data));},original);
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  await page.locator('[data-screen=work]').click();await page.locator('[data-screen=properties]').click();
  const card=page.locator('.crm-card[data-record=p]');await card.locator('summary').first().click();
  await card.getByRole('checkbox',{name:'Inspection every 28 days'}).check();
  await card.locator('.inspection-due').filter({hasText:'in 4 days'}).waitFor({timeout:10000});
  assert.match(await card.locator('.inspection-booked').textContent(),/in 5 days.*1 day after due date/);
  assert.ok(historyRequests>=1);
  assert.ok(!(await page.locator('.crm-card[data-record=q] .inspection-badge').isVisible()));
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('kathy_food_planning_v1')));
  assert.equal(saved.crm.properties.p.fields._tinyInspectionRequired,true);
  assert.deepEqual(saved.crm.properties.q,original.crm.properties.q);
  assert.equal(saved.crm.properties.p.fields['Property Address'],'12 Test Road');
  await page.locator('#welcomePicture').click();assert.match(await page.locator('#inspectionWelcome').innerText(),/Example Villa 2.*in 4 days/);
  await page.locator('#inspectionWelcome').click();assert.ok(await page.locator('#inspectionTracker').isVisible());
  await page.locator('#inspectionTrackerList .inspection-list-row').click();await card.locator('input[type=date]').waitFor();
  await card.locator('input[type=date]').fill(R.addDays(today,-27));await card.locator('input[type=date]').dispatchEvent('change');
  assert.match(await card.locator('.inspection-due').innerText(),/tomorrow/);
  await page.reload();await page.locator('[data-screen=work]').click();await page.locator('[data-screen=properties]').click();
  await card.locator('summary').first().click();assert.ok(await card.getByRole('checkbox',{name:'Inspection every 28 days'}).isChecked());
  assert.match(await card.locator('.inspection-due').innerText(),/tomorrow/);
  await card.getByRole('checkbox',{name:'Inspection every 28 days'}).uncheck();await page.locator('#welcomePicture').click();assert.ok(!(await page.locator('#inspectionWelcome').isVisible()));
  assert.deepEqual(errors,[]);console.log('PASS tracked property, automatic date / booking comparison, mobile reminder, manual override and reload, disabling, untouched records and no JS errors');
 }finally{if(browser)await browser.close();await new Promise(r=>server.close(r));}
})().catch(err=>{console.error(err);process.exitCode=1;});
