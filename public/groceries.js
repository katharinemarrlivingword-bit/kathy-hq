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
      if (['tomatoes', 'potatoes'].includes(word)) return word.slice(0, -2);
      if (word.endsWith('ies')) return word.slice(0, -3) + 'y';
      if (/(?:ss|us|is|as|cs)$/.test(word)) return word;
      return word.replace(/s$/, '');
    });
  }

  function parseLine(line) {
    const expanded = line.replace(/[¼½¾⅓⅔⅛⅜⅝⅞]/g, digit => ' ' + fractions[digit]).trim();
    const match = amount.exec(expanded);
    const plain = { key: 'text:' + line.toLowerCase().replace(/\s+/g, ' '), line };
    if (!match) return plain;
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

  const format = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3, useGrouping: false });
  const sourceNames = { ticktick: 'TickTick', meal: 'Meal Plans' };
  return lines => {
    const items = new Map();
    for (const { line: raw, source } of lines) {
      const line = raw.trim();
      if (!line) continue;
      const item = parseLine(line);
      const existing = items.get(item.key);
      if (!existing) items.set(item.key, { ...item, sources: { [source]: item.quantity } });
      else if (item.quantity !== undefined) {
        existing.quantity += item.quantity;
        existing.sources[source] = (existing.sources[source] || 0) + item.quantity;
        const unit = existing.quantity === 1 ? existing.unit?.single : existing.unit?.plural;
        existing.line = [format.format(existing.quantity), unit, existing.name].filter(Boolean).join(' ');
      } else {
        existing.sources[source] = undefined;
      }
    }
    return Array.from(items.values(), item => {
      const portions = Object.entries(item.sources);
      const breakdown = portions.length > 1 ? portions.map(([source, quantity]) => {
        if (quantity === undefined) return sourceNames[source];
        const unit = quantity === 1 ? item.unit?.single : item.unit?.plural;
        return [format.format(quantity), unit, 'from', sourceNames[source]].filter(Boolean).join(' ');
      }).join(' + ') : '';
      return { key: item.key, line: item.line, quantity: item.quantity ?? 1, breakdown };
    });
  };
})();
