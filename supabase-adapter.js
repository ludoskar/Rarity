/* Rarity: connects the app to Supabase.
   It gives the app the same small "db" and "user" interface it uses inside Claude,
   backed by one Supabase table ("docs") with live updates. */
(function () {
  const cfg = window.RARITY_CONFIG || {};
  const configured = cfg.url && cfg.anonKey && !/YOUR-/.test(cfg.url + cfg.anonKey);

  /* ---------- sign-in screen ---------- */
  const css = `
  .auth{position:fixed;inset:0;z-index:40;background:#fff;display:grid;place-items:center;padding:24px 20px;overflow:auto;font:16px/1.5 Inter,system-ui,sans-serif;color:#17161c}
  .auth .box{width:100%;max-width:380px}
  .auth .brand{font:800 46px/1 Sora,Inter,system-ui,sans-serif;letter-spacing:-.06em}
  .auth .brand b{color:#ff4f6a}
  .auth .tag{color:#6f6b75;margin:8px 0 26px}
  .auth label{display:block;font-weight:600;font-size:15px;margin:12px 0 6px}
  .auth input{width:100%;box-sizing:border-box;border:1px solid #ecebef;border-radius:16px;padding:13px 14px;font-size:16px;background:#f7f6f9}
  .auth button{width:100%;border:0;border-radius:999px;padding:15px;font-weight:700;font-size:16px;margin-top:18px;cursor:pointer;background:#ff4f6a;color:#fff}
  .auth .switch{background:none;color:#6f6b75;margin-top:8px;font-weight:600}
  .gate .steps{list-style:none;padding:0;margin:0 0 8px;display:grid;gap:10px}
  .gate .steps li{display:grid;grid-template-columns:34px minmax(0,1fr);gap:12px;align-items:center;background:#f7f6f9;border-radius:18px;padding:12px}
  .gate .steps li>b{width:34px;height:34px;border-radius:50%;background:#ff4f6a;color:#fff;display:grid;place-items:center;font-weight:800}
  .gate .steps span{font-size:15px;line-height:1.4}
  .auth .err{color:#e5334b;font-size:14px;min-height:1.4em;margin:10px 0 0}`;
  const style = document.createElement('style'); style.textContent = css; document.head.appendChild(style);

  function authScreen(sb) {
    return new Promise(resolve => {
      let mode = 'in';
      const el = document.createElement('div');
      el.className = 'auth';
      el.innerHTML = `<form class="box" novalidate>
        <div class="brand">rarity<b>.</b></div>
        <p class="tag">Be the best phone photographer.</p>
        <label for="aEmail">Email</label><input id="aEmail" type="email" autocomplete="email" required>
        <label for="aPass">Password</label><input id="aPass" type="password" autocomplete="current-password" minlength="6" required>
        <p class="err" id="aErr"></p>
        <button type="submit" id="aGo">Sign in</button>
        <button type="button" class="switch" id="aSwitch">New here? Create an account</button>
        <button type="button" class="switch" id="aForgot">Forgot your password?</button>
      </form>`;
      document.body.appendChild(el);
      const $ = id => el.querySelector('#' + id), err = $('aErr');
      $('aSwitch').onclick = () => {
        mode = mode === 'in' ? 'up' : 'in';
        $('aGo').textContent = mode === 'in' ? 'Sign in' : 'Create my account';
        $('aSwitch').textContent = mode === 'in' ? 'New here? Create an account' : 'Already have an account? Sign in';
        $('aPass').autocomplete = mode === 'in' ? 'current-password' : 'new-password';
        err.textContent = '';
      };
      /* forgotten password: Supabase emails a link; opening it lets you choose a new password */
      $('aForgot').onclick = async () => {
        const email = $('aEmail').value.trim();
        if (!email) { err.textContent = 'Type your email above, then tap “Forgot your password?” again.'; $('aEmail').focus(); return; }
        $('aForgot').disabled = true; err.textContent = '';
        const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname });
        err.style.color = error ? '' : '#1a9b5c';
        err.textContent = error ? (error.message || 'We couldn’t send the email. Try again in a minute.') : 'Email sent. Open the link in it to choose a new password, then sign in here.';
        $('aForgot').disabled = false;
      };
      el.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const email = $('aEmail').value.trim(), password = $('aPass').value;
        if (!email || password.length < 6) { err.textContent = 'Enter your email and a password of at least 6 characters.'; return; }
        $('aGo').disabled = true; err.textContent = '';
        try {
          const r = mode === 'in'
            ? await sb.auth.signInWithPassword({ email, password })
            : await sb.auth.signUp({ email, password });
          if (r.error) throw r.error;
          if (!r.data.session) { err.textContent = 'Check your inbox to confirm your email, then sign in.'; mode = 'up'; $('aSwitch').click(); }
          else { el.remove(); resolve(r.data.session); }
        } catch (e2) {
          const bad = mode === 'in' && /invalid login|credentials/i.test(e2.message || '');
          err.textContent = bad ? 'Wrong email or password. Forgot it? Tap the button below to get a new one by email.' : (e2.message || 'Something went wrong. Try again.');
          if (bad) { const f = $('aForgot'); f.className = ''; f.textContent = 'Get my password back'; f.style.marginTop = '10px'; f.style.background = '#17161c'; }
        }
        $('aGo').disabled = false;
      };
    });
  }

  /* after opening the reset link: choose a new password */
  function newPasswordScreen(sb) {
    return new Promise(resolve => {
      const el = document.createElement('div');
      el.className = 'auth';
      el.innerHTML = `<form class="box" novalidate>
        <div class="brand">rarity<b>.</b></div>
        <p class="tag">Choose a new password.</p>
        <label for="nPass">New password</label><input id="nPass" type="password" autocomplete="new-password" minlength="6" required>
        <p class="err" id="nErr"></p>
        <button type="submit" id="nGo">Save my new password</button>
      </form>`;
      document.body.appendChild(el);
      const $ = id => el.querySelector('#' + id), err = $('nErr');
      el.querySelector('form').onsubmit = async e => {
        e.preventDefault();
        const password = $('nPass').value;
        if (password.length < 6) { err.textContent = 'Use at least 6 characters.'; return; }
        $('nGo').disabled = true; err.textContent = '';
        const { error } = await sb.auth.updateUser({ password });
        if (error) { err.textContent = error.message || 'That didn’t work. Open the link from the email again.'; $('nGo').disabled = false; return; }
        el.querySelector('form').innerHTML = `<div class="brand">rarity<b>.</b></div><p class="tag">Password changed.</p><p>If you use Rarity from your home screen, open it there and sign in with your new password.</p><button type="button" id="nOk">Continue</button>`;
        $('nOk').onclick = () => { el.remove(); resolve(); };
      };
    });
  }

  function setupScreen() {
    const el = document.createElement('div');
    el.className = 'auth';
    el.innerHTML = `<div class="box"><div class="brand">rarity<b>.</b></div><p class="tag">Almost there.</p><p>Open <b>config.js</b> and paste your Supabase project URL and anon key, then reload this page.</p></div>`;
    document.body.appendChild(el);
  }


  /* ---------- install first: on a phone browser, guide people to the home screen app ---------- */
  const isMobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone = () => { try { return matchMedia('(display-mode: standalone)').matches || navigator.standalone === true; } catch (e) { return false; } };
  let bip = null;
  window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); bip = e; const b = document.getElementById('gInstall'); if (b) b.hidden = false; });
  function installGate() {
    let skipped = false; try { skipped = sessionStorage.getItem('rarity-skip-install') === '1'; } catch (e) {}
    if (!isMobile || isStandalone() || skipped) return Promise.resolve();
    return new Promise(resolve => {
      const el = document.createElement('div');
      el.className = 'auth gate';
      const steps = isIOS
        ? `<li><b>1</b><span>Tap the <b>Share</b> button at the bottom of Safari (the square with an arrow).</span></li>
           <li><b>2</b><span>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</span></li>
           <li><b>3</b><span>Open <b>Rarity</b> from your home screen and sign up there.</span></li>`
        : `<li><b>1</b><span>Tap <b>Install</b> below, or open the Chrome menu (⋮) and choose <b>Install app</b>.</span></li>
           <li><b>2</b><span>Open <b>Rarity</b> from your home screen and sign up there.</span></li>`;
      el.innerHTML = `<div class="box">
        <div class="brand">rarity<b>.</b></div>
        <p class="tag">Rarity works best as an app on your home screen: full screen camera and notifications for every round.</p>
        <ol class="steps">${steps}</ol>
        <button type="button" id="gInstall" ${bip ? '' : 'hidden'}>Install Rarity</button>
        <button type="button" class="switch" id="gSkip">Continue in the browser</button>
      </div>`;
      document.body.appendChild(el);
      el.querySelector('#gInstall').onclick = async () => { if (!bip) return; bip.prompt(); try { await bip.userChoice; } catch (e) {} bip = null; el.querySelector('#gInstall').hidden = true; el.querySelector('.tag').textContent = 'Installed? Open Rarity from your home screen to sign up.'; };
      el.querySelector('#gSkip').onclick = () => { try { sessionStorage.setItem('rarity-skip-install', '1'); } catch (e) {} el.remove(); resolve(); };
    });
  }

  /* ---------- data layer ---------- */
  let sb = null, session = null;
  const cols = {};
  const colOf = col => cols[col] || (cols[col] = { map: new Map(), subs: new Set(), loaded: false, loading: null });
  const snap = c => {
    const docs = [...c.map].map(([id, d]) => ({ id, exists: true, data: () => d, metadata: { fromCache: false, hasPendingWrites: false } }));
    return { docs, size: docs.length, empty: !docs.length, metadata: { fromCache: false, hasPendingWrites: false }, docChanges: () => [] };
  };
  const emit = c => c.subs.forEach(f => { try { f(snap(c)); } catch (e) { console.error(e); } });

  async function load(col) {
    const c = colOf(col);
    if (c.loading) return c.loading;
    c.loading = (async () => {
      const rows = []; let from = 0;
      for (;;) {
        const { data, error } = await sb.from('docs').select('id,data').eq('col', col).range(from, from + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) break;
        from += 1000;
      }
      c.map = new Map(rows.map(r => [r.id, r.data]));
      c.loaded = true;
      emit(c);
    })().finally(() => { c.loading = null; });
    return c.loading;
  }

  let channel = null;
  function live() {
    if (channel) return;
    channel = sb.channel('rarity-docs')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'docs' }, p => {
        const row = (p.new && p.new.col) ? p.new : p.old;
        if (!row || !cols[row.col]) return;
        const c = cols[row.col];
        if (p.eventType === 'DELETE') c.map.delete(row.id); else c.map.set(row.id, row.data);
        emit(c);
      })
      .subscribe();
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) Object.keys(cols).forEach(col => { if (cols[col].subs.size) load(col).catch(() => {}); });
    });
  }

  function docRef(col, id) {
    return {
      id, path: col + '/' + id,
      async get() { const c = colOf(col); if (!c.loaded) await load(col); const d = c.map.get(id); return { id, exists: !!d, data: () => d, metadata: { fromCache: false } }; },
      async set(data) {
        const c = colOf(col), prev = c.map.get(id);
        c.map.set(id, data); emit(c);
        const { error } = await sb.from('docs').upsert({ col, id, data, owner: session.user.id, updated_at: new Date().toISOString() });
        if (error) { if (prev === undefined) c.map.delete(id); else c.map.set(id, prev); emit(c); throw error; }
      },
      async update(data) { const c = colOf(col); return this.set({ ...(c.map.get(id) || {}), ...data }); },
      async delete() {
        const c = colOf(col), prev = c.map.get(id);
        c.map.delete(id); emit(c);
        const { error } = await sb.from('docs').delete().eq('col', col).eq('id', id);
        if (error) { if (prev !== undefined) { c.map.set(id, prev); emit(c); } throw error; }
      },
      onSnapshot(next, err) {
        return collection(col).onSnapshot(s => {
          const d = s.docs.find(x => x.id === id);
          next({ id, exists: !!d, data: () => d && d.data(), metadata: { fromCache: false, hasPendingWrites: false } });
        }, err);
      }
    };
  }
  function collection(col) {
    return {
      path: col,
      onSnapshot(next, err) {
        const c = colOf(col); c.subs.add(next); live();
        if (c.loaded) setTimeout(() => next(snap(c)), 0);
        else load(col).catch(e => { console.error(e); if (err) err({ code: 'unavailable', message: e.message }); });
        return () => c.subs.delete(next);
      },
      async get() { const c = colOf(col); if (!c.loaded) await load(col); return snap(c); },
      doc(id) { return docRef(col, id || (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2))); },
      async add(data) { const r = this.doc(); await r.set(data); return r; }
    };
  }
  const db = {
    collection,
    doc(path) { const i = path.lastIndexOf('/'); return docRef(path.slice(0, i), path.slice(i + 1)); }
  };
  const user = {
    id: async () => session ? session.user.id : null,
    profiles: async ids => Object.fromEntries([].concat(ids).map(i => [i, { id: i, name: '', avatarUrl: '', isMe: session && i === session.user.id }]))
  };

  const ready = (async () => {
    if (!configured || !window.supabase) { setupScreen(); return false; }
    sb = window.supabase.createClient(cfg.url, cfg.anonKey, { auth: { persistSession: true, autoRefreshToken: true } });
    const recovering = /type=recovery/.test(location.hash);
    const { data } = await sb.auth.getSession();
    if (recovering && data.session) { try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {} await newPasswordScreen(sb); }
    if (!data.session) await installGate();
    session = data.session || await authScreen(sb);
    sb.auth.onAuthStateChange((_e, s) => { if (s) session = s; });
    return true;
  })();

  /* pull to refresh: reload every collection the app is watching */
  /* photos: uploaded to the public 'shots' storage bucket, in the player's own folder; returns the public URL */
  window.rarityUpload = async blob => {
    if (!sb) throw new Error('Not connected');
    const { data: u } = await sb.auth.getUser();
    if (!u || !u.user) throw new Error('Not signed in');
    const path = `${u.user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
    const { error } = await sb.storage.from('shots').upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
    if (error) throw error;
    return sb.storage.from('shots').getPublicUrl(path).data.publicUrl;
  };
  window.rarityRefresh = () => Promise.all(Object.keys(cols).filter(c => cols[c].subs.size).map(c => load(c)));
  window.rarityAuth = { signOut: async () => { if (sb) await sb.auth.signOut(); location.reload(); },
    changePassword: async password => { if (!sb) throw new Error('Not connected'); const { error } = await sb.auth.updateUser({ password }); if (error) throw error; }, email: () => (session && session.user && session.user.email) || '' };
  window.claude = {
    use: async name => {
      const ok = await ready;
      if (!ok) return null;
      return name === 'db' ? db : name === 'user' ? user : null;
    }
  };
})();
