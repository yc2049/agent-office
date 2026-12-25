// Small helpers for the page.

export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

export const $ = (s) => document.querySelector(s);

export function setText(sel, text) { $(sel).textContent = text; }
