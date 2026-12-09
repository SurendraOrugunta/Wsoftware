// Helio UI toolkit: tiny DOM builder + Material-like widgets whose DOM structure
// mirrors the reference application so the existing test locators resolve.
'use strict';
const UI = (() => {
  // ---------- DOM ----------
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) {
      for (const [k, v] of Object.entries(props)) {
        if (v === undefined || v === null || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'style') el.setAttribute('style', v);
        else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
        else if (k === 'value') el.value = v;
        else if (k === 'html') el.innerHTML = v; // only used with sanitised content
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    append(el, kids);
    return el;
  }
  function append(el, kids) {
    for (const k of kids.flat(Infinity)) {
      if (k === null || k === undefined || k === false) continue;
      el.appendChild(k instanceof Node ? k : document.createTextNode(String(k)));
    }
    return el;
  }
  const GLYPH = { keyboard_arrow_down: '▾', unfold_more: '⇕', search: '⌕', person_search: '⌕', close: '✕', add: '+', add_circle_outline: '⊕', home: '⌂', delete: '🗑', menu: '☰', help_outline: '?', info_outline: 'ⓘ', info: 'ⓘ',
    attach_file: '📎', upload: '⇪', description: '📄', chevron_left: '‹', chevron_right: '›', refresh: '↻', filter_list: '⧩', expand_more: '▾', storefront: '🛒', call_received: '↙', fact_check: '☑' };
  const icon = (name, cls = '') => h('mat-icon', { class: `mat-icon notranslate material-icons mat-ligature-font mat-icon-no-color ${cls}`.trim(), role: 'img', 'aria-hidden': 'true', 'data-g': GLYPH[name] || '•' }, name);
  const clear = (el) => { while (el.firstChild) el.removeChild(el.firstChild); return el; };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Safe rich-text rendering: keeps text, line breaks and images; <p> becomes <div>.
  function richText(html) {
    const tpl = document.createElement('template');
    tpl.innerHTML = String(html || '');
    const out = h('div', { class: 'rich' });
    (function walk(src, dst) {
      for (const n of src.childNodes) {
        if (n.nodeType === 3) dst.appendChild(document.createTextNode(n.nodeValue));
        else if (n.nodeType === 1) {
          const tag = n.tagName.toLowerCase();
          if (tag === 'img') { const s = n.getAttribute('src') || ''; if (/^(\/files\/|data:image\/)/.test(s)) dst.appendChild(h('img', { src: s, class: 'note-img', alt: 'image' })); }
          else if (tag === 'br') dst.appendChild(h('br'));
          else if (['script', 'style', 'iframe', 'object'].includes(tag)) continue;
          else { const d = h(['b', 'strong', 'i', 'em', 'u', 'ul', 'ol', 'li'].includes(tag) ? tag : 'div'); walk(n, d); dst.appendChild(d); }
        }
      }
    })(tpl.content, out);
    return out;
  }

  // ---------- HTTP ----------
  async function api(method, url, body, isForm) {
    const opt = { method, headers: {}, credentials: 'same-origin' };
    if (body !== undefined) {
      if (isForm) opt.body = body; else { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    }
    // the end-user portal sets window.HELIO_API_PREFIX = '/portal-api' so both portals can share one origin
    if (window.HELIO_API_PREFIX && url.startsWith('/api/')) url = window.HELIO_API_PREFIX + url.slice(4);
    const r = await fetch(url, opt);
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    if (!r.ok) { const e = new Error(data?.message || `Request failed (${r.status})`); e.status = r.status; throw e; }
    return data;
  }

  // ---------- overlay container ----------
  let overlay;
  function overlayContainer() {
    if (!overlay) {
      overlay = h('div', { class: 'cdk-overlay-container' },
        h('div', { class: 'cdk-global-overlay-wrapper detail-host' }),
        h('div', { class: 'cdk-overlay-connected-position-bounding-box popover-host' }));
      document.body.appendChild(overlay);
    }
    return overlay;
  }
  const detailHost = () => overlayContainer().children[0];
  const popoverHost = () => overlayContainer().children[1];

  // ---------- toast ----------
  function toast(msg, kind = 'ok') {
    const host = document.getElementById('toast-host');
    const t = h('div', { class: `toast toast-${kind}`, role: 'status' }, h('span', null, msg));
    host.appendChild(t);
    setTimeout(() => t.remove(), kind === 'error' ? 6000 : 4000);
  }

  // ---------- dropdown panel (mat-autocomplete / mat-select) ----------
  let openPanel = null;
  function closePanel() { if (openPanel) { openPanel.pane.remove(); openPanel = null; } }
  document.addEventListener('mousedown', (e) => {
    if (openPanel && !openPanel.pane.contains(e.target) && !openPanel.anchor.contains(e.target)) closePanel();
  }, true);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { closePanel(); } });

  // options: [{label, value, html?}]  onPick(option)
  function showOptions(anchor, options, onPick, { cls = '' } = {}) {
    closePanel();
    const r = anchor.getBoundingClientRect();
    const list = h('div', { class: `mat-autocomplete-panel mat-select-panel ${cls}`, role: 'listbox' },
      options.length ? options.map((o) => h('mat-option', { class: 'mat-option mat-focus-indicator', role: 'option', tabindex: '0', onclick: (e) => { e.stopPropagation(); closePanel(); onPick(o); } },
        h('span', { class: 'mat-option-text' }, h('span', null, o.label))))
        : h('div', { class: 'no-options' }, 'No records found'));
    const pane = h('div', { class: 'cdk-overlay-pane dropdown-pane', style: `left:${Math.round(r.left)}px;top:${Math.round(r.bottom + 2)}px;min-width:${Math.max(180, Math.round(r.width))}px` }, list);
    overlayContainer().appendChild(pane);
    const maxH = window.innerHeight - r.bottom - 12;
    if (maxH < 160) pane.style.top = `${Math.max(8, Math.round(r.top - Math.min(260, list.scrollHeight) - 2))}px`;
    openPanel = { pane, anchor };
    return pane;
  }

  // ---------- dialogs ----------
  function dialog(component, content, { width = 560, onClose } = {}) {
    closePanel();
    const backdrop = h('div', { class: 'cdk-overlay-backdrop cdk-overlay-dark-backdrop' });
    const container = h('mat-dialog-container', { class: 'mat-dialog-container', role: 'dialog', 'aria-modal': 'true', tabindex: '-1' });
    const comp = component ? h(component) : container;
    if (component) container.appendChild(comp);
    append(comp, [content]);
    const pane = h('div', { class: 'cdk-overlay-pane dialog-pane', style: `width:${width}px` }, container);
    const wrap = h('div', { class: 'cdk-global-overlay-wrapper dialog-wrapper' }, backdrop, pane);
    overlayContainer().appendChild(wrap);
    const api = { el: comp, close() { wrap.remove(); onClose && onClose(); } };
    return api;
  }
  function confirm(message, onYes) {
    const d = dialog('e-confirmation-dialog', [
      h('div', { class: 'dialog-body' }, message),
      h('div', { class: 'dialog-actions' },
        h('button', { class: 'mat-focus-indicator mat-stroked-button mat-button-base', type: 'button', onclick: () => d.close() }, h('span', { class: 'mat-button-wrapper' }, 'No')),
        h('button', { id: 'yes_confirmdialog', class: 'mat-focus-indicator mat-raised-button mat-button-base mat-primary', type: 'button', onclick: () => { d.close(); onYes(); } }, h('span', { class: 'mat-button-wrapper' }, 'Yes'))),
    ], { width: 380 });
    d.el.className = 'ng-star-inserted';
    return d;
  }
  const button = (label, onclick, { cls = 'mat-raised-button mat-primary', id, type = 'button', title } = {}) =>
    h('button', { id, type, title, class: `mat-focus-indicator ${cls} mat-button-base`, onclick }, h('span', { class: 'mat-button-wrapper' }, label));

  // ---------- Material form field ----------
  // flex children: [div, div, div.infix, (div.suffix), (div.suffix2)]
  function matField({ label, control, req, suffix, extraSuffix, hint, cls = '' }) {
    const infix = h('div', { class: 'mat-form-field-infix' }, control, label ? h('span', { class: 'mat-form-field-label-wrapper' }, h('label', { class: 'mat-form-field-label', for: control.id || undefined }, h('mat-label', null, label), req ? h('span', { class: 'mat-placeholder-required' }, ' *') : null)) : null);
    const flex = h('div', { class: 'mat-form-field-flex' }, h('div', { class: 'mat-form-field-outline' }), h('div', { class: 'mat-form-field-outline mat-form-field-outline-thick' }), infix);
    if (extraSuffix) flex.appendChild(extraSuffix);
    if (suffix) flex.appendChild(suffix);
    const ff = h('mat-form-field', { class: `mat-form-field mat-form-field-appearance-outline ${cls}` },
      h('div', { class: 'mat-form-field-wrapper' }, flex, h('div', { class: 'mat-form-field-subscript-wrapper' }, hint ? h('div', { class: 'mat-form-field-hint-wrapper' }, h('mat-hint', { class: 'mat-hint' }, hint)) : null)));
    ff.infix = infix;
    return ff;
  }

  // Autocomplete/select input. getOptions(text) -> [{label,value}] (may be async)
  function picker({ id, label, req, getOptions, onPick, value = '', iconName = 'keyboard_arrow_down', typeable = true, attrs = {}, multi = false, lookup = false, tabindex }) {
    const input = h('input', { id, class: 'mat-input-element mat-autocomplete-trigger wolken-native-input', autocomplete: 'off', role: 'combobox', 'aria-label': label, 'aria-required': req ? 'true' : 'false', tabindex, readonly: typeable ? undefined : true, ...attrs });
    input.value = value;
    let selected = [];
    const open = async (filter) => {
      const opts = await getOptions(filter || '');
      showOptions(input, opts, (o) => {
        if (multi) { if (!selected.includes(o.value)) selected.push(o.value); input.value = selected.join(', '); onPick && onPick(selected.slice(), o); }
        else { input.value = o.label; onPick && onPick(o.value, o); }
      });
    };
    input.addEventListener('mousedown', (e) => { if (e.button === 0 || e.button === 2) setTimeout(() => open(typeable && !multi ? '' : ''), 0); });
    input.addEventListener('contextmenu', (e) => e.preventDefault());
    input.addEventListener('focus', () => setTimeout(() => { if (!openPanel || openPanel.anchor !== input) open(''); }, 0));
    input.addEventListener('input', () => typeable && open(multi ? input.value.split(',').pop().trim() : input.value));
    const iconEl = icon(iconName);
    const suffix = h('div', { class: 'mat-form-field-suffix' }, h('div', { class: 'suffix-icons' }, iconEl));
    suffix.addEventListener('mousedown', (e) => { e.preventDefault(); input.focus(); open(''); });
    const ff = matField({ label, control: input, req, suffix, extraSuffix: lookup ? h('div', { class: 'mat-form-field-suffix lookup-clear' }) : null });
    ff.infix.addEventListener('mousedown', (e) => { if (e.target !== input) { e.preventDefault(); input.focus(); open(''); } });
    ff.input = input; ff.iconEl = iconEl; ff.setSelected = (arr) => { selected = arr.slice(); };
    return ff;
  }
  const filterOpts = (list, text) => { const t = String(text || '').trim().toLowerCase(); return list.filter((o) => !t || o.label.toLowerCase().includes(t)); };

  // Rich text editor (TinyMCE-like). variant 'tinymce' => body#tinymce; 'plain' => div > p
  function richEditor({ variant = 'tinymce', withMenu = true, uploadImage } = {}) {
    let area;
    if (variant === 'tinymce') {
      area = document.createElement('body');
      area.id = 'tinymce'; area.className = 'mce-content-body'; area.setAttribute('contenteditable', 'true'); area.setAttribute('aria-label', 'Rich Text Area. Press ALT-0 for help.');
    } else {
      area = h('div', { class: 'rte-area', contenteditable: 'true', 'aria-label': 'External Comment (Rich Text)' }, h('p', null, h('br')));
    }
    const menu = withMenu ? h('div', { class: 'tox-menubar' },
      h('button', { type: 'button', class: 'tox-mbtn tox-mbtn--select', onclick: (e) => {
        const items = [{ label: 'Image...', title: 'Image...' }, { label: 'Link...', title: 'Link...' }];
        closePanel();
        const r = e.currentTarget.getBoundingClientRect();
        const pane = h('div', { class: 'cdk-overlay-pane dropdown-pane tox-menu', style: `left:${r.left}px;top:${r.bottom + 2}px` },
          items.map((it) => h('div', { role: 'menuitem', title: it.title, class: 'tox-collection__item', onclick: () => { closePanel(); if (it.title === 'Image...') imageDialog(); } }, it.label)));
        overlayContainer().appendChild(pane); openPanel = { pane, anchor: e.currentTarget };
      } }, h('span', { class: 'tox-mbtn__select-label' }, 'Insert'))) : null;
    function imageDialog() {
      const url = h('input', { class: 'tox-textfield', placeholder: 'Image URL' });
      const file = h('input', { type: 'file', accept: 'image/*', style: 'display:none', onchange: async () => {
        if (!file.files[0] || !uploadImage) return;
        try { const r = await uploadImage(file.files[0]); url.value = r.location; } catch (e) { toast(e.message, 'error'); }
      } });
      const d = dialog(null, h('div', { class: 'tox-dialog' }, h('div', { class: 'dialog-title' }, 'Insert/Edit Image'),
        h('div', { class: 'tox-form' }, h('label', null, 'Source'), h('div', { class: 'row' }, url, h('button', { type: 'button', title: 'Source', class: 'tox-tbtn tox-browse-url', onclick: () => file.click() }, icon('upload')), file)),
        h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'tox-button tox-button--secondary', onclick: () => d.close() }, 'Cancel'),
          h('button', { type: 'button', class: 'tox-button', onclick: () => { if (url.value) { area.appendChild(h('img', { src: url.value, alt: 'image', class: 'note-img' })); } d.close(); } }, 'Save'))), { width: 460 });
    }
    const wrap = h('div', { class: `tox tox-tinymce ${variant}` }, menu, h('div', { class: 'tox-edit-area' }, area));
    wrap.getHtml = () => area.innerHTML;
    wrap.getText = () => area.textContent.trim();
    wrap.area = area;
    return wrap;
  }

  // Simple mat-paginator. state {size, page}; total; onChange
  function paginator({ total, size, page, onChange }) {
    const pages = Math.max(1, Math.ceil(total / size));
    const sel = h('mat-select', { class: 'mat-select', role: 'combobox', 'aria-label': 'Items per page:' },
      h('div', { class: 'mat-select-trigger' }, h('div', { class: 'mat-select-value' }, h('span', null, String(size))), h('div', { class: 'mat-select-arrow-wrapper' }, h('div', { class: 'mat-select-arrow' }))));
    sel.addEventListener('click', () => showOptions(sel, [10, 20, 50, 100].map((n) => ({ label: String(n), value: n })), (o) => onChange({ size: o.value, page: 0 })));
    const from = total ? page * size + 1 : 0, to = Math.min(total, (page + 1) * size);
    const prev = h('button', { class: 'mat-paginator-navigation-previous mat-icon-button', 'aria-label': 'Previous page', type: 'button', disabled: page === 0 ? true : undefined, onclick: () => onChange({ size, page: page - 1 }) }, icon('chevron_left'));
    const next = h('button', { class: 'mat-paginator-navigation-next mat-icon-button', 'aria-label': 'Next page', type: 'button', disabled: page >= pages - 1 ? true : undefined, onclick: () => onChange({ size, page: page + 1 }) }, icon('chevron_right'));
    return h('mat-paginator', { class: 'mat-paginator' }, h('div', { class: 'mat-paginator-container' },
      h('div', { class: 'mat-paginator-page-size' }, h('div', { class: 'mat-paginator-page-size-label' }, 'Items per page:'), h('div', { class: 'mat-paginator-page-size-select' }, sel)),
      h('div', { class: 'mat-paginator-range-label' }, `${from} – ${to} of ${total}`), prev, next));
  }

  const fmtLong = (iso) => {
    if (!iso) return '';
    const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const d = new Date(iso); const p = (n) => String(n).padStart(2, '0');
    return `${p(d.getDate())}-${M[d.getMonth()]}-${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
  };
  const fmtDur = (ms) => { const s = Math.floor((ms || 0) / 1000); const p = (n) => String(n).padStart(2, '0'); return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`; };

  return { h, append, icon, clear, esc, richText, api, overlayContainer, detailHost, popoverHost, toast, showOptions, closePanel, dialog, confirm, button, matField, picker, filterOpts, richEditor, paginator, fmtLong, fmtDur };
})();
