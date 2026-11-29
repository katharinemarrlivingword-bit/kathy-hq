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
  let state;

  try {
    state = JSON.parse(localStorage.getItem(key) || '{}');
  } catch {
    state = {};
  }
  state = { weeks: {}, recipes: [], cupboard: '', shopping: {}, ...state };

  function save(message, target) {
    try {
      localStorage.setItem(key, JSON.stringify(state));
      element(target).textContent = message;
    } catch {
      element(target).textContent = 'Storage is unavailable in this browser.';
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

  function addMeal(day, meal, plan) {
    const fields = document.createElement('fieldset');
    const legend = document.createElement('legend');
    legend.textContent = meal.label;
    const nameLabel = document.createElement('label');
    nameLabel.textContent = 'Meal';
    const name = document.createElement('input');
    name.name = day + '-' + meal.id + '-name';
    name.setAttribute('list', 'recipeNames');
    name.value = plan?.name || '';
    nameLabel.append(name);

    const whereLabel = document.createElement('label');
    whereLabel.textContent = 'Where';
    const where = document.createElement('select');
    where.name = day + '-' + meal.id + '-where';
    where.append(new Option('At home', 'home'), new Option('Eating out', 'out'));
    where.value = plan?.where || 'home';
    whereLabel.append(where);
    fields.append(legend, nameLabel, whereLabel);
    return fields;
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

  function renderWeek() {
    const week = state.weeks[selectedWeek] || { portions: 3, days: {} };
    const monday = localDate(selectedWeek);
    element('foodWeekTitle').textContent = weekLabel(selectedWeek);
    element('foodPortions').value = week.portions;
    element('foodPlanStatus').textContent = '';
    const days = Array.from({ length: 7 }, (_, day) => {
      const date = byDate(monday, day);
      const tile = document.createElement('details');
      tile.className = 'panel plan-day';
      tile.open = selectedWeek === dateKey(thisMonday) ? dateKey(date) === dateKey(today) : day === 0;
      const header = document.createElement('summary');
      header.textContent = date.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' });
      const saved = week.days[day] || {};
      const description = meals.map(({ id }) => saved[id]?.name || (saved[id]?.where === 'out' ? 'Eating out' : '')).filter(Boolean);
      if (description.length) {
        const summary = document.createElement('span');
        summary.className = 'plan-day-note';
        summary.textContent = description.join(' · ');
        header.append(summary);
      }
      tile.append(header, ...meals.map(meal => addMeal(day, meal, saved[meal.id])));
      return tile;
    });
    element('foodDays').replaceChildren(...days);
    renderArchive();
  }

  element('foodPrev').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), -7)));
  element('foodNext').onclick = () => selectWeek(dateKey(byDate(localDate(selectedWeek), 7)));
  element('foodShopping').onclick = () => { renderShopping(); show('shopping'); };
  element('foodPlanForm').onsubmit = event => {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const days = {};
    for (let day = 0; day < 7; day += 1) {
      days[day] = Object.fromEntries(meals.map(({ id }) => [
        id, { name: fields.get(day + '-' + id + '-name').trim(), where: fields.get(day + '-' + id + '-where') },
      ]));
    }
    state.weeks[selectedWeek] = { days, portions: Number(fields.get('portions')) };
    renderWeek();
    save('Meal plan saved.', 'foodPlanStatus');
  };

  function renderRecipes() {
    element('recipeNames').replaceChildren(...state.recipes.map(recipe => new Option(recipe.title)));
    element('foodRecipes').replaceChildren(...state.recipes.map(recipe => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'recipe-row';
      button.textContent = recipe.title;
      button.onclick = () => {
        recipeId = recipe.id;
        element('recipeTitle').value = recipe.title;
        element('recipeIngredients').value = recipe.ingredients;
        element('recipeMethod').value = recipe.method;
        element('recipeStatus').textContent = '';
        element('recipeTitle').focus();
      };
      return button;
    }));
    element('recipeEmpty').hidden = Boolean(state.recipes.length);
  }

  element('foodRecipeForm').onsubmit = event => {
    event.preventDefault();
    const title = element('recipeTitle').value.trim();
    if (!title) return;
    const recipe = {
      id: recipeId || crypto.randomUUID(), title,
      ingredients: element('recipeIngredients').value.trim(),
      method: element('recipeMethod').value.trim(),
    };
    const index = state.recipes.findIndex(item => item.id === recipe.id);
    if (index < 0) state.recipes.push(recipe);
    else state.recipes[index] = recipe;
    recipeId = undefined;
    event.currentTarget.reset();
    renderRecipes();
    save('Recipe saved.', 'recipeStatus');
  };
  element('recipeNew').onclick = () => {
    recipeId = undefined;
    element('foodRecipeForm').reset();
    element('recipeStatus').textContent = '';
    element('recipeTitle').focus();
  };

  element('cupboardItems').value = state.cupboard;
  element('foodCupboardForm').onsubmit = event => {
    event.preventDefault();
    state.cupboard = element('cupboardItems').value.trim();
    save('Cupboard staples saved.', 'cupboardStatus');
  };

  const shoppingKey = () => selectedWeek + '/' + shoppingList;
  function renderShopping() {
    element('shoppingWeek').textContent = weekLabel(selectedWeek);
    element('shoppingLabel').textContent = groceries[shoppingList];
    element('shoppingItems').value = state.shopping[shoppingKey()] || '';
    element('shoppingStatus').textContent = '';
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

  renderRecipes();
  renderWeek();
  renderShopping();
})();
