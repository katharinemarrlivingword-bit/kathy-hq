const MAX_REDIRECTS = 4;
const MAX_PAGE_BYTES = 3 * 1024 * 1024;

function publicRecipeUrl(value, ownHost, base) {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value, base);
    const host = url.hostname.replace(/\.$/, '');
    if (url.protocol !== 'https:' || url.username || url.password || url.port ||
        !/^[a-z0-9.-]+\.[a-z][a-z0-9-]*$/i.test(host) ||
        /(?:^|\.)(?:localhost|local|internal|test|invalid|onion)$/.test(host) ||
        host === ownHost) return null;
    url.hash = '';
    return url;
  } catch {
    return null;
  }
}

async function readText(body, maxBytes) {
  if (!body) return '';
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let length = 0;
  let text = '';
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      length += value.byteLength;
      if (length > maxBytes) throw new Error('Page is too large.');
      text += decoder.decode(value, { stream: true });
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

function plainText(value, maxLength) {
  if (typeof value !== 'string') return '';
  const entities = { amp: '&', apos: "'", quot: '"', nbsp: ' ', lt: '<', gt: '>', frac12: '½', frac14: '¼', frac34: '¾' };
  return value.slice(0, 2 * maxLength).replace(/<[^>]*>/g, '').replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (entity, code) => {
    const lower = code.toLowerCase();
    if (!lower.startsWith('#')) return Object.hasOwn(entities, lower) ? entities[lower] : entity;
    const number = lower.startsWith('#x') ? parseInt(lower.slice(2), 16) : Number(lower.slice(1));
    return number > 0 && number <= 0x10ffff ? String.fromCodePoint(number) : entity;
  }).replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function recipeInstructions(value) {
  const lines = [];
  function visit(item, depth) {
    if (depth > 8 || lines.length >= 120 || !item) return;
    if (Array.isArray(item)) {
      for (const step of item.slice(0, 120)) visit(step, depth + 1);
    } else if (typeof item === 'string') {
      const text = plainText(item, 1800);
      if (text) lines.push(text);
    } else if (item.itemListElement) {
      const name = plainText(item.name, 160);
      if (name) lines.push(name);
      visit(item.itemListElement, depth + 1);
    } else {
      visit(item.text || item.name, depth + 1);
    }
  }
  visit(value, 0);
  return lines;
}

function recipeServings(value) {
  for (const entry of [value].flat()) {
    if (typeof entry !== 'string' && typeof entry !== 'number') continue;
    const match = /^(?:serves?\s+)?(\d+(?:\.\d+)?)\s*(?:servings?|portions?|people|persons?)?$/i.exec(String(entry).trim());
    if (match && Number(match[1]) > 0) return Number(match[1]);
  }
}
function recipeFromData(value, address, ownHost) {
  const pending = [value];
  let photoRecipe;
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') continue;
    const types = [node['@type']].flat();
    if (types.some(type => typeof type === 'string' && /(?:^|[/#])Recipe$/.test(type))) {
      const ingredients = [node.recipeIngredient].flat().slice(0, 120).map(ingredient => {
        if (typeof ingredient === 'string') return plainText(ingredient, 500);
        if (!ingredient || typeof ingredient.name !== 'string') return '';
        return plainText([ingredient.value, ingredient.unitText, ingredient.name].filter(Boolean).join(' '), 500);
      }).filter(Boolean);
      const photo = [node.image].flat().slice(0, 20).flatMap(image =>
        typeof image === 'string' ? [image] : [image?.contentUrl, image?.url])
        .map(url => publicRecipeUrl(url, ownHost, address)?.href).find(Boolean);
      const instructions = recipeInstructions(node.recipeInstructions);
      const servings = recipeServings(node.recipeYield);
      const recipe = { title: plainText(node.name, 240), ingredients, instructions, servings, photo };
      if (ingredients.length) return recipe;
      if ((photo || instructions.length) && !photoRecipe) photoRecipe = recipe;
    }
    // Main entities and graph nodes take priority over incidental recipes elsewhere on the page.
    const children = Array.isArray(node) ? node : [node.mainEntity, node['@graph'], node.itemListElement, node.item];
    for (let index = children.length - 1; index >= 0; index -= 1) pending.push(children[index]);
  }
  return photoRecipe || null;
}

function pagePhoto(html, address, ownHost) {
  const preferred = ['og:image:secure_url', 'og:image', 'twitter:image'];
  const photos = new Map();
  for (const [tag] of html.matchAll(/<meta\b(?:[^>"']|"[^"]*"|'[^']*')*>/gi)) {
    const attributes = new Map();
    for (const [, name, quoted, single, unquoted] of tag.matchAll(/\s([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)) {
      attributes.set(name.toLowerCase(), quoted ?? single ?? unquoted);
    }
    const key = (attributes.get('property') || attributes.get('name') || '').toLowerCase();
    if (!preferred.includes(key) || photos.has(key)) continue;
    const url = publicRecipeUrl(plainText(attributes.get('content'), 2048) || null, ownHost, address);
    if (url) photos.set(key, url.href);
  }
  return preferred.map(key => photos.get(key)).find(Boolean);
}

function findRecipe(html, address, ownHost) {
  const scripts = html.matchAll(/<script(?=[\s>])([^>]*?)>([\s\S]*?)<\/script\s*>/gi);
  let photoRecipe;
  for (const [, attributes, content] of scripts) {
    if (!/\stype\s*=\s*(?:"application\/ld\+json"|'application\/ld\+json'|application\/ld\+json(?=\s|$))/i.test(attributes)) continue;
    let data;
    try {
      data = JSON.parse(content.trim());
    } catch {
      continue;
    }
    const recipe = recipeFromData(data, address, ownHost);
    if (recipe?.ingredients.length) {
      return { ...recipe, photo: recipe.photo || pagePhoto(html, address, ownHost) };
    }
    if (!photoRecipe && recipe) photoRecipe = recipe;
  }
  const photo = photoRecipe?.photo || pagePhoto(html, address, ownHost);
  if (photoRecipe) return { ...photoRecipe, photo };
  return photo ? { title: '', ingredients: [], instructions: [], photo } : null;
}

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function importRecipe(request, appUrl) {
  if (request.method !== 'POST') return reply({ error: 'Use the recipe import button.' }, 405);
  const origin = request.headers.get('Origin');
  if (origin && origin !== appUrl.origin) return reply({ error: 'Open the importer in Kathy HQ.' }, 403);

  let address;
  try {
    const input = JSON.parse(await readText(request.body, 4096));
    address = publicRecipeUrl(input?.url, appUrl.hostname);
  } catch {
    return reply({ error: 'Enter a full HTTPS recipe link.' }, 400);
  }
  if (!address) return reply({ error: 'Enter a public HTTPS recipe link.' }, 400);

  try {
    const signal = AbortSignal.timeout(10000);
    for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
      const response = await fetch(address, {
        redirect: 'manual',
        signal,
        headers: {
          Accept: 'text/html, application/xhtml+xml',
          'User-Agent': 'KathyHQ Recipe Importer/1.0',
        },
      });
      if ([301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel();
        const next = publicRecipeUrl(response.headers.get('Location'), appUrl.hostname, address);
        if (!next) break;
        address = next;
        continue;
      }
      if (response.status === 403 || response.status === 429) {
        await response.body?.cancel();
        return reply({ error: 'This recipe site did not allow Kathy HQ to open the link. You can enter the recipe below.' }, 502);
      }
      if (!response.ok || !/^(text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(response.headers.get('Content-Type') || '')) {
        await response.body?.cancel();
        break;
      }
      const recipe = findRecipe(await readText(response.body, MAX_PAGE_BYTES), address, appUrl.hostname);
      if (recipe) return reply({ ...recipe, url: address.href });
      return reply({ error: 'This page doesn’t provide readable recipe details. You can enter them below.' }, 422);
    }
  } catch {
    // The link can still be saved with ingredients entered by hand.
  }
  return reply({ error: 'Could not read this recipe link. You can enter the ingredients and instructions below.' }, 502);
}
