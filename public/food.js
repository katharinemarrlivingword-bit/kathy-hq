const notesFoodActions = {};
const addInboxItemToOtherShopping = (() => {
  const key = 'kathy_food_planning_v1';
  const meals = [{ id: 'brunch', label: 'Brunch' }, { id: 'dinner', label: 'Dinner' }];
  const element = id => document.getElementById(id);
  const byDate = (date, days) => {
    const next = new Date(date);
    next.setDate(next.getDate() + days);
    return next;
  };
  const localDate = value => new Date(value + 'T12:00:00');
  const today = new Date();
  const thisMonday = startOfWeek(today);
  const startWeek = today.getDay() === 0 ? byDate(thisMonday, 7) : thisMonday;
  let selectedWeek = dateKey(startWeek);
  let savingPlan = false;
  let recipeId;
  let recipeNoteId;
  let recipeRequest;
  let photoCheckedFor;
  const mealEditors = new Map();
  let state;
  let savedData;
  let storageReadFailed = false;

  try {
    savedData = localStorage.getItem(key);
    state = JSON.parse(savedData || '{}');
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new Error('Invalid food data.');
  } catch {
    state = {};
    storageReadFailed = true;
  }
  state = { weeks: {}, recipes: [], cupboard: '', shopping: {}, ...state };

  function save(message, target, nextState = state) {
    const status = typeof target === 'string' ? element(target) : target;
    try {
      if (storageReadFailed) {
        status.textContent = 'Saved food data could not be read. Your existing data was kept.';
        return false;
      }
      if (localStorage.getItem(key) !== savedData) {
        status.textContent = 'Newer saved changes were found. Review the saved data before saving again.';
        showNewerFoodData();
        return false;
      }
      const snapshot = JSON.stringify(nextState);
      localStorage.setItem(key, snapshot);
      savedData = snapshot;
      state = nextState;
      status.textContent = message;
      document.dispatchEvent(new Event('kathy-local-save'));
      return true;
    } catch {
      status.textContent = 'Storage is unavailable in this browser.';
      return false;
    }
  }

  function showNewerFoodData() {
    element('savedDataWarning').hidden = false;
    element('savedDataWarning').querySelector('p').textContent='HQ found newer saved changes. Your edits are still here. Copy any unsaved work before loading the newer version.';
    element('backupNewer').hidden = false;
    const categories = { notes: 'notes', crm: 'work records', weeks: 'meal plans', recipes: 'saved recipes', cupboard: 'cupboard staples',
      shopping: 'shopping lists', groceryChecks: 'grocery checkmarks' };
    try {
      const previous = JSON.parse(savedData || '{}');
      const latest = JSON.parse(localStorage.getItem(key) || '{}');
      const changed = Object.entries(categories).filter(([field]) =>
        JSON.stringify(previous[field]) !== JSON.stringify(latest[field])).map(([, label]) => label);
      element('backupNewerSummary').textContent = changed.length ? 'Saved changes in ' + changed.join(', ') + '.' : '';
    } catch {
      element('backupNewerSummary').textContent = '';
    }
  }


  const warning=element('savedDataWarning');
  const review=warning.querySelector('button');
  review.removeAttribute('data-go');
  review.textContent='Review saved changes';
  review.onclick=()=>{
    show('backup');
    element('backupNewer').scrollIntoView({block:'center'});
  };
  function clearWarning(){
    warning.hidden=true;
    element('backupNewer').hidden=true;
  }
  function planValues(){
    return JSON.stringify([...element('foodPlanForm').querySelectorAll('input,textarea,select')].map(e=>[e.value,e.checked]));
  }
  let originalPlan;
  async function checkSavedCopy(){
    if(localStorage.getItem(key)===savedData){clearWarning();return;}
    try {
      const {packSyncData}=await import('./sync-data.js?v=saturday-2');
      const raw=localStorage.getItem(key);
      if(raw===savedData){clearWarning();return;}
      if(!raw||storageReadFailed)throw Error();
      const next=JSON.parse(raw);
      packSyncData(next,[]);
      if(!Object.keys(next).length)throw Error();
      const detail={food:true,inbox:false};
      if(document.dispatchEvent(new CustomEvent('kathy-sync-apply',{cancelable:true,detail}))){
        document.dispatchEvent(new CustomEvent('kathy-sync-applied',{detail}));
        return;
      }
      showNewerFoodData();
    } catch {
      showNewerFoodData();
      warning.querySelector('p').textContent='HQ could not check the saved copy. Keep this page open and copy any unfinished work before reloading.';
    }
  }
  window.addEventListener('storage',event=>{
    if(event.key===key||event.key===null)checkSavedCopy();
  });
  document.addEventListener('kathy-data-restored',checkSavedCopy);
  window.addEventListener('focus',checkSavedCopy);
  let retry;
  function retryWhenIdle(){
    if(warning.hidden)return;
    clearTimeout(retry);
    retry=setTimeout(checkSavedCopy,350);
  }
  for(const name of ['input','change','click','focusout'])document.addEventListener(name,retryWhenIdle,true);

  document.addEventListener('kathy-sync-apply', event => {
    if (!event.detail.food) return;
    if (savingPlan || recipeRequest || originalPlan!==planValues() ||
        !element('saturdayOwnForm').hidden || document.querySelector('#saturdayResults .saturday-ingredient-review') ||
        [...document.querySelectorAll('.shop form input, #monthEndQueryInput')].some(input=>input.value.trim()) ||
        document.querySelector('.crm-directory form:not([hidden])') ||
 document.querySelector('#food .meal-fields:not([hidden]), #foodRecipeForm:not([hidden])') ||
        element('cupboardItems').value.trim() !== String(state.cupboard ?? '').trim() ||
        element('otherShoppingItems').value.trim() !== (state.shopping[otherShoppingKey()] || '').trim()) event.preventDefault();
  });

  document.addEventListener('kathy-sync-applied', () => {
    const stored = localStorage.getItem(key);
    if (stored === savedData) return;
    clearWarning();
    state = { weeks: {}, recipes: [], cupboard: '', shopping: {}, ...JSON.parse(stored || '{}') };
    savedData = stored;
    storageReadFailed = false;
    element('cupboardItems').value = state.cupboard;
    renderRecipes();
    renderWeek();
    renderOtherShopping();
    renderShoppingArchive();
    renderGroceries();
  });

  function weekLabel(date) {
    const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
    const first = localDate(date);
    return format.format(first) + ' – ' + format.format(byDate(first, 6));
  }

  function selectWeek(date) {
    selectedWeek = date;
    element('foodPlanStatus').textContent = '';
    renderWeek();
    renderOtherShopping();
  }

  function recipeFor(plan) {
    if (!plan?.name) return undefined;
    if (plan.recipeId) return state.recipes.find(recipe => recipe.id === plan.recipeId);
    const name = plan.name.trim().toLowerCase();
    const matches = state.recipes.filter(recipe => recipe.title.trim().toLowerCase() === name);
    return matches.length === 1 ? matches[0] : undefined;
  }

  function mealSearchText(value) {
    return (value || '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  }

  function importedIngredients(recipe) {
    const portions = Number(element('foodPortions').value);
    const factor = portions / recipe.servings;
    if (!Number.isFinite(factor) || factor <= 0 || factor === 1) return recipe.ingredients.join('\n');

    const fractions = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' };
    const amount = String.raw`(?:\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?)`;
    const units = String.raw`(?:kg|g|mg|ml|l|oz|lb|cups?|tablespoons?|teaspoons?|tbsp|tsp)\b`;
    const leading = new RegExp(String.raw`^(${amount})(?:\s*[-–]\s*(${amount}))?(?=\s|$|${units})`, 'i');
    const conversion = new RegExp(String.raw`^(\s*${units}\.?\s*\()(${amount})(?=\s*${units})`, 'i');
    function scale(value, decimal = false) {
      const quantity = value.split(/\s+/).reduce((sum, part) => {
        const [top, bottom] = part.split('/');
        return sum + (bottom ? Number(top) / Number(bottom) : Number(top));
      }, 0) * factor;
      if (!Number.isFinite(quantity) || quantity <= 0) return value;
      if (decimal) return String(Math.round(quantity * 100) / 100 || quantity);
      const whole = Math.floor(quantity);
      for (const denominator of [2, 3, 4, 8, 16]) {
        const numerator = Math.round((quantity - whole) * denominator);
        if (Math.abs(quantity - whole - numerator / denominator) > 0.00001) continue;
        if (numerator === 0 || numerator === denominator) return String(Math.round(quantity));
        return (whole ? whole + ' ' : '') + numerator + '/' + denominator;
      }
      return String(Math.round(quantity * 100) / 100 || quantity);
    }
    return recipe.ingredients.map(line => {
      const normalized = line.replace(/[¼½¾⅓⅔⅛⅜⅝⅞]/g, fraction => ' ' + fractions[fraction]).trimStart();
      const match = leading.exec(normalized);
      if (!match) return line;
      const rest = normalized.slice(match[0].length).replace(conversion, (_, prefix, quantity) => prefix + scale(quantity));
      const metric = /^\s*(?:kg|g|mg|ml|l)\b/i.test(rest);
      return scale(match[1], metric) + (match[2] ? '–' + scale(match[2], metric) : '') + rest;
    }).join('\n');
  }

  function mealDisplayName(entry, recipe) {
    return (entry?.where === 'out' && recipe?.restaurant) || recipe?.title || entry?.name;
  }

  function isBlankMeal(entry, name) {
    return Boolean(entry?.blank) || name?.trim().toLowerCase() === 'none' || (!name && entry?.where !== 'out');
  }

  function addMeal(day, meal, savedPlan) {
    const savedRecipe = recipeFor(savedPlan);
    const plan = isBlankMeal(savedPlan, mealDisplayName(savedPlan, savedRecipe))
      ? { name: '', where: 'home', blank: true } : savedPlan;
    const fields = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = meal.label;
    const slot = day + '-' + meal.id;
    fields.id = 'meal-' + slot;
    fields.className = 'meal-fields';
    fields.hidden = true;
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'meal-preview';
    preview.dataset.meal = meal.id;
    preview.setAttribute('aria-controls', fields.id);
    preview.setAttribute('aria-expanded', 'false');
    preview.onclick = () => {
      fields.hidden = !fields.hidden;
      preview.setAttribute('aria-expanded', String(!fields.hidden));
      if (!fields.hidden) setEditorOpen(true);
    };
    let replacing = false;
    const replaceMeal = document.createElement('button');
    replaceMeal.type = 'button';
    replaceMeal.className = 'meal-replace';
    replaceMeal.hidden = !plan?.name && plan?.where !== 'out';
    replaceMeal.textContent = 'Replace meal';
    replaceMeal.setAttribute('aria-controls', fields.id);
    replaceMeal.onclick = () => {
      replacing = !replacing;
      clearTimeout(draftTimer);
      draftImport = undefined;
      Object.keys(previewValues).forEach(field => delete previewValues[field]);
      importStatus.textContent = '';
      loadMeal(replacing ? undefined : recipeFor(plan), replacing ? '' : plan?.name, replacing ? undefined : plan?.recipeId);
      setWhere(replacing ? 'home' : plan?.where || 'home');
      replaceMeal.textContent = replacing ? 'Cancel replacement' : 'Replace meal';
      fields.hidden = false;
      preview.setAttribute('aria-expanded', 'true');
      setEditorOpen(true);
      recipeChoices.open = replacing;
      renderPreview(plan);
      if (replacing) search.focus();
      else replaceMeal.focus();
    };
    const editor = document.createElement('div');
    editor.className = 'stack meal-editor';
    editor.hidden = true;
    const deleteMeal = document.createElement('button');
    deleteMeal.type = 'button';
    deleteMeal.className = 'meal-delete';
    deleteMeal.textContent = 'Delete from DB';
    editor.append(deleteMeal);
    const inputs = {};
    for (const [field, label, rows] of [
      ['source', 'Online recipe link (optional)'],
      ['title', 'Meal name'],
      ['ingredients', 'Ingredients', 5],
      ['method', 'Instructions', 4],
      ['restaurant', 'Restaurant name (optional)'],
      ['location', 'Restaurant location'],
    ]) {
      const fieldLabel = document.createElement('label');
      fieldLabel.textContent = label;
      const input = document.createElement(rows ? 'textarea' : 'input');
      input.name = slot + '-' + (field === 'title' ? 'name' : field);
      if (rows) input.rows = rows;
      if (field === 'source') input.inputMode = 'url';
      if (field === 'ingredients') input.placeholder = 'One ingredient per line';
      inputs[field] = input;
      fieldLabel.append(input);
      editor.append(fieldLabel);
    }
    const recipeLink = document.createElement('a');
    recipeLink.className = 'action-button';
    recipeLink.textContent = 'Open recipe website';
    recipeLink.target = '_blank';
    recipeLink.rel = 'noopener noreferrer';
    const importDetails = document.createElement('button');
    importDetails.type = 'button';
    importDetails.textContent = 'Import ingredients and instructions';
    const importStatus = document.createElement('p');
    importStatus.className = 'note task-action-message';
    importStatus.setAttribute('role', 'status');
    inputs.source.closest('label').after(importDetails, recipeLink, importStatus);
    const saveMeal = document.createElement('button');
    saveMeal.type = 'button';
    saveMeal.onclick = () => finishMeal();
    editor.append(saveMeal);

    const enterMeal = document.createElement('button');
    enterMeal.type = 'button';
    const updateMealLabel = () => {
      const title = inputs.title.value.trim() || inputs.restaurant.value.trim();
      enterMeal.textContent = title ? 'Edit meal · ' + title : 'Add a meal';
    };
    enterMeal.setAttribute('aria-expanded', 'false');
    function setEditorOpen(open) {
      editor.hidden = !open;
      enterMeal.setAttribute('aria-expanded', String(open));
    }
    enterMeal.onclick = () => {
      setEditorOpen(editor.hidden);
      if (!editor.hidden) inputs.title.focus();
    };
    inputs.title.oninput = updateMealLabel;
    inputs.restaurant.oninput = updateMealLabel;

    let savedRecipeId;
    let initial;
    const readDetails = () => Object.fromEntries(Object.entries(inputs).map(([field, input]) => [field, input.value.trim()]));
    function loadMeal(recipe, name = '', recipeId = recipe?.id) {
      savedRecipeId = recipeId;
      deleteMeal.hidden = !recipe;
      for (const [field, input] of Object.entries(inputs)) {
        input.value = recipe?.[field] || (field === 'title' ? name : '');
      }
      initial = readDetails();
      updateMealLabel();
    }
    const recipe = recipeFor(plan);
    loadMeal(recipe, plan?.name, recipe?.id || plan?.recipeId);

    const recipeChoices = document.createElement('details');
    const recipeSummary = document.createElement('summary');
    recipeSummary.textContent = 'Choose a meal';
    const searchLabel = document.createElement('label');
    searchLabel.textContent = 'Meal, restaurant, location or ingredient';
    const search = document.createElement('input');
    search.type = 'search';
    searchLabel.append(search);
    search.onkeydown = event => {
      if (event.key === 'Enter' && !event.isComposing) event.preventDefault();
    };
    const browse = document.createElement('button');
    browse.type = 'button';
    browse.className = 'browse-meals';
    browse.textContent = 'All meals and restaurants';
    browse.setAttribute('aria-pressed', 'false');
    const searchStatus = document.createElement('p');
    searchStatus.className = 'note task-action-message';
    searchStatus.setAttribute('role', 'status');
    const recipeButtons = document.createElement('div');
    recipeButtons.className = 'choice-buttons';
    recipeChoices.append(recipeSummary, searchLabel, browse, searchStatus, recipeButtons);

    const where = document.createElement('input');
    where.type = 'hidden';
    where.name = slot + '-where';
    where.value = plan?.where || 'home';
    const locationStatus = document.createElement('p');
    locationStatus.className = 'note task-action-message';
    locationStatus.setAttribute('role', 'status');
    deleteMeal.onclick = () => {
      deleteRecipe(savedRecipeId, locationStatus);
      if (deleteMeal.hidden) preview.focus();
    };
    let draftImport;
    let draftTimer;
    const previewValues = {};
    function requestDraft(link) {
      if (draftImport?.link === link) return draftImport.result;
      const result = fetchRecipeLink(link).then(result => result.ok ? result.data : null, () => null);
      draftImport = { link, result };
      return result;
    }
    async function importIntoEditor(link) {
      if (!fields.isConnected || where.value === 'out') return;
      importStatus.textContent = 'Importing recipe details…';
      const recipe = await requestDraft(link);
      if (!fields.isConnected || secureUrl(inputs.source.value) !== link || where.value === 'out') return;
      if (!recipe) {
        draftImport = undefined;
        importStatus.textContent = 'This link couldn’t be read. You can enter the recipe below.';
        return;
      }
      for (const [field, value] of Object.entries({
        title: recipe.title,
        ingredients: importedIngredients(recipe),
        method: (recipe.instructions || []).join('\n'),
      })) {
        if (!inputs[field].value.trim() || inputs[field].value === previewValues[field]) {
          inputs[field].value = previewValues[field] = value;
        }
      }
      updateMealLabel();
      if (recipe.ingredients.length && recipe.instructions?.length && inputs.title.value.trim() &&
          !Object.values(inputs).some(input => input !== inputs.source && input === document.activeElement)) {
        await finishMeal(recipe);
        return;
      }
      const parts = [recipe.ingredients.length && 'ingredients', recipe.instructions?.length && 'instructions'].filter(Boolean);
      importStatus.textContent = parts.length ? 'Imported ' + parts.join(' and ') + '. Review before saving.'
        : 'No ingredients or instructions were found. You can enter them below.';
    }
    importDetails.onclick = () => {
      clearTimeout(draftTimer);
      const link = secureUrl(inputs.source.value);
      if (link) importIntoEditor(link);
    };
    function updateMealLink() {
      const source = secureUrl(inputs.source.value);
      recipeLink.hidden = importDetails.hidden = where.value === 'out' || !source;
      importStatus.hidden = where.value === 'out' || !source;
      if (source) recipeLink.href = source;
      else recipeLink.removeAttribute('href');
    }
    inputs.source.oninput = () => {
      updateMealLink();
      clearTimeout(draftTimer);
      importStatus.textContent = '';
      const link = secureUrl(inputs.source.value);
      if (draftImport?.link !== link) {
        for (const field of Object.keys(previewValues)) {
          if (inputs[field].value === previewValues[field]) inputs[field].value = '';
          delete previewValues[field];
        }
        updateMealLabel();
      }
      if (link) draftTimer = setTimeout(() => importIntoEditor(link), 500);
    };
    function setWhere(value) {
      where.value = value;
      const eatingOut = value === 'out';
      recipeChoices.hidden = enterMeal.hidden = eatingOut;
      inputs.title.closest('label').hidden = eatingOut;
      saveMeal.textContent = eatingOut ? 'Save' : 'Save meal';
      inputs.source.closest('label').hidden = eatingOut;
      inputs.ingredients.closest('label').hidden = eatingOut;
      inputs.method.closest('label').hidden = eatingOut;
      inputs.restaurant.closest('label').hidden = !eatingOut;
      inputs.location.closest('label').hidden = true;
      updateMealLink();
    }
    const eatingOutChoice = document.createElement('button');
    eatingOutChoice.type = 'button';
    eatingOutChoice.className = 'recipe-row';
    eatingOutChoice.textContent = 'Eating out';
    eatingOutChoice.onclick = () => {
      clearTimeout(draftTimer);
      if (where.value !== 'out') loadMeal(undefined);
      setWhere('out');
      renderPreview({ where: 'out', name: inputs.title.value });
      recipeChoices.open = false;
      setEditorOpen(true);
      inputs.restaurant.focus();
    };
    recipeChoices.append(eatingOutChoice);
    const leaveBlank = document.createElement('button');
    leaveBlank.type = 'button';
    leaveBlank.textContent = 'Leave blank';
    leaveBlank.hidden = Boolean(plan?.blank);
    leaveBlank.onclick = () => {
      if (savingPlan) return;
      clearTimeout(draftTimer);
      saveMealSlot({ name: '', where: 'home', blank: true }, 'Meal left blank.');
    };
    setWhere(where.value);

    function mealChanged(details) {
      return Object.keys(details).some(field => details[field] !== initial[field]);
    }
    mealEditors.set(slot, {
      requestDraft,
      validLink() {
        if (where.value === 'out' || !inputs.source.value.trim() || secureUrl(inputs.source.value)) return true;
        if (fields.hidden) preview.click();
        setEditorOpen(true);
        inputs.source.focus();
        return false;
      },
      linkToImport() {
        if (where.value === 'out' || inputs.source.value.trim() === initial.source) return '';
        return secureUrl(inputs.source.value);
      },
      save(imported) {
        const details = readDetails();
        if (where.value === 'out') details.source = initial.source;
        const source = secureUrl(details.source);
        if (imported) {
          details.title ||= imported.title;
          if (!details.ingredients || details.ingredients === previewValues.ingredients) details.ingredients = importedIngredients(imported);
          details.method ||= (imported.instructions || []).join('\n');
        }
        const title = details.title || details.restaurant || (source ? new URL(source).hostname.replace(/^www\./, '') : '');
        if (!title && plan?.blank && where.value === 'home') return plan;
        if (!title && replacing && where.value !== 'out') return plan;
        if (!title) return { name: '', where: where.value };
        details.source = source;

        const recipe = savedRecipeId
          ? state.recipes.find(item => item.id === savedRecipeId)
          : (replacing ? undefined : recipeFor({ name: title }));
        if (recipe) {
          for (const [field, value] of Object.entries(details)) {
            if (value !== initial[field]) recipe[field] = field === 'title' ? title : value;
          }
          if (imported?.photo) recipe.photo = imported.photo;
          return { name: recipe.title, where: where.value, recipeId: recipe.id };
        }
        if (savedRecipeId && !mealChanged(details)) {
          return { name: title, where: where.value, recipeId: savedRecipeId };
        }
        const id = crypto.randomUUID();
        state.recipes.push({ ...details, title, id, photo: imported?.photo });
        return { name: title, where: where.value, recipeId: id };
      },
      renderPreview,
      removeRecipe(recipe) {
        if (recipe.id !== savedRecipeId) return;
        deleteMeal.hidden = true;
        if (!mealChanged(readDetails())) loadMeal(undefined, recipe.title, recipe.id);
        updateMealLink();
      },
    });

    async function finishMeal(imported) {
      const current = mealEditors.get(slot);
      if (savingPlan || !current.validLink()) return;
      if (where.value !== 'out' && !inputs.title.value.trim() && !inputs.source.value.trim()) {
        locationStatus.textContent = 'Enter a meal name or recipe link.';
        inputs.title.focus();
        return;
      }
      const link = current.linkToImport();
      if (link && !imported) imported = await requestDraft(link);
      if (mealEditors.get(slot) !== current || current.linkToImport() !== link || savingPlan) return;
      const previousRecipes = state.recipes;
      state.recipes = previousRecipes.map(recipe => ({ ...recipe }));
      const entry = current.save(imported);
      if (!saveMealSlot(entry, 'Meal saved.')) state.recipes = previousRecipes;
    }

    function saveMealSlot(entry, message) {
      const week = state.weeks[selectedWeek] || { days: {} };
      const days = { ...week.days, [day]: { ...week.days[day], [meal.id]: entry } };
      const updatedWeek = { days, portions: Number(element('foodPortions').value) };
      const next = { ...state, weeks: { ...state.weeks, [selectedWeek]: updatedWeek } };
      if (!save(message, 'foodPlanStatus', next)) return false;
      const returnFocus = fields.contains(document.activeElement);
      const compact = addMeal(day, meal, entry);
      card.replaceWith(compact.card);
      fields.replaceWith(compact.fields);
      if (returnFocus) compact.card.querySelector('.meal-preview').focus();
      renderRecipes();
      renderGroceries();
      return true;
    }

    function renderMealChoices() {
      const query = mealSearchText(search.value.trim());
      const showAll = browse.getAttribute('aria-pressed') === 'true';
      const matches = showAll ? state.recipes : query ? state.recipes.filter(recipe =>
        [recipe.title, recipe.restaurant, recipe.location, recipe.ingredients].some(value =>
          mealSearchText(value).includes(query))) : [];
      recipeButtons.replaceChildren(...matches.map(recipe => {
        const button = document.createElement('button');
        button.type = 'button';
        button.textContent = recipe.title;
        const venue = [recipe.restaurant === recipe.title ? '' : recipe.restaurant, recipe.location].filter(Boolean).join(' · ');
        if (venue) {
          const caption = document.createElement('small');
          caption.textContent = venue;
          button.append(caption);
        }
        button.onclick = () => {
          loadMeal(recipe);
          setWhere(recipe.restaurant || recipe.location ? 'out' : 'home');
          finishMeal();
        };
        return button;
      }));
      searchStatus.textContent = !state.recipes.length ? 'No meals or restaurants saved yet.'
        : (query || showAll) && !matches.length ? 'No matching meals or restaurants.' : '';
    }

    search.oninput = () => {
      browse.setAttribute('aria-pressed', 'false');
      renderMealChoices();
    };
    browse.onclick = () => {
      const showAll = browse.getAttribute('aria-pressed') !== 'true';
      browse.setAttribute('aria-pressed', String(showAll));
      search.value = '';
      renderMealChoices();
    };
    recipeChoices.ontoggle = () => {
      if (!recipeChoices.open) {
        search.value = '';
        browse.setAttribute('aria-pressed', 'false');
      }
      renderMealChoices();
    };

    function renderPreview(entry) {
      const recipe = recipeFor(entry);
      const eatingOut = entry?.where === 'out';
      const name = mealDisplayName(entry, recipe);
      const blank = isBlankMeal(entry, name);
      preview.classList.toggle('meal-preview-empty', blank);
      if (blank) {
        preview.textContent = meal.label;
        return;
      }
      const photo = document.createElement('span');
      photo.className = 'meal-preview-photo';
      photo.classList.toggle('taverna-icon', eatingOut);
      const source = eatingOut ? '/images/greek-taverna.png' : secureUrl(recipe?.photo);
      if (source) {
        const image = document.createElement('img');
        image.alt = '';
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';
        image.onerror = () => image.remove();
        image.src = source;
        photo.append(image);
      }
      const text = document.createElement('span');
      const type = document.createElement('span');
      type.className = 'meal-preview-type';
      type.textContent = meal.label;
      const title = document.createElement('strong');
      title.textContent = name || 'Eating out';
      text.append(type, title);
      preview.replaceChildren(photo, text);
    }
    renderPreview(plan);
    fields.append(legend, where, recipeChoices, enterMeal, leaveBlank, locationStatus, editor);
    const card = document.createElement('div');
    card.className = 'meal-slot';
    card.append(preview, replaceMeal);
    return { card, fields };
  }

  function renderArchive() {
    const entries = Object.keys(state.weeks).filter(week => week < dateKey(thisMonday)).sort().reverse();
    const list = element('foodArchive');
    list.replaceChildren(...entries.map(week => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = weekLabel(week) + ' ' + localDate(week).getFullYear();
      button.onclick = () => {
        selectWeek(week);
        element('foodWeekTitle').scrollIntoView({ block: 'nearest' });
      };
      return button;
    }));
    element('foodArchiveEmpty').hidden = Boolean(entries.length);
  }

  function refreshMealPreviews() {
    const days = state.weeks[selectedWeek]?.days || {};
    for (let day = 0; day < 7; day += 1) {
      for (const { id } of meals) {
        mealEditors.get(day + '-' + id).renderPreview(days[day]?.[id]);
      }
    }
  }

  function renderWeek() {
    mealEditors.clear();
    const week = state.weeks[selectedWeek] || { portions: 3, days: {} };
    const monday = localDate(selectedWeek);
    element('foodWeekTitle').textContent = weekLabel(selectedWeek);
    setPortions(week.portions);
    const days = Array.from({ length: 7 }, (_, day) => {
      const date = byDate(monday, day);
      const tile = document.createElement('section');
      tile.className = 'plan-day';
      tile.dataset.weekday = date.getDay();
      const heading = document.createElement('h3');
      heading.textContent = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
      const saved = week.days[day] || {};
      const slots = meals.map(meal => addMeal(day, meal, saved[meal.id]));
      const previews = document.createElement('div');
      previews.className = 'meal-previews';
      previews.append(...slots.map(slot => slot.card));
      tile.append(heading, previews, ...slots.map(slot => slot.fields));
      return tile;
    });
    element('foodDays').replaceChildren(...days);
    renderArchive();
    originalPlan=planValues();
  }

  function setPortions(value) {
    element('foodPortions').value = value;
    element('foodPortionLabel').textContent = value + (value === 1 ? ' portion' : ' portions');
    element('foodLess').disabled = value <= 1;
    element('foodMore').disabled = value >= 99;
  }

  element('foodLess').onclick = () => setPortions(Number(element('foodPortions').value) - 1);
  element('foodMore').onclick = () => setPortions(Number(element('foodPortions').value) + 1);
  element('foodPrev').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), -7)));
  element('foodNext').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), 7)));
  element('foodShopping').onclick = () => show('shopping');
  element('foodPlanForm').onsubmit = async event => {
    event.preventDefault();
    if (savingPlan) return;
    const week = selectedWeek;
    const editors = [...mealEditors];
    if (!editors.every(([, editor]) => editor.validLink())) {
      element('foodPlanStatus').textContent = 'Enter a full HTTPS recipe link or leave it blank.';
      return;
    }
    const links = editors.map(([, editor]) => editor.linkToImport());
    const recipes = new Map(links.flatMap((link, index) => link ? [[link, editors[index][1]]] : []));
    if (recipes.size) {
      savingPlan = true;
      element('foodPlanStatus').textContent = 'Importing recipe details…';
      try {
        await Promise.all([...recipes].map(async ([link, editor]) => {
          recipes.set(link, await editor.requestDraft(link));
        }));
      } finally {
        savingPlan = false;
      }
      if (editors.some(([slot, editor]) => mealEditors.get(slot) !== editor)) return;
      if (editors.some(([, editor], index) => editor.linkToImport() !== links[index])) {
        element('foodPlanStatus').textContent = 'A recipe link changed. Save the meal plan again.';
        return;
      }
    }
    const submittedSlot = event.submitter?.closest('.meal-fields')?.id;
    const previousRecipes = state.recipes;
    state.recipes = previousRecipes.map(recipe => ({ ...recipe }));
    const days = {};
    for (let day = 0; day < 7; day += 1) {
      days[day] = Object.fromEntries(meals.map(({ id }) => {
        const editor = mealEditors.get(day + '-' + id);
        return [id, editor.save(recipes.get(editor.linkToImport()))];
      }));
    }
    const updatedWeek = { ...state.weeks[week], days, portions: Number(element('foodPortions').value) };
    const next = { ...state, weeks: { ...state.weeks, [week]: updatedWeek } };
    const missing = [...recipes.values()].some(recipe => !recipe?.ingredients.length);
    const message = missing ? 'Meal plan saved. Some recipe links need details entered by hand.' : 'Meal plan saved.';
    if (!save(message, 'foodPlanStatus', next)) {
      state.recipes = previousRecipes;
      return;
    }
    renderWeek();
    renderRecipes();
    if (submittedSlot) element('foodDays').querySelector('[aria-controls="' + submittedSlot + '"]').focus();
    renderGroceries();
  };

  function openSavedRecipe(recipe) {
    element('legacyMealArchive').open=true;
    if(!element('foodRecipeForm').hidden){
      show('food');element('foodRecipeForm').closest('details').open=true;
      element('recipeStatus').textContent='Finish or cancel the open recipe first.';
      return false;
    }
    if(recipe.noteId&&state.notes?.[recipe.noteId]?.simpleCapture?.destination==='recipe'&&
       !state.notes[recipe.noteId].deleted&&notesFoodActions.openSimpleCapture){
      return notesFoodActions.openSimpleCapture(recipe.noteId);
    }
    // Older library records keep the full existing editor, including online
    // link, photo and restaurant fields.
    show('food');
    element('foodRecipeForm').closest('details').open=true;
    openRecipe(recipe);
    return true;
  }
  function renderRecipes() {
    const row=recipe=>{
      const button=document.createElement('button');button.type='button';button.className='recipe-row';button.textContent=recipe.title;
      button.onclick=()=>openSavedRecipe(recipe);
      return button;
    };
    element('foodRecipes').replaceChildren(...state.recipes.map(row));
    element('savedRecipeList').replaceChildren(...state.recipes.map(row));
    element('recipeEmpty').hidden=element('savedRecipeEmpty').hidden=Boolean(state.recipes.length);
  }
  element('savedRecipeNew').onclick=()=>notesFoodActions.openSimpleCapture?.(undefined,'recipe');
  // Recipes and source Notes already share the same local storage snapshot.
  // Commit both at once, not as separate calls, so a failed write cannot leave
  // a partially filed recipe behind. Do not write weeks or shopping lists.
  notesFoodActions.saveSimpleRecipe=(noteId,noteBaseline,recipeBaseline,nextNote,recipe,status)=>{
    const current=state.notes?.[noteId];
    const matches=state.recipes.filter(r=>r.id===recipe.id);
    const previous=matches[0];
    const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
    if(!same(current,noteBaseline)||matches.length>1||!same(previous,recipeBaseline)||
       (current?.filed&&!previous)||(!current?.filed&&previous)){
      status.textContent='This recipe or note changed elsewhere. Your text is still open; review the saved version first.';
      return false;
    }
    if(!TinySimpleNote.recipeMatches(noteId,nextNote,recipe)){status.textContent='The recipe details could not be matched to the original note.';return false;}
    const recipes=[...state.recipes];
    if(previous)recipes[recipes.indexOf(previous)]=recipe;
    else recipes.push(recipe);
    if(!save('Recipe saved.',status,{...state,recipes,notes:{...state.notes,[noteId]:nextNote}}))return false;
    renderRecipes();
    return true;
  };

  element('foodRecipeForm').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (recipeRequest) return;
    const source = secureUrl(element('recipeSource').value);
    if (!source && element('recipeSource').value.trim()) {
      element('recipeStatus').textContent = 'Enter an HTTPS recipe link or leave it blank.';
      element('recipeSource').focus();
      return;
    }
    const photoField = element('recipePhoto');
    const titleField = element('recipeTitle');
    const ingredients = element('recipeIngredients');
    if (source && !photoField.value.trim() && photoCheckedFor !== source) {
      const result = await readRecipeLink(source, 'Looking for the recipe photo…');
      if (!result) return;
      if (result.ok) {
        if (!photoField.value.trim()) photoField.value = secureUrl(result.data.photo);
        if (!titleField.value.trim()) titleField.value = result.data.title;
        if (!ingredients.value.trim()) ingredients.value = importedIngredients(result.data);
        if (!element('recipeMethod').value.trim()) element('recipeMethod').value = (result.data.instructions || []).join('\n');
      }
    }
    const photo = secureUrl(photoField.value);
    if (!photo && photoField.value.trim()) {
      element('recipeStatus').textContent = 'Enter an HTTPS photo link or leave it blank.';
      photoField.focus();
      return;
    }
    const title = titleField.value.trim();
    if (!title) {
      element('recipeStatus').textContent = 'Enter a meal name.';
      element('recipeTitle').focus();
      return;
    }
    const recipe = {
      source, photo,
      id: recipeId || crypto.randomUUID(), title,
      ingredients: element('recipeIngredients').value.trim(),
      method: element('recipeMethod').value.trim(),
      restaurant: element('recipeRestaurant').value.trim(),
      location: element('recipeLocation').value.trim(),
    };
    const index = state.recipes.findIndex(item => item.id === recipe.id);
    const recipes = [...state.recipes];
    if (index < 0) recipes.push(recipe);
    else recipes[index] = {...recipes[index],...recipe};
    const note = state.notes?.[recipeNoteId];
    const notes = note ? { ...state.notes, [recipeNoteId]: { ...note, filed: true } } : state.notes;
    if (!save('Recipe saved.', 'recipeStatus', { ...state, recipes, notes })) return;
    recipeId = undefined;
    recipeNoteId = undefined;
    form.reset();
    form.hidden = true;
    renderRecipes();
    refreshMealPreviews();
    renderGroceries();
  };
  function cancelRecipeImport() {
    recipeRequest?.abort();
    recipeRequest = undefined;
    element('recipeImport').disabled = false;
    element('foodRecipeForm').querySelector('[type=submit]').disabled = false;
  }

  function secureUrl(value) {
    try {
      const url = new URL(value?.trim());
      if (url.protocol === 'https:' && !url.username && !url.password) return url.href;
    } catch {
      // The link is optional.
    }
    return '';
  }

  function updateRecipeLink() {
    const source = secureUrl(element('recipeSource').value);
    const link = element('recipeSourceLink');
    link.hidden = !source;
    if (source) link.href = source;
    else link.removeAttribute('href');
  }

  function openRecipe(recipe) {
    recipeNoteId = undefined;
    cancelRecipeImport();
    recipeId = recipe?.id;
    photoCheckedFor = undefined;
    const form = element('foodRecipeForm');
    form.hidden = false;
    element('recipeDelete').hidden = !recipe;
    element('recipeSource').value = recipe?.source || '';
    element('recipeTitle').value = recipe?.title || '';
    element('recipePhoto').value = recipe?.photo || '';
    element('recipeIngredients').value = recipe?.ingredients || '';
    element('recipeMethod').value = recipe?.method || '';
    element('recipeRestaurant').value = recipe?.restaurant || '';
    element('recipeLocation').value = recipe?.location || '';
    element('recipeStatus').textContent = '';
    updateRecipeLink();
    element(recipe ? 'recipeTitle' : 'recipeSource').focus();
  }

  function deleteRecipe(id, status) {
    const recipe = state.recipes.find(item => item.id === id);
    if (!recipe || !window.confirm('Delete “' + recipe.title + '” from saved meals? Its name will stay in existing meal plans.')) return;
    const weeks = Object.fromEntries(Object.entries(state.weeks).map(([weekId, week]) => [
      weekId, {
        ...week,
        days: Object.fromEntries(Object.entries(week.days).map(([day, slots]) => [
          day, Object.fromEntries(Object.entries(slots).map(([slot, plan]) => [
            slot, recipeFor(plan)?.id === recipe.id ? { ...plan, name: recipe.title, recipeId: recipe.id } : plan,
          ])),
        ])),
      },
    ]));
    const nextState = { ...state, weeks, recipes: state.recipes.filter(item => item.id !== recipe.id) };
    if (!save('Meal removed from saved meals.', status, nextState)) return false;
    if (recipeId === id) {
      cancelRecipeImport();
      recipeId = undefined;
      element('foodRecipeForm').hidden = true;
    }
    renderRecipes();
    for (const editor of mealEditors.values()) editor.removeRecipe(recipe);
    refreshMealPreviews();
    renderGroceries();
    return true;
  }
  element('recipeDelete').onclick = () => {
    if (deleteRecipe(recipeId, 'recipeStatus')) element('recipeNew').focus();
  };
  element('recipeNew').onclick = () => openRecipe();
  element('recipeCancel').onclick = () => {
    cancelRecipeImport();
    const form = element('foodRecipeForm');
    form.reset();
    form.hidden = true;
    recipeId = undefined;
    recipeNoteId = undefined;
    element('recipeStatus').textContent = '';
    element('recipeNew').focus();
  };

  element('recipeSource').oninput = () => {
    cancelRecipeImport();
    photoCheckedFor = undefined;
    updateRecipeLink();
    element('recipeStatus').textContent = '';
  };
  async function fetchRecipeLink(source, signal) {
    const response = await fetch('/api/recipe-import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url: source }),
      signal,
    });
    return { ok: response.ok, data: await response.json() };
  }

  async function readRecipeLink(source, message) {
    const request = new AbortController();
    recipeRequest = request;
    element('recipeImport').disabled = true;
    element('foodRecipeForm').querySelector('[type=submit]').disabled = true;
    element('recipeStatus').textContent = message;
    try {
      const result = await fetchRecipeLink(source, request.signal);
      return recipeRequest === request ? result : null;
    } catch {
      return recipeRequest === request ? { ok: false } : null;
    } finally {
      if (recipeRequest === request) cancelRecipeImport();
    }
  }

  element('recipeImport').onclick = async () => {
    const source = secureUrl(element('recipeSource').value);
    const status = element('recipeStatus');
    if (!source) {
      status.textContent = 'Paste an HTTPS recipe link first.';
      element('recipeSource').focus();
      return;
    }
    const title = element('recipeTitle');
    const ingredients = element('recipeIngredients');
    const photoField = element('recipePhoto');
    const originalTitle = title.value;
    const originalIngredients = ingredients.value;
    const method = element('recipeMethod');
    const originalMethod = method.value;
    const result = await readRecipeLink(source, 'Looking for ingredients, instructions and a photo…');
    if (!result) return;
    const { ok, data } = result;
    if (!ok) {
      status.textContent = data?.error || 'Could not read this link. You can paste the ingredients below.';
      return;
    }
    photoCheckedFor = data.url;
    const photo = secureUrl(data.photo);
    if (photo && !photoField.value.trim()) photoField.value = photo;
    if (title.value !== originalTitle || ingredients.value !== originalIngredients || method.value !== originalMethod) {
      status.textContent = 'Your edits were kept. Import again to replace the recipe details.';
      return;
    }
    if (!title.value.trim()) title.value = data.title;
    if (data.ingredients.length) ingredients.value = importedIngredients(data);
    if (data.instructions?.length) method.value = data.instructions.join('\n');
    element('recipeSource').value = data.url;
    updateRecipeLink();
    const parts = [data.ingredients.length && 'ingredients', data.instructions?.length && 'instructions', photo && 'photo'].filter(Boolean);
    status.textContent = 'Imported ' + parts.join(', ') + '. Review before saving.';
  };

  element('cupboardItems').value = state.cupboard;
  element('foodCupboardForm').onsubmit = event => {
    event.preventDefault();
    save('Cupboard staples saved.', 'cupboardStatus', { ...state, cupboard: element('cupboardItems').value.trim() });
  };

  function renderGroceries() {
    const lines = tickTickGroceries.items.map(line => ({ line, source: 'ticktick' }));
    const week = dateKey(startOfWeek(new Date()));
    const checks = state.groceryChecks?.[week] || {};
    lines.push(...mergeGroceries.noteLines(state.notes,state.groceryChecks,week));
    const groceries = mergeGroceries(lines).map(item => ({
      ...item, bought: (checks[item.key] ?? Math.max(0,...item.legacyKeys.map(key=>checks[key]||0))) >= item.quantity - 1e-9 &&
        item.noteChecks.every(part=>(checks[part.key]||0)>=part.quantity-1e-9),
    })).sort((a, b) => Number(a.bought) - Number(b.bought));
    const list = element('groceriesItems');
    const activeKey = document.activeElement?.closest('#groceriesItems li')?.dataset.groceryKey;
    list.replaceChildren(...groceries.map(item => renderGrocery(item, week, checks)));
    if (activeKey) [...list.children].find(row => row.dataset.groceryKey === activeKey)?.querySelector('input').focus();
    const left = groceries.filter(item => !item.bought).length;
    element('groceriesProgress').textContent = groceries.length ? (left ? left + ' left to buy' : 'All items checked off.') : '';
    element('groceriesEmpty').hidden = groceries.length > 0;
    element('mealGroceriesNote').textContent = '';
    element('groceriesStatus').textContent = {
      loading: 'Loading TickTick Groceries…',
      disconnected: 'Connect TickTick under Admin → Sync devices to see its Groceries items here.',
      missing: 'No list named Groceries was found in TickTick.',
      unavailable: tickTickGroceries.items.length
        ? 'TickTick is unavailable. Showing its last loaded groceries.'
        : 'Could not load TickTick Groceries. Open this page again to retry.',
    }[tickTickGroceries.status] || '';
  }

  function renderGrocery(item, week, checks) {
    const row = document.createElement('li');
    row.dataset.groceryKey = item.key;
    row.classList.toggle('bought', item.bought);
    const label = document.createElement('label');
    label.className = 'grocery-check';
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.checked = item.bought;
    const words = document.createElement('span');
    const name = document.createElement('strong');
    name.className = 'grocery-name';
    name.textContent = item.line;
    words.append(name);
    if (item.breakdown) {
      const source = document.createElement('small');
      source.textContent = item.breakdown;
      words.append(source);
    }
    label.append(check, words);
    row.append(label);
    // Open the source note directly, not an editable copy of merged totals.
    for (const part of item.noteChecks) {
      const edit=document.createElement('button');edit.type='button';edit.className='action-button secondary-action';edit.textContent='Edit note';
      edit.setAttribute('aria-label','Edit grocery note: '+(state.notes?.[part.id]?.title||item.line));
      edit.onclick=()=>notesFoodActions.openSimpleCapture?.(part.id);row.append(edit);
    }

    function update(bought) {
      const updated = { ...checks };
      for(const key of item.legacyKeys)delete updated[key];
      if (bought) {
        updated[item.key] = item.quantity;
        for (const part of item.noteChecks) updated[part.key]=part.quantity;
      } else {
        delete updated[item.key];
        for (const part of item.noteChecks) delete updated[part.key];
      }
      const groceryChecks = { ...state.groceryChecks, [week]: updated };
      if (save(item.line + (bought ? ' marked bought.' : ' returned to the list.'), 'groceriesCheckStatus', { ...state, groceryChecks })) {
        renderGroceries();
      } else check.checked = item.bought;
    }
    check.onchange = () => update(check.checked);
    if (item.bought) {
      const undo = document.createElement('button');
      undo.type = 'button';
      undo.className = 'action-button secondary-action';
      undo.textContent = 'Undo';
      undo.setAttribute('aria-label', 'Undo bought for ' + item.line);
      undo.onclick = () => update(false);
      row.append(undo);
    }
    return row;
  }

  function renderShoppingArchive() {
    const names = { monday: 'Monday Groceries', thursday: 'Thursday Groceries', other:'House', work:'Work' };
    const current=dateKey(startOfWeek(new Date()));
    const notes = Object.entries(state.shopping).filter(([key, items]) =>
      Object.hasOwn(names, key.split('/')[1]) && items?.trim() && (!['other','work'].includes(key.split('/')[1])||key.split('/')[0]<current)).sort(([a], [b]) => b.localeCompare(a));
    element('shoppingArchive').hidden = false;
    element('shoppingArchiveItems').replaceChildren(...notes.map(([key, items]) => {
      const [week, list] = key.split('/');
      const note = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = weekLabel(week) + ' ' + localDate(week).getFullYear() + ' · ' + names[list];
      const text = document.createElement('p');
      text.className = 'shopping-note';
      text.textContent = items;
      note.append(heading, text);
      return note;
    }));
  }

  const otherShoppingKey = () => dateKey(startOfWeek(new Date())) + '/other';
  const otherShoppingItems = element('otherShoppingItems');


  element('shopPrev').onclick=()=>element('otherShoppingPrev').click();
  element('shopNext').onclick=()=>element('otherShoppingNext').click();
  function shopPanel(day) {
    const rolling=['other','work'].includes(day), week=rolling?dateKey(startOfWeek(new Date())):selectedWeek, key=week+'/'+day;
    const panel=document.createElement('section');
    panel.className='shop';
    const title=document.createElement('h3');
    const status=document.createElement('p');
    status.setAttribute('role','status');
    const form=document.createElement('form');
    form.className='row';
    form.innerHTML='<input required placeholder="Add item" aria-label="Add item"><button>Add</button>';
    const input=form.querySelector('input');
    const old=element('list-'+day);
    panel.id='list-'+day;
    panel.dataset.week=week;
    if(old?.dataset.week===week)input.value=old.querySelector('form input').value;
    panel.append(title);
    const buckets=rolling?Object.keys(state.shopping).filter(k=>k.endsWith('/'+day)&&k.split('/')[0]<=week).sort():[key];
    if(!buckets.includes(key))buckets.push(key);
    const rows=[];
    for(const bucket of buckets){
      const sourceWeek=bucket.split('/')[0],seen=new Map();
      for(const line of (state.shopping[bucket]||'').split(/\r?\n/).map(x=>x.trim()).filter(Boolean)){
        const index=seen.get(line)||0;seen.set(line,index+1);
        const item='tiny-'+JSON.stringify([day,line,index]),bought=!!state.groceryChecks?.[sourceWeek]?.[item];
        if(rolling&&sourceWeek<week&&bought)continue;
        rows.push({line,sourceWeek,item,bought});
      }
    }
    const count=()=>title.textContent=(rolling?'':day==='monday'?'Monday · ':'Thursday · ')+panel.querySelectorAll('input:checked').length+' of '+rows.length;
    for(const {line,sourceWeek,item,bought} of rows){
      const row=document.createElement('label');row.className='row';
      const box=document.createElement('input');box.type='checkbox';box.checked=bought;
      box.onchange=()=>{
        const checks={...state.groceryChecks?.[sourceWeek]};
        if(box.checked)checks[item]=1;else delete checks[item];
        if(!save('',status,{...state,groceryChecks:{...state.groceryChecks,[sourceWeek]:checks}}))box.checked=!box.checked;
        count();
      };
      const label=document.createElement('span');label.textContent=line;
      row.append(box,label);panel.append(row);
    }
    count();
    form.onsubmit=e=>{
      e.preventDefault();
      if(!input.value.trim())return;
      if(day==='other'&&otherShoppingItems.value.trim()!==(state.shopping[key]||'').trim()){
        status.textContent='Save your full list edits first.';return;
      }
      const value=[state.shopping[key],input.value.trim()].filter(Boolean).join('\n');
      if(save('',status,{...state,shopping:{...state.shopping,[key]:value}})){
        input.value='';
        if(day==='other')otherShoppingItems.value=value;
        panel.replaceWith(shopPanel(day));
        element('list-'+day).querySelector('form input').focus();
      }
    };
    panel.append(form,status);return panel;
  }
  function drawShops(){
    element('shopWeek').textContent=weekLabel(selectedWeek);
    element('shops').replaceChildren(shopPanel('monday'),shopPanel('thursday'));
    element('otherList').replaceChildren(shopPanel('other'));
    element('workList').replaceChildren(shopPanel('work'));
  }
  element('other-shopping').addEventListener('screen-shown',drawShops);
  function renderOtherShopping() {
    drawShops();
    element('otherShoppingWeek').textContent = weekLabel(selectedWeek);
    otherShoppingItems.value = state.shopping[otherShoppingKey()] || '';
    element('otherShoppingStatus').textContent = '';
  }

  element('otherShoppingPrev').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), -7)));
  element('otherShoppingNext').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), 7)));
  element('otherShoppingForm').onsubmit = event => {
    event.preventDefault();
    const shopping = { ...state.shopping, [otherShoppingKey()]: otherShoppingItems.value.trim() };
    if(save('Shopping list saved.', 'otherShoppingStatus', { ...state, shopping })) drawShops();
  };

  function addInboxItem(identity, title) {
    const previousMove = state.shoppingInboxMoves?.[identity];
    if (previousMove?.endsWith('/other')) return weekLabel(previousMove.split('/')[0]);

    const listKey = otherShoppingKey();
    const item = title.replace(/\s*\r?\n\s*/g, ' ').trim();
    const append = existing => existing ? existing + '\n' + item : item;
    const draft = otherShoppingItems.value;
    const wasEdited = draft !== (state.shopping[listKey] || '');
    const shopping = { ...state.shopping, [listKey]: append(state.shopping[listKey]) };
    const shoppingInboxMoves = { ...state.shoppingInboxMoves, [identity]: listKey };

    if (!save('', 'otherShoppingStatus', { ...state, shopping, shoppingInboxMoves })) {
      throw new Error('Could not save House shopping.');
    }
    otherShoppingItems.value = wasEdited ? append(draft) : shopping[listKey];
    return weekLabel(listKey.split('/')[0]);
  }

  notesFoodActions.addOtherShopping = title => {
    const week = dateKey(startOfWeek(new Date()));
    const key = week + '/other';
    const item = title.replace(/\s+/g, ' ').trim();
    const existing = state.shopping[key] || '';
    const containsItem = list => list.split(/\r?\n/).some(line =>
      line.replace(/\s+/g, ' ').trim().toLowerCase() === item.toLowerCase());
    const append = list => list ? list + (list.endsWith('\n') ? '' : '\n') + item : item;
    const alreadyPresent = containsItem(existing);
    if (!alreadyPresent) {
      const shopping = { ...state.shopping, [key]: append(existing) };
      if (!save('', 'otherShoppingStatus', { ...state, shopping })) throw new Error('Could not save House shopping.');
    }
    if (!containsItem(otherShoppingItems.value)) {
      otherShoppingItems.value = append(otherShoppingItems.value);
    }
    return { week, label: weekLabel(week), alreadyPresent };
  };

  notesFoodActions.openOtherShopping = week => {
    if (selectedWeek !== week && otherShoppingItems.value.trim() !== (state.shopping[otherShoppingKey()] || '').trim()) {
      show('other-shopping');
      element('otherShoppingStatus').textContent = 'Save this draft before switching to ' + weekLabel(week) + '.';
      return;
    }
    show('other-shopping');
  };

  notesFoodActions.openFoundWeek=(page,week)=>{
    if(week!==selectedWeek){
      if(originalPlan!==planValues()||savingPlan||otherShoppingItems.value.trim()!==(state.shopping[otherShoppingKey()]||'').trim()||document.querySelector('.shop form input:focus')||[...document.querySelectorAll('.shop form input')].some(e=>e.value.trim())){
        window.alert('Please save your shopping or meal changes before switching weeks.');return;
      }
      selectWeek(week);
    }
    if(page==='food')element('legacyMealArchive').open=true;
    if(page==='shopping'&&element('shoppingArchive'))element('shoppingArchive').open=true;
    show(page);
  };
  // Save recipe + Saturday grocery snapshot as one guarded write.
  notesFoodActions.saveSaturdayMeal=(week,recipe,entry,status)=>{
    const prior=state.weeks[week]||{days:{},portions:3};
    const entries=Array.isArray(prior.saturdayMeals)?prior.saturdayMeals:[];
    if(entries.length>=100){status.textContent='Saturday has reached its meal limit.';return false;}
    if(entries.some(item=>item.recipeId===recipe.id)){
      status.textContent='Already on Saturday’s list.';return false;
    }
    const existing=state.recipes.find(item=>item.id===recipe.id);
    if(existing&&JSON.stringify(existing)!==JSON.stringify(recipe)){status.textContent='The saved meal changed. Search again.';return false;}
    const recipes=existing?state.recipes:[...state.recipes,recipe];
    const weeks={...state.weeks,[week]:{...prior,saturdayMeals:[...entries,entry]}};
    if(!save('Added to Kathy’s meal in Shopping.',status,{...state,recipes,weeks}))return false;
    renderRecipes();return true;
  };
  notesFoodActions.toggleSaturdayFavourite=(recipe,status)=>{
    const index=state.recipes.findIndex(item=>item.id===recipe.id);
    const recipes=[...state.recipes];
    if(index>=0){recipes[index]={...recipes[index],favourite:!recipes[index].favourite};}
    else recipes.push({...recipe,favourite:true});
    if(!save('Favourites updated.',status,{...state,recipes}))return false;
    renderRecipes();return true;
  };
  notesFoodActions.read = field => state[field] || {};
  notesFoodActions.update = (field, value, status, message) => save(message, status, { ...state, [field]: value });
  notesFoodActions.recipe = (note, noteId) => {
    element('legacyMealArchive').open=true;
    show('food');
    const form = element('foodRecipeForm');
    form.closest('details').open = true;
    if (!form.hidden) {
      element('recipeStatus').textContent = 'Finish or cancel this recipe before adding one from Inbox.';
      element('recipeTitle').focus();
      return;
    }
    openRecipe();
    recipeNoteId = noteId;
    element('recipeTitle').value = note.title;
    element('recipeIngredients').value = note.lines.filter(line => line.style === 'check').map(line => line.text).join('\n');
    element('recipeMethod').value = note.lines.filter(line => line.style !== 'check').map(line => line.text).join('\n');
    element('recipeTitle').focus();
  };

  notesFoodActions.refreshGroceries=renderGroceries;
  element('groceriesNewNote').onclick=()=>notesFoodActions.openSimpleCapture?.(undefined,'groceries');
  document.addEventListener('ticktick-groceries', renderGroceries);
  element('shopping').addEventListener('screen-shown', () => {
    drawShops();renderShoppingArchive();renderGroceries();
    loadTickTick();
  });

  renderRecipes();
  renderWeek();
  renderOtherShopping();
  renderShoppingArchive();
  renderGroceries();
  return addInboxItem;
})();

