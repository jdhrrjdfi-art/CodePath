// Shared by the unmodified 0.8.5 application and the current beta on Pages.
(() => {
  const beta = document.currentScript.dataset.beta === 'true';
  let pro = false, busy = false, queued = false, timer, row, signedIn = false;
  const en = () => document.documentElement.lang.toLowerCase().startsWith('en');
  const label = () => en() ? 'Receive beta updates' : 'Получать бета-обновления';
  const api = action => fetch('/api/accounts/beta/'+action, {
    method:'POST',credentials:'same-origin',headers:{'X-CodePath-Channel':'1'},cache:'no-store'
  });
  const observer = new MutationObserver(render);
  function render() {
    if (!pro) {
      observer.disconnect();
      row?.remove();
      return;
    }
    const target = document.querySelector('.settings-page .settings-section.app-about');
    if (!target) return;
    if (row?.parentNode === target && row.querySelector('h3').textContent === label()) return;
    row?.remove();
    row = document.createElement('div');
    row.className = 'setting-row';
    row.dataset.releaseSettings = 'pro';
    row.style.marginTop = '16px';
    row.innerHTML = '<div style="min-width:0"><h3></h3><p role="status"></p></div><button class="toggle" type="button" role="switch"><span></span></button>';
    row.querySelector('h3').textContent = label();
    const button = row.querySelector('button');
    button.setAttribute('aria-label',label());
    button.setAttribute('aria-checked',String(beta));
    button.style.flexShrink = '0';
    row.querySelector('p').textContent = en()
      ? 'Pro · Try new developer builds before release. Switching reloads the page.'
      : 'Pro · Пробуйте сборки разработчиков до релиза. При переключении страница перезагрузится.';
    button.onclick = () => update(beta ? 'disable' : 'enable');
    target.append(row);
  }
  function schedule() {
    clearTimeout(timer);
    timer = setTimeout(()=>update('sync'),250);
  }
  async function update(action) {
    if (busy) { queued = true; return; }
    busy = true;
    const button = row?.querySelector('button');
    if (button) button.disabled = true;
    try {
      const r = await api(action);
      if (!r.ok) {
        if (r.status===409 || r.status===403) queued = action !== 'sync';
        throw Error();
      }
      const state = await r.json();
      signedIn = r.headers.get('X-CodePath-Session') === '1';
      pro = state.pro;
      if (state.beta !== beta) {
        // A blocked cookie must never start a reload loop.
        const check = await fetch('/api/accounts/beta/status',{cache:'no-store'});
        if (check.status !== (state.beta ? 204 : 403)) throw Error();
        location.reload();
        return;
      }
      if (pro) observer.observe(document.body,{childList:true,subtree:true});
      render();
    } catch {
      if (row) row.querySelector('p').textContent = en() ? 'Could not switch versions. Try again.' : 'Не удалось переключить версию. Попробуйте ещё раз.';
    } finally {
      busy = false;
      if (button) button.disabled = false;
      if (queued) { queued = false; schedule(); }
    }
  }
  // React mounts settings after navigation. Account requests can finish after the initial page load.
  if ('PerformanceObserver' in window) {
    const changes = new Set(['me','google','email/verify','logout','saved/add','saved/switch']);
    const accounts = location.origin+'/api/accounts/';
    const events = new PerformanceObserver(list=>{
      if (list.getEntries().some(e=>e.name.startsWith(accounts) && changes.has(e.name.slice(accounts.length).split('?')[0]))) schedule();
    });
    events.observe({type:'resource',buffered:true});
  }
  window.addEventListener('focus',schedule);
  setInterval(()=>{if(signedIn && !document.hidden)schedule()},60000);
  window.addEventListener('hashchange',schedule);
  window.addEventListener('pageshow',e=>{if(e.persisted)schedule()});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)schedule()});
  schedule();
})();
