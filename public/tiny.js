(() => {
 const q=s=>document.querySelector(s);
 const notice=document.createElement('p');notice.id='savedNotice';notice.setAttribute('role','status');q('#noteEditor').before(notice);
 q('.cabinet-new-note').textContent='Note';
 q('#wishlist .cabinet-title').append(q('#newBank'));
 q('#today .cabinet-sidebar').insertAdjacentHTML('beforeend','<section class="paper pinned"><h3>Pinned notes</h3><ul data-cabinet-notes="today"></ul></section>');
 q('#home .cabinet-home-tiles').querySelector('[data-go="wishlist"]').remove();
 q('#home .cabinet-columns').before(q('#home .cabinet-home-tiles'));
 q('#home .cabinet-columns').replaceChildren(q('#home [aria-label="Home overview"]'),q('#home .cabinet-lined'));
 const home=q('#home');
 home.prepend(q('#oauthMessage'));
 const day=q('#today .cabinet-title');
 q('#home .cabinet-home-tiles').after(day);
 const side=q('#home [aria-label="Home overview"]');
 side.querySelector('.cabinet-focus').after(q('#today .hq-velvet-appointments'),q('#todayCalendarRecovery'));
 home.append(q('#today .hq-maintenance'));
 const queries=q('#monthEndQueryForm').closest('section');
 queries.classList.add('paper');
 q('#work').append(queries);

 // Place the agenda first while preserving existing elements and handlers.
 const homeTasks=q('#cabinetHomeToday').closest('section');
 const homeAppointments=q('#diaryEvents').closest('section');
 const homeSlot=document.createElement('div');
 const workSlot=document.createElement('div');
 homeSlot.className=workSlot.className='page-tools';
 const homeHeading=q('#home > .cabinet-title');
 homeHeading.before(day,homeTasks,homeAppointments,homeSlot);
 homeHeading.remove();
 q('#todayDiaryTitle span:not(.source)').textContent='Today’s appointments';
 q('#focusDiary').closest('section').querySelector('h3').firstChild.textContent='Today’s appointments';
 q('#focusDiary').closest('section').after(workSlot);
 const globalSearch=q('.findBar');
 const shared=[q('#capture'),q('#captureStatus'),q('.operations')];
 // Keep each page's existing search element and its event handlers at the end of its content.
 const taskSearch=q('#all-tasks .cabinet-search');
 if(taskSearch)q('#all-tasks').append(taskSearch);
 for(const id of ['noteSearch','bankSearch']){
   const field=q('#'+id);
   if(field)field.parentElement.append(field);
 }
 for(const region of document.querySelectorAll('.crm-directory')){
   const field=region.querySelector('input[type=search]');
   if(field)region.append(field);
 }
 const anchors=shared.map(node=>{
   const anchor=document.createComment('shared page control');
   node.before(anchor);
   return anchor;
 });
 q('#all-work-tasks').setAttribute('data-work-page','');
 home.append(q('#home .cabinet-home-tiles'));
 const brand=q('.today-brand');
 function update(){
   const page=q('.screen.active');
   if(page.id==='all-work-tasks')document.querySelectorAll('.bottom [data-screen]').forEach(button=>{
     const active=button.dataset.screen===page.id;button.classList.toggle('active',active);
     if(active)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');
   });
   const slot=page.id==='home'?homeSlot:page.id==='work'?workSlot:null;
   if(page.id==='home'){
     day.before(shared[0],shared[1]);
     homeSlot.append(shared[2]);
   } else if(slot)shared.forEach(node=>slot.append(node));
   else shared.forEach((node,i)=>anchors[i].after(node));
   page.append(globalSearch);
   brand.textContent=page.hasAttribute('data-work-page')?'Spit & Polish':'Kathy HQ ♡';

 }
 document.addEventListener('screen-shown',update,true);update();
 for(const id of ['inspections','changeovers']){
  const page=q('#'+id);
  const search=document.createElement('input');search.type='search';search.placeholder='Search by client or property';search.setAttribute('aria-label',search.placeholder);
  const link=document.createElement('a');
  link.className='action-button';link.target='_blank';link.rel='noopener';
  const label=id==='inspections'?'Inspection':'Changeover';
  link.textContent='+ '+label;link.href='https://calendar.google.com/calendar/render?action=TEMPLATE&text='+label;
  page.querySelector('h2').after(link);
  page.insertBefore(search, page.contains(globalSearch)?globalSearch:null);
  function filter(){for(const item of page.querySelectorAll('.task'))item.hidden=!item.textContent.toLowerCase().includes(search.value.trim().toLowerCase())}
  search.oninput=filter;new MutationObserver(filter).observe(page,{subtree:true,childList:true});
 }
})();
