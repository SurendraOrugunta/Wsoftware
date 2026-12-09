// Catalog item form builder shared by the agent portal and the end-user portal.
// Each field occupies a fixed "slot" inside the fields container (slots 1-14 are
// hidden system fields) so that positional locators resolve the same field.
'use strict';
const ItemForm = (() => {
  const { h, icon, picker, matField, filterOpts, api } = UI;

  function optionsFor(f, catalog) {
    const list = f.list ? catalog.lists[f.list] : f.options || [];
    return list.map((x) => ({ label: x, value: x }));
  }

  // variant: 'agent' | 'eup'
  function build({ item, catalog, variant, apiBase = '/api', onChange }) {
    const values = {};
    const tag = variant === 'eup' ? 'enduser-request-creation-fields' : 'e-request-creation-fields';
    const container = h('div', { id: 'fields-container', class: 'fields-container row wrap' });
    const bySlot = new Map(item.fields.map((f) => [f.slot, f]));
    const maxSlot = Math.max(14, ...item.fields.map((f) => f.slot));
    const rows = new Map();
    for (let slot = 1; slot <= maxSlot; slot++) {
      const f = bySlot.get(slot);
      const wrap = h(tag, { class: 'creation-field', 'data-slot': slot });
      if (!f || f.hidden) { wrap.style.display = 'none'; wrap.appendChild(h('div', { class: 'system-field' }, h('input', { type: 'hidden', name: f ? f.name : `system_${slot}` }))); container.appendChild(wrap); continue; }
      wrap.appendChild(fieldDom(f));
      wrap.dataset.field = f.name;
      rows.set(f.name, wrap);
      container.appendChild(wrap);
    }
    function refreshVisibility() {
      for (const f of item.fields) {
        const row = rows.get(f.name); if (!row) continue;
        const show = !f.showIf || values[f.showIf[0]] === f.showIf[1];
        row.style.display = show ? '' : 'none';
        if (!show) delete values[f.name];
      }
    }
    function set(name, v) { values[name] = v; refreshVisibility(); onChange && onChange(values); }

    function fieldDom(f) {
      const req = !!f.req;
      const id = f.htmlId || (variant === 'eup' && f.eupId) || f.name;
      if (f.type === 'html') return h('div', { class: 'html-field' }, h('div', { class: 'field-title' }, f.name), UI.richText(f.html));
      if (f.type === 'checkbox') {
        const cb = h('input', { type: 'checkbox', id, onchange: () => set(f.name, cb.checked ? '1' : '0') });
        return h('div', null, h('label', { class: 'checkbox-field' }, cb, ' ', f.name));
      }
      if (f.type === 'text' || f.type === 'number') {
        const input = h('input', { id, type: f.type === 'number' ? 'number' : 'text', class: 'mat-input-element wolken-native-input', 'aria-required': String(req), 'aria-label': f.name, autocomplete: 'off',
          oninput: () => set(f.name, input.value) });
        const ff = matField({ label: f.name, control: input, req });
        if (variant === 'eup') return h('div', null, h('div', null, ff));
        return h('div', null, h('e-wolken-field', null, h('e-text-field', null, h('div', { class: 'native-text-field' }, ff))));
      }
      if (f.type === 'textarea') {
        const ta = h('textarea', { id, class: 'mat-input-element wolken-native-input', rows: '3', 'aria-required': String(req), 'aria-label': f.name, oninput: () => set(f.name, ta.value) });
        const ff = matField({ label: f.name, control: h('div', { class: 'textarea-wrap' }, ta), req });
        ff.querySelector('label').setAttribute('for', id);
        return h('div', null, h('div', null, ff));
      }
      if (f.type === 'chips') {
        const chips = h('div', { class: 'chip-row' });
        const input = h('input', { id, class: 'mat-autocomplete-trigger mat-chip-input mat-input-element mat-form-field-autofill-control cdk-text-field-autofill-monitored', placeholder: 'Type e-mail and press Enter', 'aria-label': f.name });
        const list = [];
        const commit = () => {
          const v = input.value.trim(); if (!v) return;
          if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) { UI.toast(`Invalid e-mail ${v}`, 'error'); return; }
          list.push(v); input.value = ''; chips.appendChild(h('span', { class: 'mat-chip' }, v)); set(f.name, list.join(', '));
        };
        input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); commit(); } });
        input.addEventListener('blur', commit);
        input.addEventListener('input', () => { if (input.value.trim()) values[f.name] = [...list, input.value.trim()].join(', '); });
        return h('div', null, h('div', null, matField({ label: f.name, control: h('div', null, chips, input), req })));
      }
      if (f.type === 'users' || f.type === 'user') {
        const multi = f.type === 'users';
        const ff = picker({ id, label: f.name, req, multi, iconName: 'search',
          getOptions: async (t) => (t.trim().length < 2 ? [] : (await api('GET', `${apiBase}/users?q=${encodeURIComponent(t.trim())}`)).map((u) => ({ label: multi ? u.label : u.name, value: multi ? u.label : u.name }))),
          onPick: (v) => set(f.name, multi ? v.join(', ') : v) });
        return h('div', null, h('div', null, ff));
      }
      // select / multiselect / lookup
      const isLookup = f.type === 'lookup';
      const ff = picker({ id, label: f.name, req, multi: f.type === 'multiselect', lookup: isLookup, iconName: isLookup ? 'search' : 'keyboard_arrow_down', tabindex: f.tabindex ? String(f.tabindex) : undefined,
        attrs: f.type === 'multiselect' ? { 'data-multi': '1' } : {},
        getOptions: (t) => filterOpts(optionsFor(f, catalog), t), onPick: (v) => set(f.name, v) });
      if (f.type === 'multiselect') { ff.input.id = id; ff.input.setAttribute('aria-label', f.name); }
      if (isLookup) {
        // search icon opens a list of links (lookup dialog)
        const suffix = ff.querySelector('.mat-form-field-suffix:last-child');
        const clone = suffix.cloneNode(true);
        suffix.replaceWith(clone);
        clone.addEventListener('mousedown', (e) => { e.preventDefault(); UI.closePanel(); lookupDialog(f, (v) => { ff.input.value = v; set(f.name, v); }); });
        if (variant === 'eup') return h('div', null, h('div', null, h('div', null, h('e-look-up-flex-type', null, ff))));
        return h('div', null, h('div', null, h('e-look-up-flex-type', null, ff)));
      }
      if (variant === 'eup') return h('div', null, h('div', null, h('div', null, ff)));
      return h('div', null, h('div', null, ff));
    }

    function lookupDialog(f, pick) {
      const opts = optionsFor(f, catalog);
      const d = UI.dialog('e-lookup-dialog', [h('div', { class: 'dialog-title' }, f.name, h('button', { class: 'icon-btn', type: 'button', onclick: () => d.close() }, icon('close', 'icon-sm'))),
        h('mat-dialog-content', { class: 'lookup-list' }, opts.map((o) => h('div', { class: 'lookup-row' }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); pick(o.value); d.close(); } }, o.label))))], { width: 420 });
    }

    refreshVisibility();
    return {
      el: container, values,
      validate() {
        const missing = [];
        for (const f of item.fields) {
          if (!f.req || f.hidden || f.type === 'html') continue;
          if (f.showIf && values[f.showIf[0]] !== f.showIf[1]) continue;
          const v = values[f.name];
          if (v === undefined || (Array.isArray(v) ? !v.length : !String(v).trim())) missing.push(f.name);
        }
        for (const row of rows.values()) row.classList.toggle('invalid', missing.includes(row.dataset.field));
        return missing;
      },
    };
  }

  // read-only "Ticket Information" rendering for the ticket summary
  function summaryRows(ticket) {
    const out = [];
    for (const f of ticket.item.fields) {
      if (f.hidden || f.type === 'html' || f.type === 'checkbox') continue;
      const raw = ticket.fields[f.name];
      if (raw === undefined) continue;
      const v = Array.isArray(raw) ? raw.join(', ') : String(raw);
      if (f.type === 'multiselect') {
        out.push(h('div', { class: 'sf' }, h('label', { for: f.name }, f.name), h('div', { class: 'custom-autocomplete-input-container' },
          h('input', { id: f.name.replace(/[^A-Za-z0-9]+/g, '_').replace(/_+$/, ''), type: 'text', class: 'wolken-native-input full-width wolken-native-outline ng-untouched ng-pristine ng-valid', readonly: true, value: v }))));
      } else if (['text', 'textarea', 'number', 'chips'].includes(f.type)) {
        out.push(h('div', { class: 'sf' }, h('label', { for: f.name }, `${f.name} `, f.req ? h('span', { class: 'req' }, '*') : null),
          h('div', { class: 'native-text-field' }, h('input', { type: 'text', class: 'wolken-native-input full-width wolken-native-outline ng-untouched ng-pristine ng-valid', readonly: true, value: v }))));
      } else {
        out.push(h('div', { class: 'sf' }, h('label', { for: f.name }, f.name), h('div', { class: 'custom-autocomplete-input-container' },
          h('input', { type: 'text', class: 'wolken-native-input full-width wolken-native-outline ng-untouched ng-pristine ng-valid', readonly: true, value: v }))));
      }
    }
    return out;
  }
  return { build, summaryRows };
})();
