/* Abracadabra field codex — a compact shell around the existing live archive. */
(() => {
  'use strict';

  const ORIGIN = 'https://jasonuzu.github.io';
  const ROOT = `${ORIGIN}/mrjason/abracadabramain/`;
  const URLS = {
    atlas: `${ROOT}world-public.html?v=11`,
    chronicles: `${ROOT}index.html#chronicles`,
    chest: `${ROOT}chest.html`
  };
  const SUPABASE_URL = 'https://mhlwfevnjpezaaocbwwr.supabase.co';
  const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im1obHdmZXZuanBlemFhb2Nid3dyIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODA3OTA1NjcsImV4cCI6MjA5NjM2NjU2N30.pIpC9ZrNTd16_A0aLl6TPokhEshElq0dNrMNwyMEJg0';
  const $ = id => document.getElementById(id);
  const db = window.supabase
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

  const panels = {
    atlas: { title: 'The Atlas', subtitle: 'Verso ii · live', url: URLS.atlas, view: 'atlasView' },
    chronicles: { title: 'Chronicles', subtitle: 'Recto i · the story index', url: URLS.chronicles, view: 'chroniclesView' },
    chest: { title: 'Null Chest', subtitle: 'Anchored · fragmented · convergent', url: URLS.chest, view: 'chestView' }
  };

  let me = null;
  let authMode = 'in';
  let currentPanel = null;
  let afterAuth = null;
  let chronicles = [];
  let chroniclesLoaded = false;
  let chroniclesLoading = null;
  let atlasFrame = null;
  let chestFrame = null;
  let chestSessionId = null;
  let toastTimer = null;

  function toast(message) {
    const el = $('toast');
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2800);
  }

  function safeUrl(value) {
    if (!value) return '';
    try {
      const url = new URL(String(value), window.location.href);
      return ['http:', 'https:'].includes(url.protocol) ? url.href : '';
    } catch (_) {
      return '';
    }
  }

  function topOpenScrim() {
    const open = [...document.querySelectorAll('.scrim.open')];
    return open[open.length - 1] || null;
  }

  function openScrim(scrim, focusTarget) {
    document.querySelectorAll('.scrim.open').forEach(other => {
      if (other !== scrim) {
        other.classList.remove('open');
        other.setAttribute('aria-hidden', 'true');
      }
    });
    scrim._returnFocus = document.activeElement;
    scrim.classList.add('open');
    scrim.setAttribute('aria-hidden', 'false');
    document.body.classList.add('modal-open');
    setTimeout(() => (focusTarget || scrim.querySelector('button, a, input'))?.focus(), 60);
  }

  function closeScrim(scrim, restoreFocus = true) {
    const returnFocus = scrim._returnFocus;
    if (scrim.id === 'readerScrim' && currentPanel === 'atlas') setAtlasActive(false);
    scrim.classList.remove('open');
    scrim.setAttribute('aria-hidden', 'true');
    if (!document.querySelector('.scrim.open')) document.body.classList.remove('modal-open');
    const deepLink = window.location.hash.slice(1);
    if (['readerScrim', 'authScrim'].includes(scrim.id) && (panels[deepLink] || deepLink === 'signin')) {
      history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
    }
    if (restoreFocus && returnFocus?.isConnected) setTimeout(() => returnFocus.focus(), 0);
  }

  document.querySelectorAll('.scrim').forEach(scrim => {
    scrim.addEventListener('mousedown', event => {
      if (event.target === scrim) closeScrim(scrim);
    });
  });

  document.addEventListener('keydown', event => {
    const scrim = topOpenScrim();
    if (!scrim) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeScrim(scrim);
      return;
    }
    if (event.key !== 'Tab') return;
    const focusable = [...scrim.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), [tabindex="0"]')]
      .filter(el => el.offsetParent !== null);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  function makeState({ title, text, actionLabel, action }) {
    const state = document.createElement('div');
    state.className = 'state';
    state.innerHTML = '<svg class="state-rune" viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="16" cy="16" r="12"/><path d="m16 4 10 21H6L16 4Z"/><circle cx="16" cy="18" r="3"/></svg>';
    const heading = document.createElement('h3');
    heading.textContent = title;
    state.appendChild(heading);
    if (text) {
      const paragraph = document.createElement('p');
      paragraph.textContent = text;
      state.appendChild(paragraph);
    }
    if (actionLabel && action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'primary-button';
      button.style.width = 'auto';
      button.textContent = actionLabel;
      button.addEventListener('click', action);
      state.appendChild(button);
    }
    return state;
  }

  function openPanel(name) {
    const panel = panels[name];
    if (!panel) return;
    currentPanel = name;
    $('readerTitle').textContent = panel.title;
    $('readerSubtitle').textContent = panel.subtitle;
    const showFullPage = name === 'atlas';
    $('readerExternal').hidden = !showFullPage;
    if (showFullPage) $('readerExternal').href = panel.url;
    Object.values(panels).forEach(item => { $(item.view).hidden = item.view !== panel.view; });
    openScrim($('readerScrim'), $('readerClose'));

    if (name === 'atlas') {
      loadAtlas();
      setAtlasActive(true);
    }
    if (name === 'chronicles') {
      closeChronicleDetail();
      loadChronicles();
    }
    if (name === 'chest') renderChest();
  }

  document.querySelectorAll('[data-open-panel]').forEach(button => {
    button.addEventListener('click', () => openPanel(button.dataset.openPanel));
  });
  $('readerClose').addEventListener('click', () => closeScrim($('readerScrim')));
  $('readerCloseX').addEventListener('click', () => closeScrim($('readerScrim')));

  function setAtlasActive(active) {
    try {
      const frameWindow = atlasFrame?.contentWindow;
      if (frameWindow && typeof frameWindow.atlasSetActive === 'function') {
        frameWindow.atlasSetActive(active);
      }
    } catch (_) { /* Cross-origin embeds use their own visibility observer. */ }
  }

  function loadAtlas() {
    if (atlasFrame) return;
    atlasFrame = document.createElement('iframe');
    atlasFrame.className = 'live-frame atlas-frame';
    atlasFrame.title = 'Abracadabra interactive world map';
    atlasFrame.loading = 'eager';
    atlasFrame.allowFullscreen = true;
    atlasFrame.hidden = true;
    atlasFrame.addEventListener('load', () => {
      try {
        const doc = atlasFrame.contentDocument;
        if (doc && !doc.getElementById('root')) return;
        if (doc && !doc.getElementById('atlas-fit')) {
          const css = doc.createElement('style');
          css.id = 'atlas-fit';
          css.textContent = 'html,body{height:100%;margin:0;padding:0;overflow:hidden;background:#0b1220}#root{height:100%!important;width:100%!important;border-radius:0!important}';
          (doc.head || doc.documentElement).appendChild(css);
          atlasFrame.style.maxHeight = 'none';
          atlasFrame.contentWindow.dispatchEvent(new Event('resize'));
        }
      } catch (_) { /* Cross-origin embeds use their own document sizing. */ }
      atlasFrame.style.maxHeight = 'none';
      setAtlasActive($('readerScrim').classList.contains('open') && currentPanel === 'atlas');
      $('atlasLoading').hidden = true;
      atlasFrame.hidden = false;
    });
    atlasFrame.src = URLS.atlas;
    $('atlasView').appendChild(atlasFrame);
  }

  function chronicleControl(chronicle, index) {
    const direct = chronicle.link_mode === 'direct' ? safeUrl(chronicle.direct_url) : '';
    const control = document.createElement(direct ? 'a' : 'button');
    control.className = 'story-link';
    if (direct) {
      control.href = direct;
      control.target = '_blank';
      control.rel = 'noopener';
    } else {
      control.type = 'button';
      control.dataset.chronicleId = chronicle.id;
    }

    const number = document.createElement('span');
    number.className = 'story-number';
    number.textContent = String(index + 1).padStart(2, '0');
    const text = document.createElement('span');
    text.className = 'story-text';
    const title = document.createElement('span');
    title.className = 'story-title';
    title.textContent = `${chronicle.title || 'Untitled'}${chronicle.published ? '' : ' · Draft'}`;
    text.appendChild(title);
    if (chronicle.kind) {
      const kind = document.createElement('span');
      kind.className = 'story-kind';
      kind.textContent = chronicle.kind;
      text.appendChild(kind);
    }
    const mark = document.createElement('span');
    mark.className = 'story-mark';
    mark.setAttribute('aria-hidden', 'true');
    mark.textContent = direct ? '↗' : '›';
    control.append(number, text, mark);
    return control;
  }

  function renderChronicles() {
    const content = $('chronicleContent');
    if (!chronicles.length) {
      content.replaceChildren(makeState({
        title: 'The Leaves Are Blank',
        text: 'Nothing has been copied out yet. Finished entries will appear here.'
      }));
      $('chronicleNote').textContent = 'The index awaits entries';
      return;
    }
    const list = document.createElement('ul');
    list.className = 'story-list';
    chronicles.forEach((chronicle, index) => {
      const item = document.createElement('li');
      item.appendChild(chronicleControl(chronicle, index));
      list.appendChild(item);
    });
    content.replaceChildren(list);
    const count = chronicles.length;
    $('chronicleNote').textContent = `${count} ${count === 1 ? 'entry' : 'entries'} copied out`;
  }

  async function loadChronicles(force = false) {
    if (chroniclesLoading) return chroniclesLoading;
    if (chroniclesLoaded && !force) {
      renderChronicles();
      return;
    }
    chroniclesLoading = (async () => {
      if (!db) {
        $('chronicleContent').replaceChildren(makeState({ title: 'The Index Cannot Be Read', text: 'The account service did not load. Check your connection and try again.' }));
        $('chronicleNote').textContent = 'Index unavailable';
        return;
      }
      try {
        const { data, error } = await db
          .from('chronicles')
          .select('id,title,kind,link_mode,direct_url,description,image_url,links,published,sort_order')
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true });
        if (error) throw error;
        chronicles = data || [];
        chroniclesLoaded = true;
        renderChronicles();
      } catch (error) {
        const state = makeState({
          title: 'The Index Cannot Be Read',
          text: error?.message || 'The chronicles could not be retrieved. Try again.',
          actionLabel: 'Try again',
          action: () => {
            $('chronicleContent').innerHTML = '<div class="state"><div class="loading-line"></div><p>Reading the index…</p></div>';
            loadChronicles(true);
          }
        });
        $('chronicleContent').replaceChildren(state);
        $('chronicleNote').textContent = 'Index unavailable';
      } finally {
        chroniclesLoading = null;
      }
    })();
    return chroniclesLoading;
  }

  function closeChronicleDetail() {
    $('chronicleLayout').classList.remove('show-detail');
  }

  function openChronicleDetail(chronicle) {
    if (!chronicle) return;
    $('detailKind').textContent = chronicle.kind || '';
    $('detailTitle').textContent = chronicle.title || 'Untitled';
    $('detailDescription').textContent = chronicle.description || '';
    const image = $('detailImage');
    image.classList.remove('visible');
    image.removeAttribute('src');
    image.alt = '';
    const imageUrl = safeUrl(chronicle.image_url);
    if (imageUrl) {
      image.alt = chronicle.title ? `Illustration for ${chronicle.title}` : 'Chronicle illustration';
      image.onload = () => image.classList.add('visible');
      image.onerror = () => image.classList.remove('visible');
      image.src = imageUrl;
    }
    const links = $('detailLinks');
    links.replaceChildren();
    (Array.isArray(chronicle.links) ? chronicle.links : []).slice(0, 4).forEach((item, index) => {
      const href = safeUrl(item?.url);
      if (!href) return;
      const link = document.createElement('a');
      link.className = 'chron-link';
      link.href = href;
      link.target = '_blank';
      link.rel = 'noopener';
      const label = document.createElement('span');
      label.textContent = item.label || `Open link ${index + 1}`;
      const arrow = document.createElement('span');
      arrow.textContent = '↗';
      arrow.setAttribute('aria-hidden', 'true');
      link.append(label, arrow);
      links.appendChild(link);
    });
    $('chronicleLayout').classList.add('show-detail');
    $('chronicleDetail').scrollTop = 0;
    if (window.innerWidth < 860) $('detailBack').focus();
  }

  $('chronicleContent').addEventListener('click', event => {
    const button = event.target.closest('[data-chronicle-id]');
    if (!button) return;
    openChronicleDetail(chronicles.find(item => String(item.id) === String(button.dataset.chronicleId)));
  });
  $('detailBack').addEventListener('click', () => {
    closeChronicleDetail();
    $('chronicleContent').querySelector('button, a')?.focus();
  });

  function sameOriginAsArchive() {
    return window.location.origin === ORIGIN;
  }

  function renderChest() {
    const content = $('chestContent');
    if (!me) {
      content.replaceChildren(makeState({
        title: 'The Chest Is Sealed',
        text: 'Sign in with your codex account to open the relics bound to your name.',
        actionLabel: 'Sign in to open',
        action: () => openAuth('in', 'chest')
      }));
      return;
    }
    if (!sameOriginAsArchive()) {
      const state = makeState({
        title: 'The Vault Cannot Open Here',
        text: 'This preview is hosted separately, so it cannot safely share your login with the protected Null Chest.'
      });
      const note = document.createElement('div');
      note.className = 'host-note';
      note.textContent = 'When this field codex is placed beside chest.html on your GitHub site, the chest opens here directly and uses the same sign-in.';
      state.appendChild(note);
      content.replaceChildren(state);
      chestFrame = null;
      chestSessionId = null;
      return;
    }
    if (chestFrame && chestSessionId === me.id) return;
    content.replaceChildren(makeState({ title: 'Opening Your Null Chest', text: 'Retrieving your bound relics…' }));
    chestSessionId = me.id;
    chestFrame = document.createElement('iframe');
    chestFrame.className = 'live-frame';
    chestFrame.title = 'Your Null Chest';
    chestFrame.src = URLS.chest;
    content.replaceChildren(chestFrame);
  }

  function setAuthMode(mode) {
    authMode = mode;
    const creating = mode === 'new';
    $('tabIn').setAttribute('aria-selected', String(!creating));
    $('tabNew').setAttribute('aria-selected', String(creating));
    $('nameField').hidden = !creating;
    $('authSubmit').textContent = creating ? 'Create account' : 'Sign in';
    $('fieldPassword').autocomplete = creating ? 'new-password' : 'current-password';
    $('authSwitch').textContent = creating ? 'Already listed? Sign in instead.' : 'No account yet? Create one.';
    clearAuthMessage();
  }

  function clearAuthMessage() {
    $('authMessage').className = 'message';
    $('authMessage').textContent = '';
  }

  function showAuthMessage(message, info = false) {
    $('authMessage').textContent = message;
    $('authMessage').className = `message show${info ? ' info' : ''}`;
  }

  function renderAccount() {
    $('authTrigger').textContent = me ? (me.name || me.email || 'Account') : 'Sign in';
    $('authTrigger').title = me ? 'Account and sign out' : 'Sign in or create an account';
    $('signedOutAuth').hidden = Boolean(me);
    $('signedInAuth').hidden = !me;
    $('authSubtitle').textContent = me ? 'Your name is written in the book.' : 'Speak your name and it opens.';
    if (me) {
      $('accountInitial').textContent = (me.name || me.email || 'A')[0].toUpperCase();
      $('accountName').textContent = me.name || 'Collector';
      $('accountEmail').textContent = me.email || '';
    }
    if (!me) $('chestNote').textContent = 'Bound relics · sign in';
  }

  function openAuth(mode = 'in', nextPanel = null) {
    afterAuth = nextPanel;
    if (!me) setAuthMode(mode);
    renderAccount();
    openScrim($('authScrim'), me ? $('accountChest') : $('fieldEmail'));
  }

  $('authTrigger').addEventListener('click', () => openAuth());
  $('authClose').addEventListener('click', () => closeScrim($('authScrim')));
  $('tabIn').addEventListener('click', () => setAuthMode('in'));
  $('tabNew').addEventListener('click', () => setAuthMode('new'));
  $('authSwitch').addEventListener('click', () => setAuthMode(authMode === 'in' ? 'new' : 'in'));
  $('accountChest').addEventListener('click', () => {
    closeScrim($('authScrim'), false);
    openPanel('chest');
  });

  $('authForm').addEventListener('submit', async event => {
    event.preventDefault();
    clearAuthMessage();
    if (!db) {
      showAuthMessage('The account service did not load. Check your connection and try again.');
      return;
    }
    const email = $('fieldEmail').value.trim();
    const password = $('fieldPassword').value;
    const name = $('fieldName').value.trim();
    if (!email || !password) return showAuthMessage('Enter your email and password.');
    if (!/^\S+@\S+\.\S+$/.test(email)) return showAuthMessage('Enter a valid email address.');
    if (authMode === 'new' && !name) return showAuthMessage('Add the name you want listed in the book.');
    if (authMode === 'new' && password.length < 6) return showAuthMessage('Passwords need at least 6 characters.');

    const button = $('authSubmit');
    button.disabled = true;
    button.textContent = authMode === 'new' ? 'Creating…' : 'Entering…';
    try {
      if (authMode === 'new') {
        const { data, error } = await db.auth.signUp({ email, password, options: { data: { display_name: name } } });
        if (error) throw error;
        if (!data.session) {
          setAuthMode('in');
          showAuthMessage('Account created. Confirm it from your email, then sign in.', true);
          return;
        }
      } else {
        const { error } = await db.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
      const requestedPanel = afterAuth;
      const welcomeName = name || email;
      $('authForm').reset();
      closeScrim($('authScrim'), false);
      await refreshSession();
      toast(authMode === 'new' ? `Welcome, ${welcomeName}.` : 'Welcome back to the codex.');
      afterAuth = null;
      if (requestedPanel) openPanel(requestedPanel);
    } catch (error) {
      showAuthMessage(error?.message || 'That did not work. Try again.');
    } finally {
      button.disabled = false;
      button.textContent = authMode === 'new' ? 'Create account' : 'Sign in';
    }
  });

  $('signOut').addEventListener('click', async () => {
    if (!db) return;
    $('signOut').disabled = true;
    try {
      const { error } = await db.auth.signOut();
      if (error) throw error;
      me = null;
      chestFrame = null;
      chestSessionId = null;
      chroniclesLoaded = false;
      renderAccount();
      closeScrim($('authScrim'));
      toast('Signed out of the codex.');
    } catch (error) {
      toast(error?.message || 'Could not sign out. Try again.');
    } finally {
      $('signOut').disabled = false;
    }
  });

  async function loadChestTally() {
    if (!db || !me) return;
    try {
      const { data, error } = await db.rpc('get_my_collection');
      if (error || !data) return;
      const fresh = data.filter(item => item.is_new_arrival).length;
      $('chestNote').textContent = `${data.length} ${data.length === 1 ? 'relic' : 'relics'}${fresh ? ` · ${fresh} new` : ''}`;
    } catch (_) {
      $('chestNote').textContent = 'Open your bound relics';
    }
  }

  async function refreshSession() {
    if (!db) {
      me = null;
      renderAccount();
      return;
    }
    try {
      const { data: { session } } = await db.auth.getSession();
      if (!session) {
        me = null;
      } else {
        const user = session.user;
        let name = user.user_metadata?.display_name || user.email;
        try {
          const { data: profile } = await db.from('profiles').select('display_name').eq('id', user.id).single();
          if (profile?.display_name) name = profile.display_name;
        } catch (_) { /* Metadata remains a valid fallback. */ }
        me = { id: user.id, email: user.email, name };
      }
      renderAccount();
      if (me) await loadChestTally();
      if (currentPanel === 'chest' && $('readerScrim').classList.contains('open')) renderChest();
    } catch (_) {
      me = null;
      renderAccount();
    }
  }

  function signatureCodes() {
    const pageUrl = window.location.href.split('#')[0].split('?')[0];
    const imageUrl = name => new URL(name, pageUrl).href;
    const sections = [
      ['atlas', 'signature-atlas.png'],
      ['chronicles', 'signature-chronicles.png'],
      ['chest', 'signature-chest.png'],
      ['signin', 'signature-signin.png']
    ];
    const linkedSections = sections.map(([anchor, image]) =>
      `[td width=120][url=${pageUrl}#${anchor}][img]${imageUrl(image)}[/img][/url][/td]`
    ).join('');
    $('bbcodeBox').textContent = `[img]${imageUrl('signature-header.png')}[/img]\n[table width=480 cellpadding=0 cellspacing=0][tr]${linkedSections}[/tr][/table]`;
    $('iframeBox').textContent = `<iframe src="${pageUrl}" title="Abracadabra field codex" width="480" height="300" style="max-width:100%;border:0" loading="lazy"></iframe>`;
  }

  async function copyText(text, confirmation) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const copied = document.execCommand('copy');
        area.remove();
        if (!copied) throw new Error('Copy unavailable');
      }
      toast(confirmation);
    } catch (_) {
      toast('Select the code and copy it manually.');
    }
  }

  $('livingTrigger').addEventListener('click', () => openScrim($('livingScrim'), $('livingClose')));
  $('livingClose').addEventListener('click', () => closeScrim($('livingScrim')));
  $('signatureTrigger').addEventListener('click', () => {
    signatureCodes();
    openScrim($('signatureScrim'), $('copyBBCode'));
  });
  $('signatureClose').addEventListener('click', () => closeScrim($('signatureScrim')));
  $('copyBBCode').addEventListener('click', () => copyText($('bbcodeBox').textContent, 'BBCode copied.'));
  $('copyIframe').addEventListener('click', () => copyText($('iframeBox').textContent, 'Iframe code copied.'));

  if (db) {
    db.auth.onAuthStateChange(() => {
      setTimeout(() => {
        chroniclesLoaded = false;
        refreshSession();
      }, 0);
    });
  }
  function openDeepLink() {
    const requested = window.location.hash.slice(1).toLowerCase();
    if (panels[requested]) openPanel(requested);
    if (requested === 'signin') openAuth('in');
  }

  window.addEventListener('hashchange', openDeepLink);
  renderAccount();
  refreshSession();
  loadChronicles();
  openDeepLink();
})();
