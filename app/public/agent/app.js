// Helio ServiceDesk - agent portal (single page application)
'use strict';
(() => {
  const { h, icon, clear, api, toast, picker, matField, filterOpts, button, dialog, confirm, richEditor, paginator, richText, fmtLong, fmtDur } = UI;
  const S = { me: null, catalog: null, ticket: null, tab: 1, notesPage: { size: 10, page: 0 }, attPage: { size: 10, page: 0 }, openTask: null, createTaskOpen: false };
  const root = document.querySelector('e-root');
  const DEF = (id) => (S.catalog?.defects || []).includes(id); // intentional defects (server/src/defects.js)

  const IMG = (alt, src) => h('img', { alt, src: `/assets/images/${src}`, class: 'img-icon' });
  const INPUT_CLS = 'wolken-native-input full-width wolken-native-outline ng-untouched ng-pristine ng-valid';

  // ---------------- routing ----------------
  function go(path, replace) { history[replace ? 'replaceState' : 'pushState']({}, '', path); route(); }
  window.addEventListener('popstate', route);
  async function route() {
    const p = location.pathname;
    if (!S.me) {
      try { S.me = await api('GET', '/api/me'); S.catalog = await api('GET', '/api/catalog'); } catch { S.me = null; }
    }
    if (!S.me || p === '/login' || p === '/') { if (S.me) return go('/home', true); if (p !== '/login') history.replaceState({}, '', '/login'); return renderLogin(); }
    renderFrame();
    const m = p.match(/^\/request\/(\w+)/) || (p === '/case-view' && [0, new URLSearchParams(location.search).get('caseId')]);
    if (p.endsWith('/create-ticket')) renderCreate();
    else if (p.endsWith('/my-approvals')) renderMyApprovals();
    else renderHome();
    if (m) openTicket(m[1]); else closeTicket();
  }

  // ---------------- login ----------------
  function renderLogin() {
    closeTicket();
    const email = h('input', { type: 'text', id: 'loginEmail', class: 'mat-input-element', autocomplete: 'username', 'aria-label': 'Email' });
    const pw = h('input', { type: 'password', id: 'loginPassword', class: 'mat-input-element', autocomplete: 'current-password', 'aria-label': 'Password' });
    const err = h('div', { class: 'form-error', role: 'alert' });
    const submit = async (e) => {
      e.preventDefault(); err.textContent = '';
      try {
        await api('POST', '/api/login', { username: email.value, password: pw.value });
        S.me = null; history.replaceState({}, '', '/home'); await route();
        welcomeDialog();
      } catch (x) { err.textContent = x.message; }
    };
    clear(root).appendChild(h('e-wolken-login', null, h('div', { class: 'login-page' }, h('div', { class: 'login-card' }, h('div', { class: 'login-inner' }, h('div', { class: 'login-form-wrap' },
      h('form', { onsubmit: submit, novalidate: true },
        h('div', { class: 'brand' }, IMG('Helio', 'logo.svg'), h('div', null, h('div', { class: 'brand-name' }, 'Helio ServiceDesk'), h('div', { class: 'brand-sub' }, 'Agent workspace'))),
        h('div', null, matField({ label: 'Email', req: true, control: email })),
        h('div', null, matField({ label: 'Password', req: true, control: pw })),
        h('div', null, err, h('button', { type: 'submit', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base login-btn' }, h('span', { class: 'mat-button-wrapper' }, 'Login'))))))))));
  }
  function welcomeDialog() {
    const d = dialog('e-announcement', [h('div', { class: 'dialog-title' }, "What's new in Helio"), h('div', { class: 'dialog-body' }, 'Tasks, approvals and SLA timers are now visible in one place. Use the side tabs on a ticket to switch views.'),
      h('div', { class: 'dialog-actions' }, button('Close', () => d.close()))], { width: 440 });
  }

  // ---------------- frame / header ----------------
  let main, sidenav;
  function renderFrame() {
    if (root.querySelector('e-esd')) return;
    const gInput = h('input', { id: 'global_input', type: 'text', class: 'global-search-input', placeholder: 'Search ticket ID or subject', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') doSearch(); } });
    const results = h('div', { class: 'search-results' });
    async function doSearch() {
      clear(results);
      const rows = await api('GET', `/api/search?q=${encodeURIComponent(gInput.value)}`);
      results.appendChild(h('div', { class: 'search-panel' }, rows.length ? rows.map((r) => h('div', { class: 'search-row' },
        h('a', { class: 'wolken-font-sm pointer ticket-link', onclick: () => { clear(results); gInput.value = ''; go(`/request/${r.id}`); } }, r.display_id), h('span', { class: 'muted' }, ` ${r.subject} · ${r.status}/${r.sub_status}`)))
        : h('div', { class: 'muted' }, 'No tickets found')));
    }
    const userBtn = h('button', { class: 'mat-focus-indicator mat-icon-button avatar-btn', type: 'button', onclick: (e) => {
      UI.showOptions(e.currentTarget, [{ label: S.me.name, value: 'me' }, { label: 'Logout', value: 'logout' }], async (o) => { if (o.value === 'logout') { await api('POST', '/api/logout'); S.me = null; go('/login'); } });
    } }, h('span', { class: 'mat-button-wrapper' }, h('span', null, S.me.initials)));
    const menuSearch = h('input', { class: 'menu-search', placeholder: 'Search menu', 'aria-label': 'Search menu', oninput: () => renderMenu() });
    const menuList = h('div', { class: 'menu-list' });
    const MENU = [['Home', '/home', 'home'], ['Create ticket', '/create-ticket', 'add_circle_outline'], ['My Approvals', '/my-approvals', 'fact_check']];
    function renderMenu() {
      clear(menuList);
      const t = menuSearch.value.trim().toLowerCase();
      MENU.filter(([n]) => !t || n.toLowerCase().includes(t)).forEach(([n, path, ic], i) => menuList.appendChild(h('a', { id: i === 0 ? 'routerMenu' : undefined, class: 'menu-item', onclick: () => { sidenav.classList.remove('open'); go(path); } }, icon(ic), h('span', null, n))));
    }
    renderMenu();
    sidenav = h('mat-sidenav', { class: 'mat-sidenav main-sidenav' }, h('div', null, h('div', null, h('div', { class: 'menu-search-wrap' }, menuSearch), menuList)));
    main = h('div', { class: 'main-content' });
    clear(root).appendChild(h('e-esd', null, h('e-frame-layout', null, h('div', { class: 'frame' },
      h('e-header', null, h('mat-toolbar', { class: 'mat-toolbar header-toolbar' }, h('div', { class: 'toolbar-row' },
        h('div', { class: 'left' }, h('span', { id: 'header_menu', class: 'pointer', onclick: () => { sidenav.classList.toggle('open'); if (sidenav.classList.contains('open')) menuSearch.focus(); } }, h('span', null, icon('menu'))),
          h('span', { class: 'brand-mini', onclick: () => go('/home') }, IMG('Helio', 'logo.svg'), h('b', null, 'Helio'), h('span', { class: 'muted' }, ' ServiceDesk'))),
        h('div', { class: 'center' }, h('div', { class: 'global-search' }, icon('search'), gInput, h('button', { class: 'mat-focus-indicator mat-flat-button mat-button-base search-btn', type: 'button', onclick: doSearch }, h('span', { class: 'mat-button-wrapper' }, h('span', null, 'Search'))), results)),
        h('div', { class: 'right' }, h('div', { class: 'home-icon pointer', title: 'Home', onclick: () => go('/home') }, icon('home')),
          h('div', { class: 'actions' }, h('div', null, userBtn), h('div', null, h('button', { class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base create-btn', type: 'button', onclick: () => go('/create-ticket') }, h('span', { class: 'mat-button-wrapper' }, icon('add'), h('span', null, 'Create ticket'))))))))),
      h('mat-sidenav-container', { class: 'mat-sidenav-container' }, sidenav, h('mat-sidenav-content', { class: 'mat-sidenav-content' }, main))))));
  }

  // ---------------- home ----------------
  async function renderHome() {
    clear(main).appendChild(h('div', { class: 'page' }, h('h2', null, 'My workspace'), h('div', { class: 'muted' }, 'Loading…')));
    const [appr, list] = await Promise.all([api('GET', '/api/my-approvals').catch(() => []), api('GET', '/api/tickets').catch(() => [])]);
    const counts = (st) => list.filter((x) => x.status === st).length;
    // plain table (no mat-table / rowgroup roles, so it never matches the ticket-page locators)
    const tickets = h('div', { class: 'card home-tickets' }, h('div', { class: 'section-title' }, `Service requests (${list.length})`),
      list.length ? h('table', { class: 'home-table' }, h('thead', null, h('tr', null, ['Ticket ID', 'Subject', 'Requester', 'Team', 'Owner', 'Status', 'Created'].map((c) => h('th', null, c)))),
        h('tbody', null, list.map((x) => h('tr', null, h('td', null, h('a', { class: 'home-link', href: `/request/${x.id}`, onclick: (e) => { e.preventDefault(); go(`/request/${x.id}`); } }, x.display_id)),
          h('td', null, x.subject), h('td', null, x.requester || '-'), h('td', null, x.team || '-'), h('td', null, x.owner || '-'),
          h('td', null, h('span', { class: 'status-chip' }, `${x.status} / ${x.sub_status}`)), h('td', { class: 'muted' }, fmtLong(x.created_at))))))
        : h('div', { class: 'muted' }, 'No tickets yet. Use Create ticket to raise one.'));
    clear(main).appendChild(h('div', { class: 'page home' }, h('h2', null, `Welcome, ${S.me.name}`),
      h('div', { class: 'cards' },
        h('div', { class: 'card stat' }, h('div', { class: 'stat-n' }, String(appr.length)), h('div', null, 'Approvals waiting for you'), h('a', { class: 'pointer', onclick: () => go('/my-approvals') }, 'Open My Approvals')),
        h('div', { class: 'card stat' }, h('div', { class: 'stat-n' }, String(counts('Open'))), h('div', null, 'Open tickets')),
        h('div', { class: 'card stat' }, h('div', { class: 'stat-n' }, String(counts('Pending Approval'))), h('div', null, 'Pending approval')),
        h('div', { class: 'card stat' }, h('div', { class: 'stat-n' }, '+'), h('div', null, 'Raise a service request'), h('a', { class: 'pointer', onclick: () => go('/create-ticket') }, 'Create ticket'))),
      tickets,
      h('div', { class: 'muted hint' }, 'Tip: use the global search to open any ticket by its ID.')));
  }

  // ---------------- create ticket ----------------
  function renderCreate() {
    const cat = S.catalog;
    const st = { ticketType: null, requester: { id: S.me.id, label: S.me.label, email: S.me.email }, categoryId: null, subCategoryId: null, item: null, form: null, watchers: [], files: [] };
    const page = h('div', { class: 'page create-page' });
    clear(main).appendChild(page);

    // Ticket Type (mat-select)
    const ttValue = h('span', { class: 'mat-select-placeholder' }, '---------- Select Ticket Type ----------');
    const ttSelect = h('mat-select', { class: 'mat-select', role: 'combobox', 'aria-label': 'Ticket Type', tabindex: '0' },
      h('div', { class: 'mat-select-trigger' }, h('div', { class: 'mat-select-value' }, ttValue), h('div', { class: 'mat-select-arrow-wrapper' }, h('div', { class: 'mat-select-arrow' }))));
    const openTt = () => UI.showOptions(ttSelect, cat.ticketTypes.map((t) => ({ label: t, value: t })), (o) => { st.ticketType = o.value; ttValue.textContent = o.value; ttValue.className = 'mat-select-value-text'; renderBody(); });
    const ttField = h('mat-form-field', { class: 'mat-form-field mat-form-field-appearance-outline' }, h('div', { class: 'mat-form-field-wrapper' }, h('div', { class: 'mat-form-field-flex' },
      h('div', { class: 'mat-form-field-infix' }, ttSelect, h('span', { class: 'mat-form-field-label-wrapper' }, h('label', { class: 'mat-form-field-label' }, h('mat-label', null, 'Ticket Type'), h('span', { class: 'mat-placeholder-required' }, ' *')))))));
    ttField.addEventListener('click', openTt); // the label opens the list too
    const body = h('div', { class: 'create-body' });
    page.append(h('div', { class: 'page-head' }, h('h2', null, 'Create ticket'), h('span', { class: 'muted' }, 'Fields marked * are mandatory')), h('div', { class: 'card' }, h('div', { class: 'tt-row' }, ttField), body));

    function renderBody() {
      clear(body);
      if (st.ticketType !== 'Service Request') { body.appendChild(h('div', { class: 'info-banner' }, icon('info'), ` ${st.ticketType} is not configured for this workspace. Select "Service Request" to raise a service request.`)); return; }
      // requester
      const reqField = picker({ id: 'Requester', label: 'Requester', req: true, value: st.requester.label, iconName: 'person_search',
        getOptions: async (t) => (t.trim().length < 2 ? [] : (await api('GET', `/api/users?q=${encodeURIComponent(t)}`)).map((u) => ({ label: u.label, value: u }))),
        onPick: (u) => { st.requester = { id: u.id, label: u.label, email: u.email }; reqEmail.value = u.email; } });
      const suffix = reqField.querySelector('.mat-form-field-suffix');
      clear(suffix).appendChild(h('div', { class: 'suffix-icons' },
        h('e-help-text', null, h('div', null, h('button', { type: 'button', class: 'mat-icon-button', onclick: () => toast('Requester defaults to you. Search by name or e-mail to raise on behalf of someone else.') }, h('span', null, icon('help_outline'))))),
        h('span', { class: 'pointer', onclick: () => requesterInfo(st.requester.id) }, icon('info_outline'))));
      const reqEmail = h('input', { id: 'requesterEmail', class: 'mat-input-element', readonly: true, value: st.requester.email });
      // category / sub category / item
      const catPick = picker({ id: 'Category', label: 'Category', getOptions: (t) => filterOpts(cat.categories.map((c) => ({ label: c.name, value: c.id })), t), onPick: (v) => { st.categoryId = v; st.subCategoryId = null; subPick.input.value = ''; } });
      const subPick = picker({ id: 'Sub Category', label: 'Sub Category', getOptions: (t) => filterOpts(cat.subCategories.filter((s) => !st.categoryId || s.parent_id === st.categoryId).map((s) => ({ label: s.name, value: s.id })), t), onPick: (v) => { st.subCategoryId = v; } });
      const itemsFor = () => cat.items.filter((i) => (!st.categoryId || i.categoryId === st.categoryId) && (!st.subCategoryId || i.subCategoryId === st.subCategoryId));
      const itemInput = h('input', { id: 'Item Name', type: 'text', class: 'mat-input-element wolken-native-input', autocomplete: 'off', 'aria-label': 'Item Name', 'aria-required': 'true' });
      const openItems = () => UI.showOptions(itemInput, filterOpts(itemsFor().map((i) => ({ label: i.name, value: i })), itemInput.value), (o) => selectItem(o.value));
      itemInput.addEventListener('input', openItems); itemInput.addEventListener('focus', openItems);
      const itemField = matField({ label: 'Item Name', req: true, control: h('div', { class: 'item-input-wrap' }, itemInput),
        suffix: h('div', { class: 'mat-form-field-suffix' }, h('div', { class: 'suffix-icons' }, h('img', { alt: '+', src: '/assets/images/SEARCH.png', class: 'img-icon pointer', onclick: itemListDialog }))) });
      itemField.querySelector('label').setAttribute('for', 'Item Name');
      function itemListDialog() {
        const d = dialog('e-item-list', [h('div', { class: 'dialog-title' }, 'Select Item', h('button', { class: 'icon-btn', type: 'button', onclick: () => d.close() }, icon('close', 'icon-sm'))),
          h('mat-dialog-content', { class: 'lookup-list' }, itemsFor().map((i) => h('div', { class: 'lookup-row' }, h('a', { href: '#', onclick: (e) => { e.preventDefault(); d.close(); selectItem(i); } }, i.name))))], { width: 460 });
      }
      const itemHost = h('div', { class: 'item-host' });
      function selectItem(it) {
        st.item = it; itemInput.value = it.name;
        const c = cat.categories.find((x) => x.id === it.categoryId), s = cat.subCategories.find((x) => x.id === it.subCategoryId);
        st.categoryId = it.categoryId; st.subCategoryId = it.subCategoryId; catPick.input.value = c?.name || ''; subPick.input.value = s?.name || '';
        st.form = ItemForm.build({ item: it, catalog: cat, variant: 'agent' });
        clear(itemHost).appendChild(h('div', { class: 'section-title' }, 'Ticket Information'));
        itemHost.appendChild(st.form.el);
      }
      const resetBtn = h('button', { id: 'createResetBtn', type: 'button', class: 'mat-focus-indicator mat-stroked-button mat-button-base', onclick: () => { st.item = null; st.form = null; st.categoryId = null; st.subCategoryId = null; itemInput.value = ''; catPick.input.value = ''; subPick.input.value = ''; clear(itemHost); } }, h('span', { class: 'mat-button-wrapper' }, 'Reset'));
      const watchersView = h('span', { class: 'chips' });
      const fileInput = h('input', { type: 'file', name: 'largeFileAttach', multiple: true, class: 'file-input', onchange: () => {
        const files = [...fileInput.files]; if (!files.length) return;
        confirm(`Attach ${files.length} file(s) to this request?`, () => { st.files.push(...files); renderFiles(); });
      } });
      const filesView = h('div', { class: 'files' });
      const renderFiles = () => { clear(filesView); st.files.forEach((f, i) => filesView.appendChild(h('span', { class: 'mat-chip' }, f.name, h('a', { class: 'pointer', onclick: () => { st.files.splice(i, 1); renderFiles(); } }, ' ×')))); };
      const errBox = h('div', { class: 'form-error', role: 'alert' });
      const submitBtn = h('button', { id: 'createSubmitBtn', type: 'button', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base', onclick: submit }, h('span', { class: 'mat-button-wrapper' }, 'Submit'));
      async function submit() {
        errBox.textContent = '';
        if (!st.item) { errBox.textContent = 'Item Name is required'; return; }
        const missing = st.form.validate();
        if (missing.length) { errBox.textContent = `Please fill the mandatory fields: ${missing.join(', ')}`; toast(errBox.textContent, 'error'); return; }
        submitBtn.disabled = true;
        try {
          const r = await api('POST', '/api/tickets', { ticketType: st.ticketType, itemId: st.item.id, requesterId: st.requester.id, values: st.form.values, watchers: st.watchers.map((w) => w.id) });
          if (st.files.length) { const fd = new FormData(); st.files.forEach((f) => fd.append('files', f)); await api('POST', `/api/tickets/${r.id}/attachments`, fd, true); }
          toast(`Ticket ${r.displayId} has been created successfully`);
          go(`/request/${r.id}`);
        } catch (e) { errBox.textContent = e.message; toast(e.message, 'error'); submitBtn.disabled = false; }
      }
      body.append(
        h('div', { class: 'grid3' },
          h('div', { id: 'requestCreate_requestedUserId' }, h('e-wolken-elastic-search', null, reqField)),
          h('div', null, matField({ label: 'Requester Email', control: reqEmail })),
          h('div', { id: 'requestCreate_categoryId' }, catPick),
          h('div', { id: 'requestCreate_subCategoryId' }, subPick),
          h('div', { class: 'item-name-field' }, itemField)),
        itemHost,
        h('div', { class: 'create-extras' },
          h('div', { class: 'extra' }, h('span', { class: 'extra-label' }, 'Watchers'), h('button', { id: 'addWatchers', type: 'button', class: 'mat-icon-button', title: 'Add watchers', onclick: () => watchersDialog(st, watchersView) }, icon('add_circle_outline')), watchersView),
          h('div', { class: 'extra' }, h('span', { class: 'extra-label' }, 'Attachments'), h('label', { class: 'drop' }, icon('attach_file'), ' Add Files Or Drop Here', fileInput), filesView)),
        errBox,
        h('div', { class: 'form-actions' }, resetBtn, submitBtn));
    }
  }
  function watchersDialog(st, view) {
    const picked = [];
    const inp = picker({ id: 'input_Watchers List', label: 'Watchers List', iconName: 'search',
      getOptions: async (t) => (t.trim().length < 2 ? [] : (await api('GET', `/api/users?q=${encodeURIComponent(t)}`)).map((u) => ({ label: u.email, value: u }))),
      onPick: (u) => { if (!picked.find((p) => p.id === u.id)) picked.push(u); inp.input.value = ''; list.appendChild(h('span', { class: 'mat-chip' }, u.email)); } });
    const list = h('div', { class: 'chips' });
    const d = dialog('e-watchers-dialog', [h('div', { class: 'dialog-title' }, 'Watchers List'), h('mat-dialog-content', null, inp, list),
      h('div', { class: 'dialog-actions' }, button('Cancel', () => d.close(), { cls: 'mat-stroked-button' }), button('Submit', () => { st.watchers.push(...picked); clear(view); st.watchers.forEach((w) => view.appendChild(h('span', { class: 'mat-chip' }, w.email))); d.close(); }))], { width: 480 });
  }
  async function requesterInfo(userId) {
    const info = await api('GET', `/api/users/${userId}/info`);
    const host = UI.popoverHost(); clear(host);
    const row = (k, v, link) => h('div', { id: `cc_${k}`, class: 'info-row' }, h('div', { class: 'info-label' }, k), h('div', { class: 'info-value' }, link ? h('a', { class: 'pointer' }, v) : v));
    host.appendChild(h('div', { class: 'cdk-overlay-pane info-pane' }, h('e-grid-row-info', null, h('div', { class: 'info-card' },
      h('div', { class: 'info-head' }, h('div', null, 'Requester'), h('div', null, h('button', { type: 'button', class: 'mat-icon-button', onclick: () => clear(host) }, h('span', null, icon('close'))))),
      h('div', { class: 'info-body' }, row('Name', info.Name, true), row('Division (BU)', info['Division (BU)']), row('Email', info.Email), row('Location', info.Location), row('Business Phone', info['Business Phone']),
        row('Mobile Phone', info['Mobile Phone']), row('Manager', info.Manager, true), row('Manager Email', info['Manager Email']), row('Employee Room Location', info['Employee Room Location']),
        row('Sub Company', info['Sub Company']), row('Supplier Name', info['Supplier Name']), row('Okta ID', info['Okta ID']), row('Start Date', info['Start Date']))))));
  }

  // ---------------- My Approvals ----------------
  async function renderMyApprovals() {
    const page = h('div', { class: 'page' }); clear(main).appendChild(page);
    let rows = await api('GET', '/api/my-approvals');
    let column = null;
    const colInput = h('input', { placeholder: 'Search for columns', class: 'mat-input-element', autocomplete: 'off', 'aria-label': 'Search for columns' });
    const openCols = () => UI.showOptions(colInput, filterOpts(['Ticket ID', 'Subject', 'Requester', 'Step'].map((c) => ({ label: c, value: c })), colInput.value), (o) => { column = o.value; colInput.value = o.value; valueWrap.style.display = ''; valInput.focus(); });
    colInput.addEventListener('input', openCols); colInput.addEventListener('focus', openCols);
    const valInput = h('input', { placeholder: 'Enter to search', class: 'mat-input-element', autocomplete: 'off', onkeydown: (e) => { if (e.key === 'Enter') renderRows(); } });
    const valueWrap = h('div', { class: 'filter-value', style: 'display:none' }, valInput);
    const table = h('div', { class: 'approvals-list' });
    const key = { 'Ticket ID': 'display_id', Subject: 'subject', Requester: 'requester', Step: 'step' };
    function renderRows() {
      const v = valInput.value.trim().toLowerCase();
      const list = rows.filter((r) => !column || !v || String(r[key[column]]).toLowerCase().includes(v));
      clear(table).appendChild(list.length ? h('table', { class: 'simple-table' }, h('thead', null, h('tr', null, ['Ticket ID', 'Subject', 'Requester', 'Approval Step', 'Requested On', 'Action'].map((c) => h('th', null, c)))),
        h('tbody', null, list.map((r) => h('tr', null, h('td', null, h('a', { class: 'pointer', onclick: () => go(`/request/${r.id}`) }, r.display_id)), h('td', null, r.subject), h('td', null, r.requester), h('td', null, r.step), h('td', null, fmtLong(r.created_at)),
          h('td', null, button('Approve/Reject', () => decisionDialog(r.id, async () => { rows = await api('GET', '/api/my-approvals'); renderRows(); }), { cls: 'mat-stroked-button mat-primary' }))))))
        : h('div', { class: 'empty' }, 'No pending approvals'));
    }
    page.append(h('div', { class: 'page-head' }, h('h2', null, 'My Approvals'), h('span', { class: 'muted' }, `${rows.length} pending`)), h('div', { class: 'card' }, h('div', { class: 'filter-bar' }, icon('filter_list'), h('div', null, colInput), valueWrap), table));
    renderRows();
  }
  function decisionDialog(ticketId, after) {
    const ta = h('textarea', { class: 'mat-input-element', 'data-placeholder': 'Add Notes', placeholder: 'Add Notes', rows: '4' });
    const err = h('div', { class: 'form-error' });
    const act = async (decision) => {
      try { await api('POST', `/api/tickets/${ticketId}/decision`, { decision, note: ta.value }); d.close(); toast(`Ticket has been ${decision.toLowerCase()} successfully`); after && after(); } catch (e) { err.textContent = e.message; }
    };
    const d = dialog('e-approve-reject', [h('div', { class: 'dialog-title' }, 'Approve / Reject'), h('mat-dialog-content', null, matField({ label: 'Add Notes', req: true, control: ta }), err),
      h('div', { class: 'dialog-actions' },
        h('button', { type: 'button', class: 'mat-focus-indicator mat-stroked-button mat-button-base mat-warn', onclick: () => act('Rejected') }, h('span', { class: 'mat-button-wrapper' }, 'Reject')),
        h('button', { type: 'button', class: 'mat-focus-indicator mat-raised-button mat-button-base mat-primary', onclick: () => act('Approved') }, h('span', { class: 'mat-button-wrapper' }, 'Approve')))], { width: 480 });
  }

  // ---------------- ticket detail overlay ----------------
  function closeTicket() { clear(UI.detailHost()); S.ticket = null; }
  async function openTicket(id, keepTab) {
    try { S.ticket = await api('GET', `/api/tickets/${id}`); } catch (e) { toast(e.message, 'error'); return; }
    if (!keepTab) { S.tab = 1; S.openTask = null; S.createTaskOpen = false; S.notesPage = { size: 10, page: 0 }; S.taskGridBroken = null; }
    renderTicket();
  }
  async function refresh() { if (S.ticket) { await openTicket(S.ticket.id, true); } }

  const TABS = [
    ['Service Request New Summary', 'Ticket Summary', 'summarize', 'SUMMARY_ICON'], ['Attachments', 'Attachments', 'attach_file', 'ATTACHMENT_ICON'],
    ['Internal Notes', 'Internal Notes', 'sticky_note_2', 'NOTES_ICON'], ['Watchers', 'Watchers', 'visibility', 'WATCHERS_ICON_NEW'],
    ['Tasks', 'Tasks', 'task_alt', 'TASK-CHECK'], ['My Approvals ', 'Approvals', 'how_to_reg', 'APPROVAL_ICON'],
    ['Unified History', 'Unified History', 'history', 'UNIFIED_HISTORY_ICON_NEW'], ['SLA', 'SLA', 'timer', 'SLA_ICON'], ['Parent and Child Tickets ', 'Child Tickets', 'account_tree', 'CHILD_ICON'],
  ];
  function renderTicket() {
    const t = S.ticket; const host = UI.detailHost(); clear(host);
    const nav = h('mat-nav-list', { role: 'navigation', class: 'mat-nav-list mat-list-base sidetab-menu' }, TABS.map(([id, label, , img], i) =>
      h('a', { class: `mat-list-item side-menu ${S.tab === i + 1 ? 'active' : ''}`, onclick: () => { S.tab = i + 1; renderTicket(); } },
        h('span', { class: 'mat-list-item-content' }, h('div', { class: 'full-width' }, h('div', { id }, h('e-wolken-icon', null, h('img', { alt: img, src: `/assets/images/${img}.svg`, class: 'tab-icon' })), h('span', null, label)))))));
    const panels = [panelSummary, panelAttachments, panelNotes, panelWatchers, panelTasks, panelApprovals, panelHistory, panelSla, panelChildren];
    const isApprover = t.approvals.some((a) => a.status === 'Pending' && a.approvers.some((x) => x.user_id === S.me.id && x.status === 'Pending'));
    const top = h('div', { class: 'detail-toolbar' },
      h('div', { class: 'ticket-title' }, h('span', { class: 'tid' }, t.displayId), h('span', { class: 'subj' }, t.subject), h('span', { class: `status-pill s-${t.status.replace(/\W/g, '')}` }, `${t.status} / ${t.subStatus}`)),
      h('div', { class: 'toolbar-actions' },
        isApprover ? h('span', { class: 'pointer', title: 'Approve / Reject', onclick: () => decisionDialog(t.id, refresh) }, IMG('approveReject', 'approveReject.svg')) : null,
        h('a', { id: 'caseRefresh', class: 'pointer', title: 'Refresh', onclick: refresh }, IMG('caseRefresh', 'caseRefresh.svg')),
        h('button', { type: 'button', class: 'mat-focus-indicator mat-stroked-button mat-button-base', onclick: () => responseDialog(t) }, h('span', { class: 'mat-button-wrapper' }, h('span', null, ' New Response '))),
        h('button', { type: 'button', class: 'mat-icon-button', title: 'Close', onclick: () => go('/home') }, icon('close'))));
    const area = h('div', null, top, panels.map((fn, i) => h('div', { class: 'tab-panel', style: S.tab === i + 1 ? '' : 'display:none' }, h('div', null, h('e-ticket-detail-dynamic-content', null, S.tab === i + 1 || i === 0 ? fn(t) : null)))));
    const activity = h('div', { class: 'activity' }, h('div', { class: 'activity-title' }, 'Activity'), t.history.slice(0, 40).map((x) => h('div', { class: 'activity-item' },
      h('div', { class: 'dynamic-html-content' }, x.text), h('div', { class: 'muted small' }, `${x.actor || 'System'} · ${fmtLong(x.created_at)}`))));
    host.appendChild(h('div', { class: 'cdk-overlay-pane detail-pane' }, h('e-dynamic-overlay', null, h('e-ticket-detail', null, h('div', { class: 'overlay-container mat-typography' }, h('div', { class: 'column' },
      h('mat-drawer-container', { class: 'mat-drawer-container mat-drawer-transition mat-drawer-container-has-open' },
        h('mat-drawer', { class: 'mat-drawer mat-drawer-over mat-drawer-opened' }, h('div', { class: 'mat-drawer-inner-container' }, h('div', { class: 'full-height sidetab-container' }, nav))),
        h('mat-drawer-content', { class: 'mat-drawer-content' }, h('div', { class: 'split' }, h('as-split-area', { id: 'ticketListContainer', class: 'as-split-area' }, area), h('as-split-area', { id: 'activityContainer', class: 'as-split-area activity-area' }, activity))))))))));
  }
  function responseDialog(t) {
    const ed = richEditor({ withMenu: false });
    const d = dialog('e-new-response', [h('div', { class: 'dialog-title' }, `New Response · ${t.displayId}`), h('mat-dialog-content', null, ed),
      h('div', { class: 'dialog-actions' }, button('Cancel', () => d.close(), { cls: 'mat-stroked-button' }),
        h('button', { type: 'button', class: 'mat-icon-button send-btn', title: 'Send', onclick: async () => { try { await api('POST', `/api/tickets/${t.id}/responses`, { body: ed.getHtml() }); d.close(); toast('Response sent successfully'); refresh(); } catch (e) { toast(e.message, 'error'); } } },
          h('img', { src: '/assets/images/SEND_ICON.svg', alt: 'Send' })))], { width: 620 });
    setTimeout(() => ed.area.focus(), 0);
  }

  // ---- summary
  const sField = (labelNodes, inputAttrs, kind = 'custom', forName) => h('div', { class: 'sf' }, h('label', { for: forName }, ...labelNodes),
    h('div', { class: kind === 'native' ? 'native-text-field' : kind === 'date' ? 'date-field-input' : 'custom-autocomplete-input-container' }, h('input', { class: INPUT_CLS, readonly: true, ...inputAttrs })));
  function panelSummary(t) {
    const star = h('span', { class: 'req' }, '*');
    return h('e-ticket-summary-fields', null, h('div', { class: 'section-title' }, 'SR Summary'),
      h('div', { class: 'summary-grid' },
        sField(['Ticket ID'], { tabindex: '100', value: t.displayId }, 'native'),
        sField(['Ticket Type ', star.cloneNode(true)], { value: t.ticketType }, DEF('HD-07') && t.item.name === 'Clarity SaaS (Commercial)' ? 'custom' : 'native'), // HD-07
        sField(['Requester'], { type: 'text', value: t.requester.label }, 'custom', 'Requester'),
        sField(['Requester Email: ', star.cloneNode(true)], { tabindex: '200', value: t.requesterEmail }, 'native'),
        sField(['Team'], { type: 'text', value: t.team?.name || '' }, 'custom', 'Team'),
        sField(['Owner'], { type: 'text', value: t.owner?.name || '' }, 'custom', 'Owner'),
        sField(['Status'], { type: 'text', id: 'Status-status', value: t.status }, 'custom', 'Status'),
        sField(['Sub Status'], { type: 'text', id: 'Sub Status-subStatus', value: t.subStatus }, 'custom', 'Sub Status'),
        sField(['Item Name'], { type: 'text', value: t.item.name }, 'custom', 'Item Name'),
        h('div', { class: 'sf' }, h('label', null, 'Created By'), h('div', { class: 'native-text-field' }, h('input', { type: 'text', tabindex: '220', class: 'wolken-native-input text-field-input full-width wolken-native-outline', readonly: true, value: t.creator?.name || '' }))),
        sField(['Legacy ID'], { type: 'text', value: t.legacyId || '' }, 'native'),
        sField(['Ticket Origin'], { type: 'text', value: t.origin }, 'custom', 'Ticket Origin'),
        sField(['Resolved On'], { type: 'datetime', value: t.resolvedAt ? fmtLong(t.resolvedAt) : '' }, 'date'),
        sField(['Closed on:'], { type: 'datetime', value: t.closedAt ? fmtLong(t.closedAt) : '' }, 'date'),
        sField(['Category'], { value: t.category || '' }, 'custom', 'Category-summary'),
        sField(['Sub Category'], { value: t.subCategory || '' }, 'custom', 'Sub Category-summary')),
      h('div', { class: 'section-title' }, 'Ticket Information'), h('div', { class: 'summary-grid' }, ItemForm.summaryRows(t)),
      h('div', { class: 'section-title' }, 'Description'), h('div', { class: 'desc' }, richText(t.description)));
  }
  // ---- attachments
  function panelAttachments(t) {
    const list = t.attachments; const { size, page } = S.attPage;
    const fileInput = h('input', { type: 'file', multiple: true, class: 'file-input', onchange: async () => {
      const fd = new FormData(); [...fileInput.files].forEach((f) => fd.append('files', f));
      try { const r = await api('POST', `/api/tickets/${t.id}/attachments`, fd, true); toast(r.message); refresh(); } catch (e) { toast(e.message, 'error'); }
    } });
    return h('e-attachments', null, h('div', { class: 'panel-head' }, h('div', { class: 'section-title' }, 'Attachments'),
      button('Download All', () => { if (!list.length) return toast('There are no attachments', 'error'); location.href = `/api/tickets/${t.id}/attachments.zip`; }, { cls: 'mat-stroked-button' }),
      h('label', { class: 'drop small' }, icon('upload'), ' Upload', fileInput)),
    list.length ? h('div', { class: 'att-list' }, list.slice(page * size, page * size + size).map((a) => h('div', { class: 'att-row' }, icon('description'), h('a', { href: `/api/attachments/${a.id}/download` }, a.filename),
      h('span', { class: 'muted small' }, `${Math.ceil(a.size / 1024)} KB · ${a.uploaded_by} · ${fmtLong(a.created_at)}`),
      h('button', { type: 'button', class: 'mat-icon-button', title: 'Delete', onclick: () => confirm(`Delete ${a.filename}?`, async () => { await api('DELETE', `/api/attachments/${a.id}`); toast('Attachment deleted'); refresh(); }) }, icon('delete')))))
      : h('div', { class: 'empty' }, 'No attachments'),
    paginator({ total: list.length, size, page, onChange: (p) => { S.attPage = p; renderTicket(); } }));
  }
  // ---- internal notes
  function panelNotes(t) {
    const notes = t.notes.filter((n) => n.kind === 'INTERNAL_NOTES');
    const { size, page } = S.notesPage;
    const editorHost = h('div', { class: 'editor-host' });
    const openEditor = () => {
      if (editorHost.firstChild) return;
      const ed = richEditor({ uploadImage: (file) => { const fd = new FormData(); fd.append('file', file); return api('POST', '/api/images', fd, true); } });
      editorHost.append(ed, h('div', { class: 'dialog-actions' }, button('Cancel', () => clear(editorHost), { cls: 'mat-stroked-button' }), button('Submit', async () => {
        try { await api('POST', `/api/tickets/${t.id}/notes`, { body: ed.getHtml() }); toast('Internal note added successfully'); S.notesPage.page = 0; await refresh(); } catch (e) { toast(e.message, 'error'); }
      })));
    };
    return h('e-add-note', { class: 'full-height' }, h('div', null, h('div', { class: 'panel-head' }, button('Add Comment', openEditor, { cls: 'mat-stroked-button mat-primary' }), h('span', { class: 'muted' }, `${notes.length} internal note(s)`)), editorHost,
      notes.length ? paginator({ total: notes.length, size, page, onChange: (p) => { S.notesPage = p; renderTicket(); } }) : '', // top pager (locator (...following::mat-select...)[2] = bottom pager)
      h('div', { class: 'notes' }, notes.slice(page * size, page * size + size).map((n) => h('div', { class: 'note' }, h('div', { class: 'note-head' }, h('b', null, n.author || 'System'), h('span', { class: 'muted small' }, fmtLong(n.created_at))), richText(n.body)))),
      paginator({ total: notes.length, size, page, onChange: (p) => { S.notesPage = p; renderTicket(); } })));
  }
  // ---- watchers
  function panelWatchers(t) {
    return h('e-watchers', null, h('div', { class: 'panel-head' }, h('div', { class: 'section-title' }, 'Watchers'), button('Add / Remove Watchers', () => ticketWatchersDialog(t), { cls: 'mat-stroked-button mat-primary' })),
      t.watchers.length ? h('div', { class: 'chips' }, t.watchers.map((w) => h('span', { class: 'mat-chip' }, w.name ? `${w.name} (${w.uemail})` : w.email))) : h('div', { class: 'empty' }, 'No watchers'));
  }
  function ticketWatchersDialog(t) {
    const picked = []; const remove = [];
    const chipList = h('mat-chip-list', { class: 'mat-chip-list' }, h('div', { class: 'mat-chip-list-wrapper' }));
    const wrapper = chipList.firstChild;
    const drawChips = () => {
      [...wrapper.querySelectorAll('.mat-chip')].forEach((c) => c.remove());
      t.watchers.filter((w) => !remove.includes(w.id)).forEach((w) => wrapper.insertBefore(h('span', { class: 'mat-chip' }, w.name || w.email, h('a', { class: 'pointer', onclick: () => { remove.push(w.id); drawChips(); } }, ' ×')), input));
      picked.forEach((u) => wrapper.insertBefore(h('span', { class: 'mat-chip' }, u.name), input));
    };
    const input = h('input', { placeholder: 'Internal Watchers', class: 'mat-chip-input mat-input-element', autocomplete: 'off' });
    const openOpts = async () => {
      const v = input.value.trim(); if (v.length < 3) return UI.closePanel();
      const users = await api('GET', `/api/users?q=${encodeURIComponent(v)}`);
      UI.showOptions(input, users.map((u) => ({ label: u.label, value: u })), (o) => { if (!picked.find((p) => p.id === o.value.id)) picked.push(o.value); input.value = ''; drawChips(); });
    };
    input.addEventListener('input', openOpts);
    wrapper.appendChild(input); drawChips();
    const ff = h('mat-form-field', { class: 'mat-form-field mat-form-field-appearance-outline' }, h('div', { class: 'mat-form-field-wrapper' },
      h('div', { class: 'mat-form-field-flex' }, h('div', { class: 'mat-form-field-infix' }, chipList)), h('div', { class: 'mat-form-field-underline' }), h('div', { class: 'mat-form-field-subscript-wrapper' }, h('div', { class: 'mat-form-field-hint-wrapper' }, 'Please type minimum 3 characters to filter. Maximum 100 watchers.'))));
    ff.addEventListener('click', () => input.focus());
    const d = dialog('e-add-emailcc-dailog', [h('div', { class: 'dialog-title' }, 'Add / Remove Watchers'), h('mat-dialog-content', null, h('e-user-elastic-autocomplete-multiselect', null, ff)),
      h('div', { class: 'dialog-actions' }, button('Cancel', () => d.close(), { cls: 'mat-stroked-button' }), button('Submit', async () => {
        try { await api('POST', `/api/tickets/${t.id}/watchers`, { watchers: picked.map((p) => p.id), remove }); d.close(); toast('Watchers updated successfully'); refresh(); } catch (e) { toast(e.message, 'error'); }
      }))], { width: 560 });
  }
  // ---- tasks
  function grid(id, columns, rows, cellFn) {
    const header = h('div', { class: 'ag-header' }, h('div', { class: 'ag-header-row' }, columns.map(([col, label]) => h('div', { class: 'ag-header-cell', 'col-id': col }, label))));
    const container = h('div', { class: 'ag-center-cols-container' }, rows.map((r, i) => h('div', { class: 'ag-row', role: 'row', 'row-index': String(i) },
      columns.map(([col]) => h('div', { class: 'ag-cell', role: 'gridcell', 'col-id': col }, cellFn(r, col))))));
    return h('wolken-dynamic-filters', { id }, h('div', null, h('div', { class: 'grid-toolbar' }), h('div'), h('div', null, h('wolken-ag-grid', null, h('ag-grid-angular', { class: 'ag-theme-helio full-width' },
      h('div', { class: 'ag-root-wrapper' }, h('div', { class: 'ag-root-wrapper-body' }, h('div', { class: 'ag-overlay' }), h('div', { class: 'ag-root' }, header, h('div', { class: 'ag-floating-top' }),
        h('div', { class: 'ag-body-viewport' }, h('div', { class: 'ag-pinned-left-cols-container' }), h('div', { class: 'ag-center-cols-clipper' }, h('div', { class: 'ag-center-cols-viewport' }, container)))))))))));
  }
  function panelTasks(t) {
    const formArea = h('div', { class: 'task-form-area' });
    if (S.createTaskOpen) formArea.appendChild(createTaskForm(t));
    else if (S.openTask) { const task = t.tasks.find((k) => k.id === S.openTask); if (task) formArea.appendChild(taskForm(t, task)); }
    const g = grid('Tasks', [['requestTaskFormattedId', 'Task ID'], ['taskSubject', 'Subject'], ['team', 'Team'], ['owner', 'Owner'], ['statusSub', 'Status/Sub Status']], S.taskGridBroken === t.id ? [] : t.tasks, (k, col) => { // HD-01
      if (col === 'requestTaskFormattedId') return h('e-cell-renderer', null, h('div', null, h('button', { type: 'button', class: 'link-btn', onclick: () => { S.openTask = k.id; S.createTaskOpen = false; renderTicket(); } }, h('a', { id: 'newTab', class: 'pointer' }, k.display_id))));
      if (col === 'statusSub') return h('span', { class: 'ellipsis' }, `${k.status}/${k.sub_status}`);
      const v = col === 'taskSubject' ? k.subject : col === 'team' ? k.team : k.owner || '';
      return h('e-cell-renderer', null, h('span', { class: 'ellipsis' }, v));
    });
    return h('e-task-dynamic-fields', null, h('div', null, h('div', null, formArea,
      h('div', { class: 'tasks-list' }, h('div', { class: 'panel-head' }, h('div', { class: 'section-title' }, `Tasks (${t.tasks.length})`), h('button', { type: 'button', class: 'mat-focus-indicator mat-stroked-button mat-primary mat-button-base', onclick: () => { S.createTaskOpen = true; S.openTask = null; renderTicket(); } }, h('span', { class: 'mat-button-wrapper' }, icon('add'), ' Create Task'))),
        h('div', null, h('div', null, g))))));
  }
  function wField(content) { return h('e-wolken-field', null, content); }
  function dropdownField({ id, label, req, getOptions, onPick, value, typeable = false }) {
    const ff = picker({ id, label, req, value, typeable, getOptions, onPick });
    const sfx = ff.querySelector('.suffix-icons');
    sfx.appendChild(icon('unfold_more', 'icon-sm'));
    return wField(h('e-dropdown-field', null, h('div', null, ff)));
  }
  function taskForm(t, task) {
    const st = { status: task.status, subStatus: task.sub_status, teamId: null, ownerId: undefined, fields: { ...task.fields } };
    const team = S.catalog.teams.find((x) => x.name === task.team);
    st.teamId = team?.id;
    const subField = () => dropdownField({ id: 'SubStatus', label: 'SubStatus', req: true, value: st.subStatus, getOptions: (x) => filterOpts(S.catalog.taskSubStatuses[st.status].map((s) => ({ label: s, value: s })), x), onPick: (v) => { st.subStatus = v; } });
    let subWrap = subField();
    const statusF = dropdownField({ id: 'Status', label: 'Status', req: true, value: st.status, getOptions: (x) => filterOpts(Object.keys(S.catalog.taskSubStatuses).map((s) => ({ label: s, value: s })), x),
      onPick: (v) => { if (v !== st.status) { st.status = v; st.subStatus = S.catalog.taskSubStatuses[v][0]; const n = subField(); subWrap.replaceWith(n); subWrap = n; } } });
    const teamF = dropdownField({ id: 'Team', label: 'Team', req: true, value: task.team, typeable: true, getOptions: (x) => filterOpts(S.catalog.teams.map((tm) => ({ label: tm.name, value: tm.id })), x), onPick: (v) => { st.teamId = v; } });
    const ownerF = dropdownField({ id: 'Owner', label: 'Owner', value: task.owner || '', typeable: true,
      getOptions: async (x) => filterOpts((await api('GET', `/api/teams/${st.teamId}/members`)).map((u) => ({ label: u.label, value: u.id })), x), onPick: (v) => { st.ownerId = v; } });
    const shortTa = h('textarea', { id: 'Task Short Desc', class: 'mat-input-element', rows: '2' }); shortTa.value = task.short_desc || '';
    const noteTa = h('textarea', { id: 'Task Internal Note', class: 'mat-input-element', rows: '2' });
    const ext = richEditor({ variant: 'plain', withMenu: false });
    const fileIn = h('input', { type: 'file', multiple: true, class: 'hide ng-star-inserted', onchange: async () => {
      const fd = new FormData(); [...fileIn.files].forEach((f) => fd.append('files', f)); fd.append('taskId', String(task.id));
      try { const r = await api('POST', `/api/tickets/${t.id}/attachments`, fd, true); toast(r.message); uploadedInEdit = true; } catch (e) { toast(e.message, 'error'); }
    } });
    let uploadedInEdit = false;
    const flex = [];
    for (let i = 9; i <= 14; i++) flex.push(h('e-wolken-field', { style: 'display:none' }));
    (task.defFields || []).forEach((f) => flex.push(dropdownField({ id: f.name, label: f.name, req: f.req, value: st.fields[f.name] || '', typeable: true, getOptions: (x) => filterOpts(f.options.map((o) => ({ label: o, value: o })), x), onPick: (v) => { st.fields[f.name] = v; } })));
    const err = h('div', { class: 'form-error', role: 'alert' });
    const save = async () => {
      err.textContent = '';
      try {
        await api('PUT', `/api/tasks/${task.id}`, { status: st.status, subStatus: st.subStatus, teamId: st.teamId, ownerId: st.ownerId, shortDesc: shortTa.value, internalNote: noteTa.value, externalComment: ext.getText() ? ext.getHtml() : '', fields: st.fields });
        toast('Task updated successfully'); S.openTask = null;
        if (DEF('HD-01') && uploadedInEdit && st.status === task.status) S.taskGridBroken = t.id; // HD-01
        await refresh();
      } catch (e) { err.textContent = e.message; toast(e.message, 'error'); }
    };
    // DOM order: fields first (positional locators: e-task-dynamic-fields/div/div/div/div/div/div/e-wolken-field[n]); the header is shown on top with CSS order
    const head = h('div', { class: 'task-form-head' }, h('b', null, `${task.display_id} - (${task.subject})`), h('span', { class: 'grow' }),
      button('Cancel', () => { S.openTask = null; renderTicket(); }, { cls: 'mat-stroked-button' }), button('Update', save));
    return h('div', { class: 'task-form card' }, h('div', null, h('div', { class: 'task-grid' }, statusF, subWrap, teamF, ownerF,
        wField(matField({ label: 'Task Short Desc', control: shortTa })), wField(matField({ label: 'Task Internal Note', req: true, control: noteTa })),
        wField(h('div', { class: 'rte-field' }, h('div', { class: 'field-title' }, 'External Comment (Rich Text)'), ext)),
        wField(h('label', { class: 'drop small' }, icon('attach_file'), ' Attach files', fileIn)), ...flex), err), head);
  }
  function createTaskForm(t) {
    const st = { teamId: null, ownerId: null };
    const name = h('input', { id: 'taskName', class: 'mat-input-element', autocomplete: 'off' });
    const short = h('input', { id: 'taskShortDesc', class: 'mat-input-element', autocomplete: 'off' });
    const ed = richEditor({ variant: 'plain', withMenu: false });
    const team = picker({ id: 'teamId', label: 'Team', req: true, getOptions: (x) => filterOpts(S.catalog.teams.map((tm) => ({ label: tm.name, value: tm.id })), x), onPick: (v) => { st.teamId = v; } });
    const owner = picker({ id: 'assignedUserId', label: 'Owner', getOptions: async (x) => (st.teamId ? filterOpts((await api('GET', `/api/teams/${st.teamId}/members`)).map((u) => ({ label: u.email, value: u.id })), x) : []), onPick: (v) => { st.ownerId = v; } });
    const err = h('div', { class: 'form-error' });
    const form = h('form', { class: 'task-form card', onsubmit: async (e) => {
      e.preventDefault(); err.textContent = '';
      try { await api('POST', `/api/tickets/${t.id}/tasks`, { taskName: name.value, taskShortDesc: short.value, taskDesc: ed.getHtml(), teamId: st.teamId, ownerId: st.ownerId }); toast('Task created successfully'); S.createTaskOpen = false; await refresh(); } catch (x) { err.textContent = x.message; }
    } }, h('div', { class: 'task-form-head' }, h('b', null, 'Create Task')),
    h('div', { class: 'task-grid' }, matField({ label: 'Task Name', req: true, control: name }), matField({ label: 'Task Short Description', control: short }), team, owner,
      h('div', { class: 'rte-field span2' }, h('div', { class: 'field-title' }, 'Description'), ed)), err,
    h('div', { class: 'dialog-actions' }, button('Cancel', () => { S.createTaskOpen = false; renderTicket(); }, { cls: 'mat-stroked-button' }), h('button', { type: 'submit', class: 'mat-focus-indicator mat-raised-button mat-primary mat-button-base' }, 'Submit')));
    return form;
  }
  // ---- approvals
  function panelApprovals(t) {
    const isApprover = t.approvals.some((a) => a.status === 'Pending' && a.approvers.some((x) => x.user_id === S.me.id && x.status === 'Pending'));
    const rows = t.approvals.map((a) => {
      const decided = a.approvers.find((x) => x.status === 'Approved' || x.status === 'Rejected');
      return h('tr', { class: 'mat-row', role: 'row' }, h('td', { role: 'gridcell' }, String(a.step_no)), h('td', { role: 'gridcell' }, a.description), h('td', { role: 'gridcell' }, fmtLong(a.created_at)),
        h('td', { role: 'gridcell' }, a.sent_at ? fmtLong(a.sent_at) : '-'), h('td', { role: 'gridcell', id: 'approvalStatus' }, a.status), h('td', { role: 'gridcell' }, a.decided_at ? fmtLong(a.decided_at) : '-'),
        h('td', { role: 'gridcell' }, a.group ? h('div', { class: 'muted small' }, a.group) : '', a.approvers.map((x) => x.name).join(', ') || '-'), /* td[8] stays History */ h('td', { role: 'gridcell', id: 'approvalHistory' }, h('a', { class: 'pointer', onclick: () => historyDialog(t, a) }, 'View')));
    });
    return h('e-myapproval', null, h('div', null,
      h('div', { class: 'panel-head' }, h('div', { class: 'section-title' }, 'Approvals'), isApprover ? h('span', { class: 'pointer', title: 'Approve / Reject', onclick: () => decisionDialog(t.id, refresh) }, h('img', { alt: 'approveReject', src: '/assets/images/approveReject.svg', class: 'img-icon' })) : null),
      h('div', null, h('div', { class: 'muted' }, t.approvals.length ? '' : 'No approvals are required for this ticket'), h('div', null, h('div', null, h('div', { class: 'table-scroll' },
        h('table', { class: 'mat-table simple-table', role: 'table' }, h('thead', { role: 'rowgroup' }, h('tr', null, ['Step Id', 'Step Description', 'Created On', 'Approval Sent', 'Approval Status', 'Decided On', 'Approvers', 'History'].map((c) => h('th', { role: 'columnheader' }, c)))),
          h('tbody', { role: 'rowgroup' }, rows))))))));
  }
  function historyDialog(t, a) {
    const body = h('div');
    const draw = (appr) => clear(body).appendChild(h('table', { class: 'simple-table' }, h('thead', null, h('tr', null, ['Number', 'Approval From', 'Approval To', 'Note', 'Date', 'Status'].map((c) => h('th', null, c)))),
      h('tbody', null, appr.approvers.map((x, i) => h('tr', null, h('td', null, String(i + 1)), h('td', null, x.from_name || ''), h('td', null, `${x.name} (${x.email})`), h('td', null, x.note || ''), h('td', null, fmtLong(x.decided_at || x.created_at)), h('td', { id: 'apprvStatus' }, x.status))))));
    draw(a);
    const addApprovers = () => {
      const picked = [];
      const inp = picker({ id: 'input_Approvers', label: 'Approvers', req: true, iconName: 'search',
        getOptions: async (x) => (x.trim().length < 2 ? [] : (await api('GET', `/api/users?q=${encodeURIComponent(x)}`)).map((u) => ({ label: u.email, value: u }))),
        onPick: (u) => { if (!picked.find((p) => p.id === u.id)) picked.push(u); inp.input.value = picked.map((p) => p.email).join(', '); } });
      const d2 = dialog('e-add-approvers', [h('div', { class: 'dialog-title' }, 'Add Approvers'), h('mat-dialog-content', null, inp),
        h('div', { class: 'dialog-actions' }, button('Cancel', () => d2.close(), { cls: 'mat-stroked-button' }), button('Submit', async () => {
          try { await api('POST', `/api/tickets/${t.id}/approvers`, { userIds: picked.map((p) => p.id) }); d2.close(); toast('Approver added successfully'); const nt = await api('GET', `/api/tickets/${t.id}`); S.ticket = nt; draw(nt.approvals.find((x) => x.id === a.id)); } catch (e) { toast(e.message, 'error'); }
        }))], { width: 460 });
    };
    const closeIcon = h('mat-icon', { class: 'mat-icon notranslate icon-sm material-icons mat-ligature-font mat-icon-no-color pointer', role: 'img', 'data-g': '✕' }, 'close');
    const d = dialog('e-history-dialog', [h('div', { class: 'dialog-title' }, h('div', { class: 'history-actions' }, h('span', { class: 'grow' }, `Approval History · ${a.description}`),
      h('button', { type: 'button', class: 'mat-icon-button', onclick: () => refreshDialog() }, h('span', null, icon('refresh'))),
      h('button', { type: 'button', class: 'mat-icon-button', onclick: () => d.close() }, h('span', null, closeIcon)),
      a.status === 'Pending' ? h('button', { type: 'button', class: 'mat-focus-indicator mat-stroked-button mat-primary mat-button-base', onclick: addApprovers }, h('span', null, 'Add Approvers')) : h('button', { type: 'button', disabled: true, class: 'mat-stroked-button' }, h('span', null, 'Add Approvers')))),
    h('div', null, body)], { width: 760, onClose: () => refresh() });
    async function refreshDialog() { const nt = await api('GET', `/api/tickets/${t.id}`); draw(nt.approvals.find((x) => x.id === a.id)); }
  }
  // ---- history, SLA, children
  function panelHistory(t) {
    return h('e-unified-history', null, h('div', { class: 'section-title' }, 'Unified History'), t.history.map((x) => h('div', { class: 'history-row' }, h('span', { class: 'muted small' }, fmtLong(x.created_at)), h('span', null, ` ${x.actor || 'System'}: `), h('span', null, x.text))),
      t.notes.filter((n) => n.kind === 'RESPONSE' || n.kind === 'TASK_EXTERNAL').map((n) => h('div', { class: 'history-row' }, h('span', { class: 'muted small' }, fmtLong(n.created_at)), h('span', null, ` ${n.author}: `), richText(n.body))));
  }
  function panelSla(t) {
    const resp = t.sla.find((s) => s.kind === 'Response'); const res = t.sla.find((s) => s.kind === 'Resolution');
    const kv = (label, val, tag = 'span') => h('div', { class: 'kv' }, h('span', { class: 'k' }, label), h(tag, { id: `ts_${label}`, class: 'v' }, val));
    const slaGrid = (id, s) => grid(id, [['definition', 'SLA Definition'], ['startTime', 'Start Time'], ['breachTime', 'Due Time'], ['status', 'Status'], ['hasBreached', 'Has Breached']], s ? [s] : [], (r, col) => {
      if (col === 'hasBreached') return h('span', { class: 'ng-star-inserted' }, String(r.breached));
      const v = col === 'definition' ? r.definition : col === 'startTime' ? fmtLong(r.start_time) : col === 'breachTime' ? fmtLong(r.runningDue) : r.status;
      return h('span', { class: 'ellipsis' }, v);
    });
    if (!t.sla.length) return h('e-sla', null, h('div', { class: 'section-title' }, 'SLA'), h('div', { class: 'empty' }, 'The SLA clock starts when the ticket is approved and assigned.'));
    return h('e-sla', null, h('div', { class: 'section-title' }, 'SLA'), h('div', { class: 'kv-grid' },
      kv('SLA Start Time:', fmtLong(resp?.start_time)), kv('Respond by:', fmtLong(resp?.due_time)), kv('Response Time Breached:', String(!!resp?.breached)),
      kv('SLA Due Date:', fmtLong(res?.due_time), 'div'), kv('Resolution Time Breached:', String(!!res?.breached), 'div'), kv('SLA Pause Time:', fmtDur(res?.paused_ms), 'div'),
      kv('SLA Running Pause Time(Applicable to Pause Stage):', res?.pause_started ? fmtDur(res.runningPauseMs) : '00:00:00', 'div'), kv('SLA Running Due Date(Applicable to Pause Stage):', fmtLong(res?.runningDue))),
    h('div', { class: 'section-title' }, 'Response'), slaGrid('Response', resp), h('div', { class: 'section-title' }, 'Resolution'), slaGrid('Resolution', res));
  }
  function panelChildren(t) {
    const inbound = t.notes.filter((n) => n.kind === 'INBOUND');
    return h('e-child-tickets', null, h('div', { class: 'section-title' }, 'Child Tickets'),
      t.parent ? h('div', null, 'Parent ticket: ', h('a', { class: 'pointer', onclick: () => go(`/request/${t.parent}`) }, t.parent)) : null,
      inbound.map((n) => h('div', { class: 'inbound' }, icon('call_received'), h('span', null, n.body), h('span', { class: 'muted small' }, ` ${fmtLong(n.created_at)}`))),
      t.children.length ? h('table', { class: 'simple-table' }, h('thead', null, h('tr', null, ['Ticket ID', 'Subject', 'Status'].map((c) => h('th', null, c)))), h('tbody', null, t.children.map((c) => h('tr', null,
        h('td', null, h('a', { class: 'pointer', onclick: () => go(`/request/${c.display_id}`) }, c.display_id)), h('td', null, c.subject), h('td', null, `${c.status}/${c.sub_status}`))))) : h('div', { class: 'empty' }, 'No child tickets'));
  }

  route();
})();
