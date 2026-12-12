(() => {
 const q=s=>document.querySelector(s);
 const notice=document.createElement('p');notice.id='savedNotice';notice.setAttribute('role','status');q('#noteEditor').before(notice);
 q('.cabinet-new-note').textContent='Note';
 q('#wishlist .cabinet-title').append(q('#newBank'));
 q('#today .cabinet-sidebar').insertAdjacentHTML('beforeend','<section class="paper pinned"><h3>Pinned notes</h3><ul data-cabinet-notes="today"></ul></section>');
 q('#today .hq-maintenance').insertAdjacentHTML('afterbegin','<button id="manageCal">Manage calendars</button>');
 q('#manageCal').onclick=()=>{show('calendar');q('#calendarManage').open=true};
 q('#home .cabinet-home-tiles').querySelector('[data-go="wishlist"]').remove();
 q('#home .cabinet-columns').before(q('#home .cabinet-home-tiles'));
 q('#home .cabinet-columns').replaceChildren(q('#home [aria-label="Home overview"]'),q('#home .cabinet-lined'));
 const brand=q('.today-brand');
 function update(){
   const page=q('.screen.active');
   brand.textContent=page.hasAttribute('data-work-page')?'Spit & Polish':'Kathy HQ ♡';
   if(page.id==='this-week')q('[data-screen="today"]').classList.add('active');
 }
 document.addEventListener('screen-shown',update,true);update();
 for(const id of ['inspections','changeovers']){
  const page=q('#'+id);
  const search=document.createElement('input');search.type='search';search.placeholder='Search by client or property';search.setAttribute('aria-label',search.placeholder);
  const link=document.createElement('a');
  link.className='action-button';link.target='_blank';link.rel='noopener';
  const label=id==='inspections'?'Inspection':'Changeover';
  link.textContent='+ '+label;link.href='https://calendar.google.com/calendar/render?action=TEMPLATE&text='+label;
  page.querySelector('h2').after(link,search);
  function filter(){for(const item of page.querySelectorAll('.task'))item.hidden=!item.textContent.toLowerCase().includes(search.value.trim().toLowerCase())}
  search.oninput=filter;new MutationObserver(filter).observe(page,{subtree:true,childList:true});
 }
})();
