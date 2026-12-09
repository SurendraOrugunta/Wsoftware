// Helio ServiceDesk - end-user portal (self service)
'use strict';
(() => {
  const { h, icon, clear, api, toast, matField, button, dialog, richText, fmtLong } = UI;
  const S = { me: null, catalog: null, categoryId: null };
  const root = document.querySelector('enduser-root');
  // display order of catalog items per category (as observed in the reference catalog)
  const ORDER = ['BSG Labs Request', 'FedRAMP Request', 'FinOps Service Request', 'VM Armorcode Service Request', 'VPAT Mgmt Service Request', 'Capacity', 'CloudOps Onboarding/Offboarding/Product Support', 'ServiceOps Request',
    'SEDA - Automation Request Intake & Approvals', 'SEDA - Automation Backlog for Development & Delivery', 'SEDA - Automation Off-boarding Request', 'SEDA - Deploy & Enable Automation Platform', 'SEDA - Automation Update & Enhancement Request',
    'SEDA - Automation Support & Issue Reporting', 'CPE Catalog Form Request', 'TPR Admin', 'CES FinOps Security', 'Cloud Project Request', 'CPE - Cloud Platform Engineering', 'CPE - Cloud Security Request', 'CPE - Access Request',
    'Clarity SaaS (Commercial)', 'BSG Release and Resource Management', 'ConnectAll Request'];

  function go(path) { history.pushState({}, '', path); route(); }
  window.addEventListener('popstate', route);
  let content;
  async function route() {
    if (!S.me) { try { S.me = await api('GET', '/api/me'); S.catalog = await api('GET', '/api/catalog'); } catch { S.me = null; } }
    if (!S.me || location.pathname === '/internal-login' || location.pathname === '/') { if (S.me) { history.replaceState({}, '', '/portal/home'); } else return renderLogin(); }
    renderFrame();
    const p = location.pathname;
    let m;
    if ((m = p.match(/^\/portal\/catalog\/item\/(\d+)/))) renderItem(Number(m[1]));
    else if (p.startsWith('/portal/catalog')) renderCatalog();
    else if ((m = p.match(/^\/portal\/ticket\/(\w+)/))) renderTicket(m[1]);
    else if ((m = p.match(/^\/portal\/search/))) renderSearch(new URLSearchParams(location.search).get('q') || '');
    else renderHome();
  }

  function renderLogin() {
    const user = h('input', { class: 'mat-input-element', 'aria-label': 'Enter your user name', placeholder: 'User name / e-mail', autocomplete: 'username' });
    const pw = h('input', { type: 'password', class: 'mat-input-element', 'aria-label': 'Enter your password', placeholder: 'Password', autocomplete: 'current-password' });
    const err = h('div', { class: 'form-error', role: 'alert' });
    clear(root).appendChild(h('div', { class: 'login-page eup' }, h('div', { class: 'login-card' }, h('form', { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { await api('POST', '/api/login', { username: user.value, password: pw.value }); S.me = null; history.replaceState({}, '', '/portal/home'); await route(); announce(); } catch (x) { err.textContent = x.message; }
    } }, h('div', { class: 'brand' }, h('img', { src: '/assets/images/logo.svg', alt: 'Helio', class: 'img-icon' }), h('div', null, h('div', { class: 'brand-name' }, 'Helio Self Service'), h('div', { class: 'brand-sub' }, 'Example Corp employee portal'))),
    matField({ label: 'User name', req: true, control: user }), matField({ label: 'Password', req: true, control: pw }), err,
    h('button', { type: 'submit', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base login-btn' }, h('span', { class: 'mat-button-wrapper' }, h('span', null, 'Sign In')))))));
  }
  function announce() {
    const d = dialog('enduser-announcement', [h('div', { class: 'dialog-title' }, 'Welcome to Helio Self Service'), h('div', { class: 'dialog-body' }, 'Browse the service catalog to raise a request, or search your tickets from the top bar.'),
      h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base', onclick: () => d.close() }, h('span', { class: 'mat-button-wrapper' }, h('span', null, 'Close'))))], { width: 420 });
  }

  function renderFrame() {
    if (root.querySelector('enduser-wolken-support')) return;
    const search = h('input', { class: 'global-input-search', placeholder: 'Search', 'aria-label': 'Search tickets', onkeydown: (e) => { if (e.key === 'Enter') go(`/portal/search?q=${encodeURIComponent(search.value.trim())}`); } });
    content = h('div', { class: 'eup-content' });
    clear(root).appendChild(h('enduser-wolken-support', null, h('enduser-wolken-support-frame-layout', null, h('div', { class: 'eup-frame' },
      h('header', { class: 'eup-header' }, h('div', { class: 'brand-mini pointer', onclick: () => go('/portal/home') }, h('img', { src: '/assets/images/logo.svg', alt: 'Helio', class: 'img-icon' }), h('b', null, 'Helio'), h('span', { class: 'muted' }, ' Self Service')),
        h('nav', { class: 'eup-nav' }, h('span', { id: 'mainMenu_home', class: 'pointer', onclick: () => go('/portal/home') }, 'Home'), h('span', { id: 'mainMenu_service_catalog', class: 'pointer', onclick: () => go('/portal/catalog') }, 'Service Catalog')),
        h('div', { class: 'global-search' }, icon('search'), search),
        h('div', { class: 'eup-user' }, h('span', { class: 'avatar' }, S.me.initials), h('a', { class: 'pointer', onclick: async () => { await api('POST', '/api/logout'); S.me = null; history.replaceState({}, '', '/internal-login'); route(); } }, 'Sign out'))),
      h('div', null, h('mat-sidenav-container', { class: 'mat-sidenav-container' }, h('mat-sidenav-content', { class: 'mat-sidenav-content' }, h('div', null, content))))))));
  }
  // item details sit directly in the content div (positional locators: mat-sidenav-content/div/div/enduser-item-details)
  function setContent(node) { clear(content).appendChild(node.tagName === 'ENDUSER-ITEM-DETAILS' ? node : h('div', null, node)); }

  function renderHome() {
    setContent(h('div', { class: 'page' }, h('h2', null, `Hello, ${S.me.name}`), h('div', { class: 'cards' },
      h('div', { class: 'card stat pointer', onclick: () => go('/portal/catalog') }, icon('storefront'), h('div', null, 'Service Catalog'), h('div', { class: 'muted' }, 'Request services and access')),
      h('div', { class: 'card stat' }, icon('search'), h('div', null, 'Track a request'), h('div', { class: 'muted' }, 'Search by ticket ID from the top bar')))));
  }

  function itemsOf(catId) {
    return S.catalog.items.filter((i) => i.categoryId === catId).sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name));
  }
  function renderCatalog() {
    const cats = S.catalog.categories;
    if (!S.categoryId) S.categoryId = cats[0].id;
    const items = itemsOf(S.categoryId);
    setContent(h('enduser-wolken-support-service-catalog', null, h('div', { class: 'page catalog' },
      h('aside', { class: 'cat-list' }, h('div', { class: 'section-title' }, 'Categories'), cats.map((c) => h('div', { class: `cat ${c.id === S.categoryId ? 'active' : ''}` }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); S.categoryId = c.id; renderCatalog(); } }, c.name)))),
      h('section', { class: 'item-list' }, h('div', { class: 'section-title' }, cats.find((c) => c.id === S.categoryId).name),
        h('table', { class: 'mat-table catalog-table', role: 'table' }, h('tbody', { role: 'rowgroup' }, items.map((it) => {
          const desc = h('div', { class: 'panel-body', style: 'display:none' }, it.faq ? it.faq[0][1] : `Raise a ${it.name}.`);
          return h('tr', { role: 'row' }, h('td', { role: 'cell' }, h('mat-accordion', null, h('mat-expansion-panel', { class: 'mat-expansion-panel' },
            h('mat-expansion-panel-header', { class: 'mat-expansion-panel-header' }, h('span', { class: 'mat-content' }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); go(`/portal/catalog/item/${it.id}`); } }, it.name)),
              h('span', { class: 'mat-expansion-indicator pointer', onclick: () => { desc.style.display = desc.style.display ? '' : 'none'; } }, icon('expand_more'))), desc))));
        })))))));
  }

  function renderItem(itemId) {
    const item = S.catalog.items.find((i) => i.id === itemId);
    if (!item) return setContent(h('div', { class: 'page' }, 'Item not found'));
    const form = ItemForm.build({ item, catalog: S.catalog, variant: 'eup' });
    const watchers = [];
    const wView = h('div', { class: 'chips' });
    const err = h('div', { class: 'form-error', role: 'alert' });
    const faq = item.faq || [['What will I receive with this request?', `The ${item.name} service.`], ['Who will need to approve?', "Requester's Manager"]];
    const submit = h('button', { id: 'createSubmitBtn', type: 'button', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base', onclick: async () => {
      err.textContent = '';
      const missing = form.validate();
      if (missing.length) { err.textContent = `Please fill the mandatory fields: ${missing.join(', ')}`; toast(err.textContent, 'error'); return; }
      submit.disabled = true;
      try { const r = await api('POST', '/api/tickets', { ticketType: 'Service Request', itemId: item.id, values: form.values, watchers }); toast(`Request ${r.displayId} submitted successfully`); go(`/portal/ticket/${r.id}`); }
      catch (e) { err.textContent = e.message; submit.disabled = false; }
    } }, h('span', { class: 'mat-button-wrapper' }, ' Submit '));
    setContent(h('enduser-item-details', null, h('div', null, h('section', { class: 'item-details' }, h('div', { class: 'item-scroll' },
      h('div', { class: 'item-title' }, h('h2', null, item.name), h('a', { class: 'pointer', onclick: () => go('/portal/catalog') }, '← Back to catalog')),
      h('div', { class: 'faq card' }, h('div', { class: 'section-title' }, "FAQ's"), h('table', { class: 'faq-table' }, h('tbody', null, faq.map(([q, a]) => h('tr', null, h('td', { class: 'q' }, q), h('td', { role: 'cell' }, h('span', null, a))))))),
      h('div', null, h('div', { class: 'card' }, h('enduser-wolken-support-request-creation', null, h('section', null, h('div', null, h('form', { onsubmit: (e) => e.preventDefault() },
        h('div', null, h('div', null, h('div', null, [...form.el.children]))),
        h('div', { class: 'extra' }, h('span', { class: 'extra-label' }, 'Watchers'), h('span', { id: 'addWatchers', class: 'pointer', title: 'Add watchers', onclick: () => watchersDialog(watchers, wView) }, icon('add_circle_outline')), wView),
        err, h('div', { class: 'form-actions' }, submit))))))))))));
  }
  function watchersDialog(watchers, view) {
    const picked = [];
    const chips = h('div', { class: 'chips' });
    const draw = () => { clear(chips); picked.forEach((p) => chips.appendChild(h('span', { class: 'mat-chip' }, p.label))); };
    const input = h('input', { class: 'mat-autocomplete-trigger mat-chip-input mat-input-element mat-form-field-autofill-control cdk-text-field-autofill-monitored', placeholder: 'Search watchers', autocomplete: 'off' });
    input.addEventListener('input', async () => {
      const v = input.value.trim(); if (v.length < 3) return UI.closePanel();
      const users = await api('GET', `/api/users?q=${encodeURIComponent(v)}`);
      UI.showOptions(input, users.map((u) => ({ label: u.label, value: u })), (o) => { if (!picked.find((p) => p.value === o.value.id)) picked.push({ label: o.value.label, value: o.value.id }); input.value = ''; draw(); });
    });
    const internal = matField({ label: 'Internal Watchers', control: input });
    internal.infix.addEventListener('click', () => input.focus());
    const email = h('input', { class: 'mat-input-element', placeholder: 'Add Email', 'aria-label': 'Add Email' });
    const emailFF = h('mat-form-field', { class: 'mat-form-field mat-form-field-appearance-outline' }, h('div', { class: 'mat-form-field-wrapper' }, h('div', { class: 'mat-form-field-flex' }, h('div', { class: 'mat-form-field-infix' }, email))));
    const addEmail = () => {
      const v = email.value.trim(); if (!v) return;
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return toast('Please enter a valid e-mail address', 'error');
      picked.push({ label: v, value: v }); email.value = ''; draw();
    };
    const d = dialog('enduser-watchers', [h('div', { class: 'dialog-title' }, 'Watchers'), h('mat-dialog-content', null,
      h('div', null, h('enduser-wolken-elastic-search', null, h('div', null, internal))), chips,
      h('div', null, h('div', { class: 'row' }, h('div', null, emailFF), h('span', { class: 'pointer', title: 'Add e-mail', onclick: addEmail }, icon('add_circle_outline'))))),
    h('div', { class: 'dialog-actions' }, h('button', { type: 'button', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base', onclick: () => {
      addEmail(); watchers.push(...picked.map((p) => p.value)); clear(view); picked.forEach((p) => view.appendChild(h('span', { class: 'mat-chip' }, p.label))); d.close();
    } }, h('span', null, 'Submit')))], { width: 560 });
  }

  async function renderSearch(q) {
    const rows = q ? await api('GET', `/api/search?q=${encodeURIComponent(q)}`) : [];
    setContent(h('div', { class: 'page' }, h('h2', null, `Search results for "${q}"`), rows.length ? rows.map((r) => h('div', { class: 'card result' },
      h('div', null, h('b', null, r.display_id), h('span', { class: 'muted' }, ` ${r.subject}`)), h('div', { class: 'muted' }, `${r.status} / ${r.sub_status}`),
      h('button', { type: 'button', class: 'mat-focus-indicator mat-stroked-button mat-primary mat-button-base', onclick: () => go(`/portal/ticket/${r.id}`) }, h('span', { class: 'mat-button-wrapper' }, h('span', null, 'View Ticket Details')))))
      : h('div', { class: 'empty' }, 'No tickets found')));
  }

  async function renderTicket(id) {
    let t;
    try { t = await api('GET', `/api/tickets/${id}`); } catch (e) { return setContent(h('div', { class: 'page' }, e.message)); }
    const field = (id2, label, value) => h('div', { id: id2, class: 'info_detail_field' }, h('div', null, h('span', { class: 'info_detail_field__label' }, label)), h('span', { class: 'info_detail_field__value' }, h('span', null, value)));
    const pendingMine = t.approvals.some((a) => a.status === 'Pending' && a.approvers.some((x) => x.user_id === S.me.id && x.status === 'Pending'));
    setContent(h('div', { class: 'page ticket' }, h('div', { class: 'page-head' }, h('h2', null, `${t.displayId} · ${t.subject}`), pendingMine ? h('button', { id: 'approverejectbtn', type: 'button', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base', onclick: () => decide(t) }, h('span', { class: 'mat-button-wrapper' }, 'Approve/Reject')) : null),
      h('div', { class: 'card summary-cards' },
        field('cc_Requester', 'Requester:', t.requester.name), field('cc_Status', 'Status:', t.status), field('cc_Item', 'Item', t.item.name), field('cc_Created By ', 'Created by:', t.creator?.name || ''),
        field('cc_Requester Email ', 'Requester Email:', t.requesterEmail), field('cc_Team 123 ', 'Team', t.team?.name || ''), field('cc_Category', 'Category:', t.category || ''), field('cc_Sub-Category', 'Sub-Category:', t.subCategory || ''),
        field('cc_Sub Status', 'Sub Status:', t.subStatus), field('cc_Created On', 'Created On:', fmtLong(t.createdAt))),
      h('div', { class: 'card' }, h('div', { class: 'section-title' }, 'Request details'), h('div', { class: 'kv-grid' }, Object.entries(t.fields).map(([k, v]) => h('div', { class: 'kv' }, h('span', { class: 'k' }, k), h('span', { class: 'v' }, Array.isArray(v) ? v.join(', ') : String(v))))),
        h('div', { class: 'desc' }, richText(t.description))),
      h('div', { class: 'card' }, h('div', { class: 'section-title' }, 'Approvals'), t.approvals.length ? t.approvals.map((a) => h('div', { class: 'history-row' }, `${a.step_no}. ${a.description} — ${a.status}`)) : h('div', { class: 'muted' }, 'No approval required'))));
  }
  function decide(t) {
    const ta = h('textarea', { class: 'mat-input-element', formcontrolname: 'requestApprovalNotes', rows: '4', placeholder: 'Approval notes' });
    const err = h('div', { class: 'form-error' });
    const act = async (decision) => { try { await api('POST', `/api/tickets/${t.id}/decision`, { decision, note: ta.value }); d.close(); toast(`Request ${decision.toLowerCase()} successfully`); renderTicket(t.id); } catch (e) { err.textContent = e.message; } };
    const d = dialog('enduser-approve-reject', [h('div', { class: 'dialog-title' }, 'Approve / Reject'), h('mat-dialog-content', null, matField({ label: 'Notes', req: true, control: ta }), err),
      h('div', { class: 'dialog-actions' }, button('Reject', () => act('Rejected'), { cls: 'mat-stroked-button mat-warn' }), button('Approve', () => act('Approved')))], { width: 460 });
  }

  route();
})();
