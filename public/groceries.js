const mergeGroceries = (() => {
  const units = [
    { single: 'can', plural: 'cans', pattern: /^(?:cans?|tins?)\b/i },
    { single: 'jar', plural: 'jars', pattern: /^jars?\b/i },
    { single: 'packet', plural: 'packets', pattern: /^(?:packets?|packs?)\b/i },
    { single: 'bottle', plural: 'bottles', pattern: /^bottles?\b/i },
    { single: 'bunch', plural: 'bunches', pattern: /^bunch(?:es)?\b/i },
    { single: 'clove', plural: 'cloves', pattern: /^cloves?\b/i },
    { single: 'head', plural: 'heads', pattern: /^heads?\b/i },
    { single: 'slice', plural: 'slices', pattern: /^slices?\b/i },
    { single: 'cup', plural: 'cups', pattern: /^cups?\b/i },
    { single: 'tbsp', plural: 'tbsp', pattern: /^(?:tbsp|tablespoons?)\b/i },
    { single: 'tsp', plural: 'tsp', pattern: /^(?:tsp|teaspoons?)\b/i },
    { single: 'g', plural: 'g', pattern: /^(?:kg|kilograms?)\b/i, factor: 1000 },
    { single: 'g', plural: 'g', pattern: /^(?:g|grams?)\b/i },
    { single: 'ml', plural: 'ml', pattern: /^(?:l|lit(?:er|re)s?)\b/i, factor: 1000 },
    { single: 'ml', plural: 'ml', pattern: /^(?:ml|millilit(?:er|re)s?)\b/i },
    { single: 'oz', plural: 'oz', pattern: /^(?:oz|ounces?)\b/i },
    { single: 'lb', plural: 'lb', pattern: /^(?:lbs?|pounds?)\b/i },
  ];
  const fractions = { '¼': '1/4', '½': '1/2', '¾': '3/4', '⅓': '1/3', '⅔': '2/3', '⅛': '1/8', '⅜': '3/8', '⅝': '5/8', '⅞': '7/8' };
  const amount = /^(\d+\s+\d+\/\d+|\d+\/\d+|\d+(?:\.\d+)?|\.\d+)(.*)$/;

  function ingredientName(name) {
    return name.toLowerCase().replace(/\s+/g, ' ').replace(/[a-z]+$/u, word => {
      if (['tomatoes', 'potatoes', 'peaches'].includes(word)) return word.slice(0, -2);
      if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
      if (/(?:ss|us|is|as|cs)$/.test(word)) return word;
      return word.replace(/s$/, '');
    });
  }

  // Only obvious individually countable foods get an implicit quantity of one.
  // Unspecified milk, flour, oil, etc. must not silently become litres or grams.
  const countable = new Set('onion potato tomato egg apple banana carrot cucumber pepper lemon lime orange avocado courgette aubergine mushroom pear peach plum kiwi grapefruit mango pineapple cabbage lettuce'.split(' '));
  const format = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 3, useGrouping: false });
  function amountLine(item, quantity) {
    const unit = quantity === 1 ? item.unit?.single : item.unit?.plural;
    let name = item.name;
    if (!unit && countable.has(ingredientName(name))) {
      const singular = ingredientName(name);
      name = quantity === 1 ? singular : singular === 'potato' || singular === 'tomato' ? singular + 'es' : singular === 'peach' ? 'peaches' : singular + 's';
    }
    return [format.format(quantity), unit, name].filter(Boolean).join(' ');
  }
  function parseLine(line) {
    const expanded = line.replace(/[¼½¾⅓⅔⅛⅜⅝⅞]/g, digit => ' ' + fractions[digit]).trim();
    const match = amount.exec(expanded);
    const plain = { key: 'text:' + line.toLowerCase().replace(/\s+/g, ' '), line };
    if (!match) {
      const name = ingredientName(line);
      if (countable.has(name)) return {key:'amount::'+name,line:'1 '+name,quantity:1,name,legacyKey:plain.key};
      return plain;
    }
    const [, number, rest] = match;
    const unit = units.find(candidate => candidate.pattern.test(rest.trimStart()));
    const name = unit
      ? rest.trimStart().replace(unit.pattern, '').replace(/^\s+of\s+/i, '').trim()
      : rest.trim();
    if (!name || /^[-–—/.,(\d]|^to\s/i.test(name) || (!unit && !/^\s/.test(rest))) return plain;
    const quantity = number.split(/\s+/).reduce((sum, component) => {
      const [top, bottom = 1] = component.split('/');
      return sum + Number(top) / Number(bottom);
    }, 0) * (unit?.factor || 1);
    if (!Number.isFinite(quantity) || quantity <= 0) return plain;
    return { key: 'amount:' + (unit?.single || '') + ':' + ingredientName(name), line, quantity, unit, name };
  }

  const sourceNames = { ticktick: 'TickTick', meal: 'Meal Plans', note: 'Notes' };
  function merge(lines) {
    const items = new Map();
    for (const { line: raw, source, parsed, noteCheck } of lines) {
      const line = raw.trim();
      if (!line) continue;
      const item = parsed || parseLine(line);
      const existing = items.get(item.key);
      if (!existing) items.set(item.key, { ...item, sources: { [source]: item.quantity }, noteChecks: noteCheck ? [noteCheck] : [], legacyKeys: item.legacyKey ? [item.legacyKey] : [] });
      else if (item.quantity !== undefined) {
        existing.quantity += item.quantity;
        existing.sources[source] = (existing.sources[source] || 0) + item.quantity;
        existing.line = amountLine(existing, existing.quantity);
      } else {
        existing.sources[source] = undefined;
      }
      if (existing && noteCheck) existing.noteChecks.push(noteCheck);
      if (existing && item.legacyKey && !existing.legacyKeys.includes(item.legacyKey)) existing.legacyKeys.push(item.legacyKey);
    }
    return Array.from(items.values(), item => {
      const portions = Object.entries(item.sources);
      const breakdown = portions.length > 1 ? portions.map(([source, quantity]) => {
        if (quantity === undefined) return sourceNames[source];
        const unit = quantity === 1 ? item.unit?.single : item.unit?.plural;
        return [format.format(quantity), unit, 'from', sourceNames[source]].filter(Boolean).join(' ');
      }).join(' + ') : '';
      return { key: item.key, line: item.line, quantity: item.quantity ?? 1, breakdown, noteChecks:item.noteChecks, legacyKeys:item.legacyKeys, measurement:item.quantity===undefined?undefined:{quantity:item.quantity,unit:item.unit,name:item.name} };
    });
  }
  // The original note is the contribution. No separate shopping item is made,
  // so retrying or editing the same note cannot add the quantity twice.
  // Record purchases per note and ingredient in the existing synced checkmarks.
  // Older purchases stay bought; unbought quantities carry into subsequent weeks.
  function noteLines(notes, checksByWeek, week) {
    const result = [];
    for (const [id,note] of Object.entries(notes || {})) {
      if (note?.deleted || !note?.filed || note.simpleCapture?.destination !== 'groceries') continue;
      const lines = (note.lines || []).flatMap(l=>l.text.split(/\r?\n/)).map(l=>l.replace(/^\s*(?:• |[-*] )/,'').trim()).filter(Boolean);
      if (!lines.length) continue;
      for (const item of merge(lines.map(line=>({line,source:'note'})))) {
        const checkKey='note-grocery:'+JSON.stringify([id,item.key]);
        const prior=Object.entries(checksByWeek || {}).reduce((sum,[w,checks])=>sum+(w<week?(checks[checkKey]||0):0),0);
        const remaining=item.quantity-prior;
        if (remaining <= 1e-9) continue;
        const parsed=item.measurement;
        const quantity=parsed?remaining:undefined;
        const line=quantity===undefined||remaining===item.quantity?item.line:amountLine(parsed,remaining);
        result.push({source:'note',line,parsed:{...parsed,key:item.key,line,quantity},noteCheck:{id,key:checkKey,quantity:remaining}});
      }
    }
    return result;
  }
  return Object.assign(merge,{noteLines});
})();
if(typeof module!=='undefined')module.exports=mergeGroceries;
