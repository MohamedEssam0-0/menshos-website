#!/usr/bin/env node
// Writes the Arabic menu into index.html, so search engines and AI tools that do not run JavaScript can read it.
//
// It runs the page's own data and render functions (MENU, renderBS, renderMenu), so the static copy is exactly
// what the page renders in Arabic; the page still re-renders on load (English switch, basket and so on).
//
//   node scripts/prerender-menu.mjs           rewrite the static menu in index.html
//   node scripts/prerender-menu.mjs --check   exit 1 if the static menu in index.html is stale (Netlify runs this)
//
// Run it after changing MENU, SAUCES, ADD_ONS, BS_IDS, getFoodImage or the renderBS/renderMenu templates.
// Node built-ins only: no packages.

import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const INDEX = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'index.html');
const INIT_MARKER = '// ═══════════════════════ INIT ═══════════════════════';
// Containers the renderers fill. `text` ones are set with textContent, so they are escaped when written.
const TARGETS = [
    { id: 'bs-grid' },
    { id: 'appetite-menu-summary', text: true },
    { id: 'cat-menu-list' },
    { id: 'menu-tabs' },
    { id: 'menu-body' },
];
const EXPECTED = { categories: 16, cards: 80, bestsellers: 5 };

const fail = message => { console.error(`prerender-menu: ${message}`); process.exit(1); };
const escapeText = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// A stub that allows only the listed members. Any other read or write throws, so a new browser side effect
// in the script fails this build loudly instead of being silently ignored.
function strict(name, members) {
    return new Proxy(members, {
        get(target, key) {
            if (key in target) return target[key];
            throw new Error(`unexpected browser access: ${name}.${String(key)}`);
        },
        set(target, key, value) {
            const descriptor = Object.getOwnPropertyDescriptor(target, key);
            if (descriptor?.set) { descriptor.set.call(target, value); return true; }
            throw new Error(`unexpected browser write: ${name}.${String(key)}`);
        },
    });
}

function render(html) {
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(match => match[1]);
    const app = scripts.filter(source => source.includes('function renderMenu('));
    if (app.length !== 1) fail('expected exactly one inline script with renderMenu()');
    const parts = app[0].split(INIT_MARKER);
    if (parts.length !== 2) fail('expected the INIT marker exactly once in the app script');

    const output = {};
    const element = id => strict(`#${id}`, {
        set innerHTML(value) { output[id] = { html: value }; },
        set textContent(value) { output[id] = { text: value }; },
        set className(value) { output[`${id}.class`] = value; },
        addEventListener() {},
    });
    const document = strict('document', {
        getElementById: element,
        addEventListener() {},
        fonts: strict('document.fonts', { ready: strict('document.fonts.ready', { then() {} }) }),
    });
    const context = vm.createContext({ document, console });
    try {
        // Only the definitions part: data, helpers and renderers. Browser start-up code comes after INIT.
        vm.runInContext(parts[0], context, { filename: 'index.html (app script before INIT)' });
        vm.runInContext("lang = 'ar'; renderBS(); renderMenu();", context);
        // Plain copy of the dish list (id + price), to check every dish made it into the output.
        output.items = JSON.parse(vm.runInContext('JSON.stringify(MENU.flatMap(c => c.items.map(i => ({ id: i.id, price: i.price }))))', context));
    } catch (error) {
        fail(error.message);
    }
    return output;
}

function check(html, output) {
    for (const { id } of TARGETS) if (!output[id]) fail(`renderer did not fill #${id}`);
    // The static container must already have the class renderBS() gives it, or the grid changes shape when JS runs.
    const sourceClass = html.match(/<div class="([^"]*)" id="bs-grid">/)?.[1];
    if (sourceClass !== output['bs-grid.class']) {
        fail(`#bs-grid has class "${sourceClass}" in index.html but renderBS() sets "${output['bs-grid.class']}"; make them the same`);
    }
    const body = output['menu-body'].html;
    const count = pattern => (body.match(pattern) || []).length;
    const categories = count(/class="cat-block"/g);
    const cards = count(/class="icard fi"/g);
    const bestsellers = (output['bs-grid'].html.match(/class="icard fi"/g) || []).length;
    if (categories !== EXPECTED.categories || cards !== EXPECTED.cards || bestsellers !== EXPECTED.bestsellers) {
        fail(`expected ${EXPECTED.categories} categories, ${EXPECTED.cards} dishes, ${EXPECTED.bestsellers} best sellers; ` +
            `got ${categories}, ${cards}, ${bestsellers}. If the menu really changed, update EXPECTED in this script.`);
    }
    // Every dish must appear with its own button and its price.
    for (const { id, price } of output.items) {
        const card = body.split(`id="btn-${id}"`);
        if (card.length !== 2) fail(`dish ${id} is missing (or repeated) in the rendered menu`);
        if (!card[0].slice(card[0].lastIndexOf('class="icard fi"')).includes(`class="icard-price">${price} <small>`)) {
            fail(`dish ${id}: price ${price} is missing from its card`);
        }
    }
}

function inject(html, output) {
    let result = html;
    for (const { id, text } of TARGETS) {
        const value = text ? escapeText(output[id].text) : output[id].html;
        const block = new RegExp(`(<!-- prerender:${id} -->)[\\s\\S]*?(<!-- /prerender:${id} -->)`, 'g');
        const found = result.match(block);
        if (!found || found.length !== 1) fail(`expected one pair of prerender:${id} markers in index.html`);
        result = result.replace(block, (_, open, close) => open + value + close);
    }
    return result;
}

// Compare with LF line endings, so a CRLF checkout (e.g. Windows) is not reported as stale.
const html = fs.readFileSync(INDEX, 'utf8').replace(/\r\n/g, '\n');
const output = render(html);
check(html, output);
const next = inject(html, output);

if (process.argv.includes('--check')) {
    if (next !== html) fail('the static menu in index.html is stale. Run: node scripts/prerender-menu.mjs');
    console.log('prerender-menu: static menu is up to date');
} else if (next === html) {
    console.log('prerender-menu: already up to date');
} else {
    fs.writeFileSync(INDEX, next);
    console.log('prerender-menu: index.html updated');
}
