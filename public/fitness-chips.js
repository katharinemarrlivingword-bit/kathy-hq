/* Make frequent activities, durations and Greek learning topics direct button choices.
   Keep the existing selects as the fitness controller's source of truth. */
(()=>{
 const page=document.getElementById('fitness'),q=id=>document.getElementById(id),choices=[];
 for(const [id,label,groupId] of [['fitnessActivity','Activity','fitnessActivityChoices'],['fitnessDuration','Time','fitnessDurationChoices'],['fitnessManualActivity','Activity completed','fitnessManualChoices'],['greekCategory','Greek topic','greekTopicChoices']]){
  const select=q(id),group=document.createElement('div');group.id=groupId;group.className='fitness-choice-chips';group.setAttribute('role','group');group.setAttribute('aria-label',label);
  const buttons=[];
  for(const option of select.options){
   const button=document.createElement('button');button.type='button';button.textContent=option.textContent;button.dataset.value=option.value;
   button.onclick=()=>{if(select.disabled)return;select.value=option.value;select.dispatchEvent(new Event('change',{bubbles:true}));update()};
   group.append(button);buttons.push(button);
  }
  (select.closest('label')||select).after(group);select.hidden=true;select.tabIndex=-1;
  choices.push({select,buttons});
  select.addEventListener('change',update);
  new MutationObserver(update).observe(select,{attributes:true,attributeFilter:['disabled']});
 }
 const minutes=q('fitnessManualMinutes'),quick=document.createElement('div');quick.id='fitnessTimeChoices';quick.className='fitness-choice-chips';quick.setAttribute('role','group');quick.setAttribute('aria-label','Minutes completed');
 for(const value of [5,10,20,30,60]){
  const button=document.createElement('button');button.type='button';button.textContent=value+' min';button.dataset.value=String(value);button.onclick=()=>{minutes.value=String(value);update()};quick.append(button);
 }
 (minutes.closest('label')||minutes).before(quick);minutes.addEventListener('input',update);
 function update(){
  for(const {select,buttons} of choices)for(const button of buttons){button.setAttribute('aria-pressed',String(select.value===button.dataset.value));button.disabled=select.disabled;}
  for(const button of quick.children)button.setAttribute('aria-pressed',String(minutes.value===button.dataset.value));
 }
 page.addEventListener('click',update);page.addEventListener('submit',update);page.addEventListener('screen-shown',update);
 q('fitnessAlreadyDone').addEventListener('click',()=>{update();if(!q('fitnessManualForm').hidden)q('fitnessManualChoices').querySelector('[aria-pressed="true"]')?.focus()});
 update();
})();
