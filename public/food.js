(() => {
  const key = 'kathy_food_planning_v1';
  const meals = [{ id: 'brunch', label: 'Brunch · 12 noon' }, { id: 'dinner', label: 'Dinner · 6 pm' }];
  const groceries = { monday: 'Monday Groceries', thursday: 'Thursday Groceries', other: 'Other Shopping' };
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
  let shoppingList = 'monday';
  let recipeId;
  let recipeRequest;
  let photoCheckedFor;
  const mealEditors = new Map();
  let state;

  try {
    state = JSON.parse(localStorage.getItem(key) || '{}');
  } catch {
    state = {};
  }
  state = { weeks: {}, recipes: [], cupboard: '', shopping: {}, ...state };

  function save(message, target, nextState = state) {
    const status = typeof target === 'string' ? element(target) : target;
    try {
      localStorage.setItem(key, JSON.stringify(nextState));
      state = nextState;
      status.textContent = message;
      return true;
    } catch {
      status.textContent = 'Storage is unavailable in this browser.';
      return false;
    }
  }

  function weekLabel(date) {
    const format = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
    const first = localDate(date);
    return format.format(first) + ' – ' + format.format(byDate(first, 6));
  }

  function selectWeek(date) {
    selectedWeek = date;
    renderWeek();
    renderShopping();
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

  function addMeal(day, meal, plan, open = false) {
    const fields = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = meal.label;
    const slot = day + '-' + meal.id;
    fields.id = 'meal-' + slot;
    fields.className = 'meal-fields';
    fields.hidden = !open;
    const preview = document.createElement('button');
    preview.type = 'button';
    preview.className = 'meal-preview';
    preview.dataset.meal = meal.id;
    preview.setAttribute('aria-controls', fields.id);
    preview.setAttribute('aria-expanded', String(open));
    preview.onclick = () => {
      fields.hidden = !fields.hidden;
      preview.setAttribute('aria-expanded', String(!fields.hidden));
      if (!fields.hidden) setEditorOpen(true);
    };
    const editor = document.createElement('div');
    editor.className = 'stack meal-editor';
    editor.hidden = !open;
    const deleteMeal = document.createElement('button');
    deleteMeal.type = 'button';
    deleteMeal.className = 'meal-delete';
    deleteMeal.textContent = 'Delete from DB';
    editor.append(deleteMeal);
    const inputs = {};
    for (const [field, label, rows] of [
      ['title', 'Meal name'],
      ['ingredients', 'Ingredients', 5],
      ['method', 'Instructions', 4],
      ['restaurant', 'Restaurant name'],
      ['location', 'Restaurant location'],
    ]) {
      const fieldLabel = document.createElement('label');
      fieldLabel.textContent = label;
      const input = document.createElement(rows ? 'textarea' : 'input');
      input.name = slot + '-' + (field === 'title' ? 'name' : field);
      if (rows) input.rows = rows;
      if (field === 'ingredients') input.placeholder = 'One ingredient per line';
      inputs[field] = input;
      fieldLabel.append(input);
      editor.append(fieldLabel);
    }
    const saveMeal = document.createElement('button');
    saveMeal.type = 'submit';
    saveMeal.textContent = 'Save meal plan';
    editor.append(saveMeal);

    const enterMeal = document.createElement('button');
    enterMeal.type = 'button';
    const updateMealLabel = () => {
      const title = inputs.title.value.trim() || inputs.restaurant.value.trim();
      enterMeal.textContent = title ? 'Edit meal · ' + title : 'Add a meal';
    };
    enterMeal.setAttribute('aria-expanded', String(open));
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
    recipeSummary.textContent = 'Search saved meals';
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
    const whereOptions = document.createElement('div');
    whereOptions.className = 'food-where';
    whereOptions.setAttribute('role', 'group');
    whereOptions.setAttribute('aria-label', 'Where to eat ' + meal.label.split(' · ')[0].toLowerCase());
    const locationStatus = document.createElement('p');
    locationStatus.className = 'note task-action-message';
    locationStatus.setAttribute('role', 'status');
    deleteMeal.onclick = () => {
      deleteRecipe(savedRecipeId, locationStatus);
      if (deleteMeal.hidden) preview.focus();
    };
    function setWhere(value) {
      where.value = value;
      const eatingOut = value === 'out';
      inputs.ingredients.closest('label').hidden = eatingOut;
      inputs.method.closest('label').hidden = eatingOut;
      inputs.restaurant.closest('label').hidden = !eatingOut;
      inputs.location.closest('label').hidden = !eatingOut;
      for (const choice of whereOptions.children) {
        choice.setAttribute('aria-pressed', String(choice.dataset.where === value));
      }
    }
    for (const [value, label] of [['home', 'At home'], ['out', 'Eating out']]) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.dataset.where = value;
      button.onclick = () => {
        const week = state.weeks[selectedWeek] || { portions: Number(element('foodPortions').value), days: {} };
        const dayMeals = week.days[day] || {};
        if (value !== (dayMeals[meal.id]?.where || 'home')) {
          const nextDay = { ...dayMeals, [meal.id]: { name: '', ...dayMeals[meal.id], where: value } };
          const nextWeek = { ...week, days: { ...week.days, [day]: nextDay } };
          const nextState = { ...state, weeks: { ...state.weeks, [selectedWeek]: nextWeek } };
          if (!save(label + ' saved.', locationStatus, nextState)) return;
          renderPreview(nextDay[meal.id]);
          renderMealGroceries();
        }
        setWhere(value);
        setEditorOpen(true);
      };
      whereOptions.append(button);
    }
    setWhere(where.value);

    function mealChanged(details) {
      return Object.keys(details).some(field => details[field] !== initial[field]);
    }
    mealEditors.set(slot, {
      save() {
        const details = readDetails();
        const title = details.title || details.restaurant;
        if (!title) return { name: '', where: where.value };

        const recipe = savedRecipeId
          ? state.recipes.find(item => item.id === savedRecipeId)
          : recipeFor({ name: title });
        if (recipe) {
          for (const [field, value] of Object.entries(details)) {
            if (value !== initial[field]) recipe[field] = field === 'title' ? title : value;
          }
          return { name: recipe.title, where: where.value, recipeId: recipe.id };
        }
        if (savedRecipeId && !mealChanged(details)) {
          return { name: title, where: where.value, recipeId: savedRecipeId };
        }
        const id = crypto.randomUUID();
        state.recipes.push({ ...details, title, id });
        return { name: title, where: where.value, recipeId: id };
      },
      renderPreview,
      removeRecipe(recipe) {
        if (recipe.id !== savedRecipeId) return;
        deleteMeal.hidden = true;
        if (!mealChanged(readDetails())) loadMeal(undefined, recipe.title, recipe.id);
      },
    });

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
          renderPreview({ name: recipe.title, recipeId: recipe.id, where: where.value });
          recipeChoices.open = false;
          recipeSummary.focus();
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
      const photo = document.createElement('span');
      photo.className = 'meal-preview-photo';
      const source = secureUrl(recipe?.photo);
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
      title.textContent = recipe?.title || entry?.name || (entry?.where === 'out' ? 'Eating out' : 'Add a meal');
      text.append(type, title);
      preview.replaceChildren(photo, text);
    }
    renderPreview(plan);
    fields.append(legend, where, recipeChoices, enterMeal, whereOptions, locationStatus, editor);
    return { preview, fields };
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

  function renderWeek(openMeals) {
    mealEditors.clear();
    const week = state.weeks[selectedWeek] || { portions: 3, days: {} };
    const monday = localDate(selectedWeek);
    element('foodWeekTitle').textContent = weekLabel(selectedWeek);
    setPortions(week.portions);
    element('foodPlanStatus').textContent = '';
    const days = Array.from({ length: 7 }, (_, day) => {
      const date = byDate(monday, day);
      const tile = document.createElement('section');
      tile.className = 'plan-day';
      tile.dataset.weekday = date.getDay();
      const heading = document.createElement('h3');
      heading.textContent = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
      const saved = week.days[day] || {};
      const slots = meals.map(meal => addMeal(day, meal, saved[meal.id], openMeals?.has('meal-' + day + '-' + meal.id)));
      const previews = document.createElement('div');
      previews.className = 'meal-previews';
      previews.append(...slots.map(slot => slot.preview));
      tile.append(heading, previews, ...slots.map(slot => slot.fields));
      return tile;
    });
    element('foodDays').replaceChildren(...days);
    renderArchive();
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
  element('foodShopping').onclick = () => { renderShopping(); show('shopping'); };
  element('foodPlanForm').onsubmit = event => {
    event.preventDefault();
    const openMeals = new Set([...element('foodDays').querySelectorAll('.meal-fields:not([hidden])')].map(fields => fields.id));
    const days = {};
    for (let day = 0; day < 7; day += 1) {
      days[day] = Object.fromEntries(meals.map(({ id }) => [
        id, mealEditors.get(day + '-' + id).save(),
      ]));
    }
    state.weeks[selectedWeek] = { days, portions: Number(element('foodPortions').value) };
    renderWeek(openMeals);
    renderRecipes();
    save('Meal plan saved.', 'foodPlanStatus');
    renderMealGroceries();
  };

  function renderRecipes() {
    element('foodRecipes').replaceChildren(...state.recipes.map(recipe => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'recipe-row';
      button.textContent = recipe.title;
      button.onclick = () => openRecipe(recipe);
      return button;
    }));
    element('recipeEmpty').hidden = Boolean(state.recipes.length);
  }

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
        if (!ingredients.value.trim()) ingredients.value = result.data.ingredients.join('\n');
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
    if (index < 0) state.recipes.push(recipe);
    else state.recipes[index] = recipe;
    recipeId = undefined;
    form.reset();
    form.hidden = true;
    renderRecipes();
    save('Recipe saved.', 'recipeStatus');
    refreshMealPreviews();
    renderMealGroceries();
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
    renderMealGroceries();
    return true;
  }
  element('recipeDelete').onclick = () => {
    if (deleteRecipe(recipeId, 'recipeStatus')) element('recipeNew').focus();
  };
  element('recipeNew').onclick = () => openRecipe();
  element('recipeSource').oninput = () => {
    cancelRecipeImport();
    photoCheckedFor = undefined;
    updateRecipeLink();
    element('recipeStatus').textContent = '';
  };
  async function readRecipeLink(source, message) {
    const request = new AbortController();
    recipeRequest = request;
    element('recipeImport').disabled = true;
    element('foodRecipeForm').querySelector('[type=submit]').disabled = true;
    element('recipeStatus').textContent = message;
    try {
      const response = await fetch('/api/recipe-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: source }),
        signal: request.signal,
      });
      const data = await response.json();
      return recipeRequest === request ? { ok: response.ok, data } : null;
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
    const result = await readRecipeLink(source, 'Looking for ingredients and a photo…');
    if (!result) return;
    const { ok, data } = result;
    if (!ok) {
      status.textContent = data?.error || 'Could not read this link. You can paste the ingredients below.';
      return;
    }
    photoCheckedFor = data.url;
    const photo = secureUrl(data.photo);
    if (photo && !photoField.value.trim()) photoField.value = photo;
    if (title.value !== originalTitle || ingredients.value !== originalIngredients) {
      status.textContent = 'Your edits were kept. Import again to replace the ingredient list.';
      return;
    }
    if (!title.value.trim()) title.value = data.title;
    if (data.ingredients.length) ingredients.value = data.ingredients.join('\n');
    element('recipeSource').value = data.url;
    updateRecipeLink();
    status.textContent = data.ingredients.length
      ? (photo ? 'Ingredients and photo imported. Review them, then save.' : 'Ingredients imported. Review them, then save.')
      : 'Photo imported. You can add the ingredients below.';
  };

  element('cupboardItems').value = state.cupboard;
  element('foodCupboardForm').onsubmit = event => {
    event.preventDefault();
    state.cupboard = element('cupboardItems').value.trim();
    save('Cupboard staples saved.', 'cupboardStatus');
  };

  const shoppingKey = () => selectedWeek + '/' + shoppingList;
  function renderMealGroceries() {
    const groups = new Map();
    const missing = new Set();
    const days = state.weeks[selectedWeek]?.days || {};
    const range = shoppingList === 'monday' ? [0, 3] : shoppingList === 'thursday' ? [3, 7] : [0, 0];
    for (let day = range[0]; day < range[1]; day += 1) {
      for (const meal of meals) {
        const plan = days[day]?.[meal.id];
        if (!plan?.name || plan.where === 'out') continue;
        const recipe = recipeFor(plan);
        const lines = recipe?.ingredients?.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        if (!lines?.length) {
          missing.add(plan.name);
          continue;
        }
        const group = groups.get(recipe.id);
        if (group) group.count += 1;
        else groups.set(recipe.id, { name: recipe.title, lines, count: 1 });
      }
    }

    const list = element('mealGroceriesList');
    list.replaceChildren(...Array.from(groups.values(), group => {
      const section = document.createElement('section');
      const heading = document.createElement('h4');
      heading.textContent = group.name + (group.count > 1 ? ' · ' + group.count + ' meals, quantities per meal' : '');
      const items = document.createElement('ul');
      items.replaceChildren(...group.lines.map(line => {
        const item = document.createElement('li');
        item.textContent = line;
        return item;
      }));
      section.append(heading, items);
      return section;
    }));
    element('mealGroceriesNote').textContent = missing.size
      ? 'Recipe ingredients needed for ' + Array.from(missing).join(', ') + '.'
      : '';
    element('mealGroceries').hidden = !groups.size && !missing.size;
  }

  function renderShopping() {
    element('shoppingWeek').textContent = weekLabel(selectedWeek);
    element('shoppingLabel').textContent = groceries[shoppingList];
    element('shoppingItems').value = state.shopping[shoppingKey()] || '';
    element('shoppingStatus').textContent = '';
    renderMealGroceries();
    document.querySelectorAll('[data-shopping]').forEach(button =>
      button.setAttribute('aria-pressed', String(button.dataset.shopping === shoppingList)));
  }

  document.querySelectorAll('[data-shopping]').forEach(button => {
    button.onclick = () => { shoppingList = button.dataset.shopping; renderShopping(); };
  });
  element('shoppingPrev').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), -7)));
  element('shoppingNext').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), 7)));
  element('shoppingForm').onsubmit = event => {
    event.preventDefault();
    state.shopping[shoppingKey()] = element('shoppingItems').value.trim();
    save('Shopping list saved.', 'shoppingStatus');
  };

  const backupKey = key + '_meal_backup';
  const reset = element('foodReset');
  const download = element('foodBackupDownload');
  const restore = element('foodRestore');

  function mealBackup() {
    try {
      return JSON.parse(localStorage.getItem(backupKey) || 'null');
    } catch {
      return null;
    }
  }

  function updateBackupControls() {
    download.hidden = restore.hidden = !mealBackup();
  }

  function applyMealReset(nextState, week, message) {
    if (!save(message, 'foodBackupStatus', nextState)) return;
    cancelRecipeImport();
    recipeId = undefined;
    element('foodRecipeForm').hidden = true;
    selectWeek(week);
    renderRecipes();
    updateBackupControls();
  }

  const resetConfirm = element('foodResetConfirm');
  function showResetConfirmation(show) {
    resetConfirm.hidden = !show;
    reset.setAttribute('aria-expanded', String(show));
  }

  reset.onclick = () => {
    const week = dateKey(startOfWeek(new Date()));
    element('foodResetScope').textContent = 'Clear the plan for ' + weekLabel(week) + ' and all saved meals and restaurants after saving a backup.';
    showResetConfirmation(true);
    element('foodResetApply').focus();
  };
  element('foodResetCancel').onclick = () => {
    showResetConfirmation(false);
    reset.focus();
  };
  element('foodResetApply').onclick = () => {
    showResetConfirmation(false);
    const week = dateKey(startOfWeek(new Date()));
    let current;
    try {
      current = JSON.parse(localStorage.getItem(key) || 'null') || state;
      const hasMeals = Object.values(current.weeks[week]?.days || {}).some(day =>
        Object.values(day).some(meal => meal?.name || meal?.where === 'out'));
      if (!hasMeals && !current.recipes.length) {
        element('foodBackupStatus').textContent = 'This week and your saved meal library are already empty.';
        return;
      }
      const backup = JSON.stringify({ savedAt: new Date().toISOString(), week, state: current });
      localStorage.setItem(backupKey, backup);
      if (localStorage.getItem(backupKey) !== backup) throw new Error('Backup could not be verified.');
    } catch {
      element('foodBackupStatus').textContent = 'The backup could not be saved. Your meals are still in place.';
      return;
    }
    const weeks = { ...current.weeks };
    if (weeks[week]) weeks[week] = { ...weeks[week], days: {} };
    updateBackupControls();
    applyMealReset({ ...current, weeks, recipes: [] }, week, 'Backup saved. This week and the saved meal library are clear.');
  };

  download.onclick = () => {
    const backup = mealBackup();
    if (!backup) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'kathy-hq-meal-backup-' + backup.week + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  restore.onclick = () => {
    const backup = mealBackup();
    if (!backup || !window.confirm('Restore the original meal plan for ' + weekLabel(backup.week) + '? This replaces that week’s plan and adds the backed-up meals to your library.')) return;
    const recipes = new Map(backup.state.recipes.map(recipe => [recipe.id, recipe]));
    for (const recipe of state.recipes) recipes.set(recipe.id, recipe);
    const weeks = { ...state.weeks };
    if (backup.state.weeks[backup.week]) weeks[backup.week] = backup.state.weeks[backup.week];
    else delete weeks[backup.week];
    applyMealReset({ ...state, weeks, recipes: [...recipes.values()] }, backup.week, 'Meal plan and saved meals restored.');
  };

  updateBackupControls();
  renderRecipes();
  renderWeek();
  renderShopping();
})();
