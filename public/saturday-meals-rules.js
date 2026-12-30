/* Local search: no AI calls or external services. All starter recipes are original. */
(function(root){
 const starters=[
 ['Lemon and herb chicken','Mediterranean Greek Cyprus oven chicken easy','2 chicken breasts|2 lemons|4 potatoes|2 tbsp olive oil|1 tsp oregano','Cut potatoes into wedges and toss with oil and oregano. Roast with the chicken and lemon at 200°C until cooked through.'],
 ['Tomato and spinach pasta','Italian vegetarian pasta quick','200 g pasta|1 can chopped tomatoes|100 g spinach|2 cloves garlic|30 g parmesan','Cook the pasta. Simmer garlic and tomatoes, stir in spinach, then mix with pasta and parmesan.'],
 ['Halloumi and roasted vegetables','Cypriot Mediterranean vegetarian air fryer','200 g halloumi|1 courgette|2 peppers|1 lemon|1 tbsp olive oil','Slice vegetables and toss with oil. Roast or air fry until tender. Add sliced halloumi near the end and finish with lemon.'],
 ['Easy chicken curry','Indian chicken rice mild curry','2 chicken breasts|1 can coconut milk|2 tbsp curry paste|150 g rice|1 pepper','Cook rice. Fry sliced chicken and pepper, stir in curry paste and coconut milk, and simmer until chicken is cooked through.'],
 ['Tuna and sweetcorn jacket potato','British potato microwave tuna','2 potatoes|1 can tuna|1 can sweetcorn|2 tbsp mayonnaise','Microwave or bake potatoes until soft. Mix drained tuna and sweetcorn with mayonnaise and spoon into potatoes.'],
 ['Salmon with lemon rice','Mediterranean fish salmon rice oven','2 salmon fillets|150 g rice|1 lemon|100 g peas','Cook rice and peas. Bake salmon with lemon at 200°C until cooked through. Serve together.'],
 ['Chickpea and tomato stew','Mediterranean vegan chickpeas beans hob','1 can chickpeas|1 can chopped tomatoes|1 carrot|1 tsp paprika|2 tbsp olive oil','Fry chopped carrot in oil. Add paprika, tomatoes and drained chickpeas. Simmer until tender.'],
 ['Chicken fajita wraps','Mexican chicken pepper wraps easy','2 chicken breasts|2 peppers|4 wraps|1 tsp fajita seasoning|100 g yoghurt','Fry sliced chicken and peppers with seasoning until cooked through. Serve in wraps with yoghurt.'],
 ['Mushroom and cheese omelette','eggs vegetarian quick British cheese','4 eggs|150 g mushrooms|50 g cheese|1 tsp butter','Fry sliced mushrooms in butter. Pour beaten eggs over them, add cheese, and cook until set.'],
 ['Pesto chicken traybake','Italian chicken potatoes tomato easy oven','2 chicken breasts|300 g baby potatoes|200 g tomatoes|2 tbsp pesto','Toss potatoes and tomatoes with pesto. Add chicken and roast at 200°C until chicken and potatoes are cooked.'],
 ['Sesame vegetable noodles','Asian vegetarian noodles stir fry easy','200 g noodles|1 carrot|1 pepper|100 g broccoli|2 tbsp soy sauce|1 tsp sesame oil','Cook noodles. Stir-fry sliced vegetables, add noodles, soy sauce and sesame oil.'],
 ['Sausage and apple traybake','British oven sausage apple potato','4 sausages|2 apples|4 potatoes|1 tbsp olive oil','Slice apples and potatoes. Toss with oil and bake with sausages at 200°C until thoroughly cooked.'],
 ['Greek-style feta and bean salad','Greek Cypriot vegetarian beans salad no cook','1 can butter beans|100 g feta|2 tomatoes|1 cucumber|1 lemon|1 tbsp olive oil','Drain beans. Chop tomatoes, cucumber and feta. Mix with lemon and olive oil.'],
 ['Easy fish tacos','Mexican fish wraps salad','2 white fish fillets|4 wraps|1 lime|1 lettuce|100 g yoghurt','Cook fish until thoroughly cooked. Flake into wraps with lettuce, lime and yoghurt.'],
 ['Creamy mushroom rice','vegetarian rice mushrooms hob easy','150 g rice|200 g mushrooms|100 ml cream|1 tbsp butter|30 g cheese','Cook rice. Fry mushrooms in butter, add cream and cheese, then stir through the rice.'],
 ['Chicken souvlaki pitta','Cypriot Greek chicken barbecue pitta','2 chicken breasts|2 pitta breads|1 lemon|1 tsp oregano|100 g yoghurt','Toss chicken pieces with lemon and oregano. Grill or pan-fry until cooked through. Fill pittas with chicken and yoghurt.']
,
 ['Thai-style coconut chicken','Thai coconut chicken curry lime rice spicy creamy hob','2 chicken breasts|1 can coconut milk|2 tsp Thai curry paste|1 pepper|150 g rice|1 lime','Cook the rice. Fry sliced chicken and pepper, stir in curry paste and coconut milk, and simmer until the chicken is thoroughly cooked. Finish with lime.'],
 ['Spanish-style chorizo and butter beans','Spanish Mediterranean chorizo sausage beans smoky tomato hob','150 g cooking chorizo|1 can butter beans|1 can chopped tomatoes|1 pepper|1 tsp smoked paprika','Fry sliced chorizo and pepper. Add beans, tomatoes and paprika. Simmer until the sausage is thoroughly cooked and the sauce thickens.'],
 ['Turkish-style aubergine and yoghurt','Turkish Cyprus Mediterranean vegetarian aubergine garlic yoghurt oven','2 aubergines|150 g Greek yoghurt|1 clove garlic|1 tbsp olive oil|1 lemon|2 pitta breads','Slice aubergines and roast with oil until tender. Mix yoghurt with garlic and lemon. Serve together with warm pitta.'],
 ['Lebanese-inspired chicken and couscous','Lebanese Middle Eastern chicken couscous cumin lemon easy','2 chicken breasts|150 g couscous|1 lemon|1 tsp cumin|1 cucumber|1 tbsp olive oil','Cook couscous according to the packet. Coat chicken in oil, cumin and lemon; pan-fry until thoroughly cooked. Stir diced cucumber through the couscous.'],
 ['French-style mustard chicken','French creamy chicken mustard potato comfort oven','2 chicken breasts|150 ml cream|1 tbsp Dijon mustard|4 potatoes|100 g green beans','Roast potato wedges. Pan-fry chicken until thoroughly cooked, then stir cream and mustard into the pan to make a sauce. Cook green beans and serve.'],
 ['Sweet chilli salmon and noodles','Asian Chinese-style fish salmon sweet chilli noodles spicy','2 salmon fillets|200 g noodles|2 tbsp sweet chilli sauce|1 carrot|100 g broccoli','Brush salmon with sweet chilli sauce and bake until cooked through. Cook noodles and stir-fry sliced vegetables; toss together.'],
 ['Honey and mustard sausages','British sausage honey mustard traybake comfort potatoes air fryer oven','4 sausages|4 potatoes|2 carrots|1 tbsp honey|1 tbsp mustard','Cut potatoes and carrots into small wedges. Mix honey and mustard, coat sausages and roast with vegetables until everything is tender and sausages are thoroughly cooked.'],
 ['Tomato and mozzarella gnocchi','Italian pasta gnocchi vegetarian comfort cheese oven','400 g gnocchi|1 can chopped tomatoes|125 g mozzarella|1 tsp dried basil','Simmer tomatoes and basil. Cook gnocchi according to the packet, mix with the sauce, top with mozzarella and grill until melted.'],
 ['Crispy chickpea pitta','Greek Cypriot vegetarian chickpeas wraps paprika yoghurt air fryer','1 can chickpeas|2 pitta breads|100 g yoghurt|1 cucumber|1 tsp paprika|1 tbsp olive oil','Drain and dry chickpeas, toss with oil and paprika and air-fry until crisp. Fill warm pitta with chickpeas, cucumber and yoghurt.'],
 ['Cheesy broccoli potato bake','British vegetarian potato broccoli cheese comfort oven','4 potatoes|1 broccoli|150 g cheddar|150 ml cream|1 tsp mustard','Thinly slice potatoes and steam broccoli briefly. Layer in an oven dish with cream, mustard and cheese. Bake until potatoes are tender and the top is golden.'],
 ['Prawn and garlic spaghetti','Italian seafood prawn garlic pasta lemon hob quick','200 g spaghetti|200 g prawns|2 cloves garlic|1 lemon|1 tbsp olive oil|100 g cherry tomatoes','Cook spaghetti. Fry garlic and tomatoes, add prawns and cook thoroughly. Toss with pasta and lemon.'],
 ['Chicken and pineapple rice','Chinese-inspired Asian chicken rice pineapple sweet savoury hob','2 chicken breasts|150 g rice|1 pepper|150 g pineapple|2 tbsp soy sauce','Cook rice. Stir-fry diced chicken and pepper until the chicken is thoroughly cooked. Add pineapple and soy sauce, then toss with the rice.'],
 ['Spiced lentil and sweet potato bowls','Indian-inspired vegetarian vegan lentils sweet potato cumin curry','2 sweet potatoes|1 can lentils|1 tsp cumin|1 tsp paprika|1 lemon|1 tbsp olive oil','Cube sweet potatoes, toss with oil and spices and roast. Heat drained lentils, mix with potatoes and lemon, and serve.'],
 ['Chicken and avocado quesadillas','Mexican chicken cheese avocado tortilla wraps crispy','2 chicken breasts|4 tortillas|100 g cheese|1 avocado|1 tsp fajita seasoning','Fry seasoned sliced chicken until thoroughly cooked. Fill tortillas with chicken and cheese, fold and toast in a pan. Serve with sliced avocado.'],
 ['Mediterranean lemon orzo','Greek Mediterranean vegetarian lemon pasta orzo feta spinach','200 g orzo|100 g spinach|100 g feta|1 lemon|1 tbsp olive oil','Cook orzo according to the packet. Stir spinach through the hot pasta until wilted, then add crumbled feta, lemon and oil.'],
 ['Apple and cinnamon pancakes','British brunch breakfast apple cinnamon sweet pancakes hob','1 apple|150 g flour|1 egg|200 ml milk|1 tsp cinnamon|1 tsp baking powder','Mix flour, egg, milk, cinnamon and baking powder into a batter. Stir in grated apple. Cook small pancakes in a lightly oiled pan until cooked through on both sides.']
 ].map(([title,tags,ingredients,method],i)=>({id:'tiny-saturday-'+(i+1),title,tags,ingredients:ingredients.split('|').join('\n'),method,starter:true}));
 const norm=x=>String(x??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const words=x=>norm(x).split(/[^\p{L}\p{N}]+/u).filter(w=>w.length>2&&!['the','and','with','some','for','want','fancy','cooking','like','meal','please'].includes(w));
 const lines=r=>(Array.isArray(r.ingredients)?r.ingredients:String(r.ingredients||'').split(/\r?\n/)).map(x=>String(x).trim()).filter(Boolean).slice(0,100);
 const combined=(saved=[])=>{
  const map=new Map(starters.map(r=>[r.id,r]));
  for(const r of saved){if(r&&typeof r.title==='string'&&r.id&&lines(r).length)map.set(r.id,r)}
  return [...map.values()];
 };
 const rank=(query,saved=[],favouritesOnly=false)=>{
  const terms=words(query),fav=saved.filter(r=>r.favourite),favWords=new Set(fav.flatMap(r=>words([r.title,r.tags,lines(r).join(' ')].join(' '))));
  return combined(saved).filter(r=>!favouritesOnly||r.favourite).map((r,index)=>{
   const name=norm(r.title),body=norm([r.title,r.tags,lines(r).join(' ')].join(' '));
   let hits=0,score=r.favourite?8:0;
   for(const token of terms){if(body.includes(token)){hits++;score+=30+(name.includes(token)?40:0)}}
   score+=words(r.tags).filter(x=>favWords.has(x)).length*2;
   return {recipe:r,hits,score,index};
  }).sort((a,b)=>b.hits-a.hits||b.score-a.score||a.index-b.index).slice(0,favouritesOnly&&!terms.length?100:6);
 };
 function weekFor(date=new Date()){
  const d=new Date(date);d.setHours(12,0,0,0);d.setDate(d.getDate()+((6-d.getDay()+7)%7));
  const saturday=new Date(d);d.setDate(d.getDate()-5);
  const key=x=>[x.getFullYear(),String(x.getMonth()+1).padStart(2,'0'),String(x.getDate()).padStart(2,'0')].join('-');
  return {week:key(d),saturday:key(saturday)};
 }
 function selection(recipe,checked=[]){
  return {recipeId:recipe.id,title:recipe.title,ingredients:lines(recipe).map((line,i)=>({line,inKitchen:!!checked[i],bought:false}))};
 }
 root.TinySaturday={starters,lines,rank,weekFor,selection};
 if(typeof module!=='undefined')module.exports=root.TinySaturday;
})(globalThis);
