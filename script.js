(() => {
  const $ = id => document.getElementById(id);
  const USERS_KEY = 'aqofy_users_v1';
  const SESSION_KEY = 'aqofy_session_v1';
  const SETTINGS_KEY = 'aqofy_settings_v1';
  const FRIENDS_KEY = 'aqofy_friends_v1';
  const INBOX_KEY = 'aqofy_inbox_v1';
  const PROFILE_KEY = 'aqofy_profile_v1';
  const GROUP_CHATS_KEY = 'aqofy_group_chats_v1';
  const NOTIFS_KEY = 'aqofy_notifications_v1';
  const REPORTS_KEY = 'aqofy_reports_v1';

  // Migrate legacy keys if present
  [['pakistanchat_users_v1', USERS_KEY], ['pakistanchat_session_v1', SESSION_KEY], ['pakistanchat_settings_v1', SETTINGS_KEY], ['pakistanchat_friends_v1', FRIENDS_KEY], ['pakistanchat_inbox_v1', INBOX_KEY], ['pakistanchat_profile_v1', PROFILE_KEY]].forEach(([oldKey, newKey]) => {
    if (!localStorage.getItem(newKey) && localStorage.getItem(oldKey)) {
      localStorage.setItem(newKey, localStorage.getItem(oldKey));
    }
  });

  let mode = 'login';
  let loadingStarted = false;
  let loadingTimers = [];
  let pendingSettings = {};
  let modalMode = 'settings';
  let lastMainScreen = 'hubScreen';
  let earnTypingTimer = null;

  function read(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
    catch { return fallback; }
  }
  function write(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
  function show(id) { $(id).classList.remove('hidden'); }
  function hide(id) { $(id).classList.add('hidden'); }
  function hideAllScreens() {
    ['authScreen', 'loadingScreen', 'hubScreen', 'roomsScreen', 'friendsScreen', 'profileScreen', 'inboxScreen', 'chatScreen', 'groupChatScreen', 'notificationsScreen', 'supportScreen', 'leaderboardScreen'].forEach(hide);
  }
  function showMainScreen(id) {
    hideAllScreens();
    if (id === 'hubScreen' || id === 'roomsScreen') lastMainScreen = id;
    show(id);
  }
  function clearLoadingTimers() {
    loadingTimers.forEach(t => { clearInterval(t); clearTimeout(t); });
    loadingTimers = [];
    loadingStarted = false;
  }

  function setMode(next) {
    mode = next;
    const isSignup = mode === 'signup';
    $('loginTab').classList.toggle('active', !isSignup);
    $('signupTab').classList.toggle('active', isSignup);
    $('usernameField').classList.toggle('hidden', !isSignup);
    $('confirmPasswordField').classList.toggle('hidden', !isSignup);
    $('username').required = isSignup;
    $('confirmPassword').required = isSignup;
    $('emailLabel').textContent = isSignup ? 'Email address' : 'Email or Username';
    $('email').type = isSignup ? 'email' : 'text';
    $('email').autocomplete = isSignup ? 'email' : 'username';
    $('email').placeholder = isSignup ? 'you@example.com' : 'Email or username';
    $('submitAuth').textContent = isSignup ? 'Create Account' : 'Login';
    $('password').autocomplete = isSignup ? 'new-password' : 'current-password';
    $('authMessage').textContent = '';
    $('forgotLink').classList.toggle('hidden', isSignup);
  }

  function enterApp(user) {
    write(SESSION_KEY, user);
    const displayName = user.username || user.name || user.email || 'Guest';
    $('userName').textContent = displayName;
    if ($('hubUserName')) $('hubUserName').textContent = displayName;
    if ($('drawerProfileName')) $('drawerProfileName').textContent = displayName;
    refreshProfileUI();
    hideAllScreens();
    show('loadingScreen');
    runLoading();
  }

  function performLogout() {
    localStorage.removeItem(SESSION_KEY);
    clearLoadingTimers();
    closeEarnModal();
    closeDrawer();
    hideAllScreens();
    show('authScreen');
    $('authForm').reset();
    setMode('login');
  }

  function runLoading() {
    clearLoadingTimers();
    loadingStarted = true;
    $('progressNumber').textContent = '0';
    $('progressBar').style.width = '0%';
    $('loadingStatus').textContent = 'Getting things ready…';

    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const type = connection?.effectiveType || '4g';
    const downlink = Number(connection?.downlink || 10);
    let delay = type === 'slow-2g' ? 50 : type === '2g' ? 35 : type === '3g' ? 24 : 16;
    if (downlink > 0 && downlink < 1) delay *= 1.4;

    const stages = [
      [20, 'Checking browser session…'],
      [42, 'Preparing your profile…'],
      [65, 'Loading Aqofy Hub…'],
      [84, 'Getting everything ready…'],
      [100, 'Welcome to Aqofy!']
    ];
    let current = 0;
    let value = 0;

    function step() {
      if (!loadingStarted) return;
      const [target, label] = stages[current];
      $('loadingStatus').textContent = label;
      const timer = setInterval(() => {
        if (!loadingStarted) { clearInterval(timer); return; }
        value = Math.min(value + 1, target);
        $('progressNumber').textContent = String(value);
        $('progressBar').style.width = value + '%';
        if (value >= target) {
          clearInterval(timer);
          current++;
          if (current < stages.length) {
            const nextT = setTimeout(step, delay * 4);
            loadingTimers.push(nextT);
          } else {
            const doneT = setTimeout(() => {
              clearLoadingTimers();
              showMainScreen('hubScreen');
            }, 300);
            loadingTimers.push(doneT);
          }
        }
      }, delay);
      loadingTimers.push(timer);
    }
    step();
  }

  $('loginTab').addEventListener('click', () => setMode('login'));
  $('signupTab').addEventListener('click', () => setMode('signup'));

  $('authForm').addEventListener('submit', event => {
    event.preventDefault();
    const identifier = $('email').value.trim().toLowerCase();
    const password = $('password').value;
    const users = read(USERS_KEY, []);

    if (mode === 'signup') {
      const username = $('username').value.trim();
      const confirmPassword = $('confirmPassword').value;
      if (!username) { $('authMessage').textContent = 'Please enter your username.'; return; }
      if (username.length < 3) { $('authMessage').textContent = 'Username must be at least 3 characters.'; return; }
      if (!identifier) { $('authMessage').textContent = 'Please enter your email address.'; return; }
      if (password.length < 6) { $('authMessage').textContent = 'Password must be at least 6 characters.'; return; }
      if (password !== confirmPassword) { $('authMessage').textContent = 'Passwords do not match.'; return; }
      if (users.some(u => (u.username || u.name || '').toLowerCase() === username.toLowerCase())) {
        $('authMessage').textContent = 'This username is already taken. Please choose another.';
        return;
      }
      if (users.some(u => u.email.toLowerCase() === identifier)) {
        $('authMessage').textContent = 'An account with this email already exists. Please log in.';
        return;
      }
      users.push({ username, name: username, email: identifier, password });
      write(USERS_KEY, users);
      enterApp({ username, name: username, email: identifier, guest: false });
    } else {
      if (!identifier) { $('authMessage').textContent = 'Please enter your email or username.'; return; }
      const user = users.find(item =>
        (item.email.toLowerCase() === identifier ||
         (item.username && item.username.toLowerCase() === identifier) ||
         (item.name && item.name.toLowerCase() === identifier)) &&
        item.password === password
      );
      if (!user) {
        $('authMessage').textContent = 'Email/username or password is incorrect, or no account exists in this browser.';
        return;
      }
      const uname = user.username || user.name || user.email;
      enterApp({ username: uname, name: uname, email: user.email, guest: false });
    }
  });

  let guestBusy = false;
  $('guestLink').addEventListener('click', (event) => {
    event.preventDefault();
    if (guestBusy) return;
    guestBusy = true;
    $('guestLink').textContent = 'Please wait…';
    localStorage.removeItem(SESSION_KEY);
    const gname = 'Guest' + Math.floor(1000 + Math.random() * 9000);
    const guest = { username: gname, name: gname, email: '', guest: true };
    enterApp(guest);
    setTimeout(() => { guestBusy = false; $('guestLink').textContent = 'Continue as guest'; }, 1500);
  });

  // Modals (Settings, Info, Forgot Password, New Message)
  function openModal(title, body, options = {}) {
    modalMode = options.mode || 'info';
    $('modalTitle').textContent = title;
    $('modalBody').innerHTML = body;
    $('modalSave').textContent = options.saveText || 'Save';
    $('modalSave').classList.toggle('hidden', options.hideSave === true);
    show('modalBackdrop');
  }

  function showInfoModal(title, message) {
    openModal(title, '<p style="font-size:14px">' + escapeHtml(message) + '</p>', { mode: 'info', hideSave: true });
  }

  $('forgotLink').addEventListener('click', () => {
    openModal('Reset Password', `
      <p>Enter your registered email or username and set a new password.</p>
      <div class="field"><label for="resetIdentifier">Email or Username</label><input id="resetIdentifier" placeholder="Email or username"></div>
      <div class="field"><label for="resetPassword">New Password</label><input id="resetPassword" type="password" placeholder="At least 6 characters" minlength="6"></div>
      <div class="field"><label for="resetConfirm">Confirm New Password</label><input id="resetConfirm" type="password" placeholder="Re-enter new password" minlength="6"></div>
      <div id="resetMessage" class="message" role="status"></div>
    `, { mode: 'forgot', saveText: 'Update Password' });
  });

  // Hub 4 Boxes
  $('joinChatZone').addEventListener('click', () => {
    showMainScreen('roomsScreen');
  });
  $('joinGameHub').addEventListener('click', () => {
    // Intentionally does nothing for now
  });
  $('joinPicShare').addEventListener('click', () => {
    // Intentionally does nothing for now
  });
  if ($('hubLogoutBtn')) {
    $('hubLogoutBtn').addEventListener('click', performLogout);
  }

  function startEarnTypewriter() {
    stopEarnTypewriter();
    const text = 'Coming Soon 2027-2028';
    const target = $('earnTypedText');
    let index = 0;
    let deleting = false;
    target.textContent = '';

    function tick() {
      if ($('earnModalBackdrop').classList.contains('hidden')) return;
      if (!deleting) {
        index++;
        target.textContent = text.slice(0, index);
        if (index >= text.length) {
          deleting = true;
          earnTypingTimer = setTimeout(tick, 1400);
          return;
        }
        earnTypingTimer = setTimeout(tick, 95);
      } else {
        index--;
        target.textContent = text.slice(0, index);
        if (index <= 0) {
          deleting = false;
          earnTypingTimer = setTimeout(tick, 350);
          return;
        }
        earnTypingTimer = setTimeout(tick, 45);
      }
    }
    earnTypingTimer = setTimeout(tick, 180);
  }

  function stopEarnTypewriter() {
    if (earnTypingTimer) {
      clearTimeout(earnTypingTimer);
      earnTypingTimer = null;
    }
  }

  function closeEarnModal() {
    stopEarnTypewriter();
    hide('earnModalBackdrop');
  }

  $('joinEarnHub').addEventListener('click', () => {
    show('earnModalBackdrop');
    startEarnTypewriter();
  });
  $('earnCloseX').addEventListener('click', closeEarnModal);
  $('earnCloseBtn').addEventListener('click', closeEarnModal);
  $('earnModalBackdrop').addEventListener('click', e => {
    if (e.target === $('earnModalBackdrop')) closeEarnModal();
  });

  // Drawer
  function openDrawer() { show('drawerBackdrop'); $('drawer').classList.add('open'); }
  function closeDrawer() { hide('drawerBackdrop'); $('drawer').classList.remove('open'); }
  document.querySelectorAll('[data-open-menu]').forEach(btn => btn.addEventListener('click', openDrawer));
  $('closeMenu').addEventListener('click', closeDrawer);
  $('drawerBackdrop').addEventListener('click', closeDrawer);

  $('logoutButton').addEventListener('click', performLogout);

  document.querySelectorAll('[data-menu]').forEach(button => button.addEventListener('click', () => {
    const item = button.dataset.menu;
    closeDrawer();
    if (item === 'Groups') { showMainScreen('roomsScreen'); return; }
    if (item === 'Friends') { openFriendsPage(); return; }
    if (item === 'Inbox') { openInboxPage(); return; }
    if (item === 'Notifications') { openNotificationsPage(); return; }
    if (item === 'Help & Support') { openSupportPage(); return; }
    if (item === 'Leaderboard') { openLeaderboardPage(); return; }
    if (item === 'My Profile') { openProfilePage(); return; }
    showInfoModal(item, item + ' is coming soon on Aqofy.');
  }));

  document.querySelectorAll('[data-drawer-hub]').forEach(button => button.addEventListener('click', () => {
    const hub = button.dataset.drawerHub;
    if (hub === 'earn') {
      closeDrawer();
      show('earnModalBackdrop');
      startEarnTypewriter();
    }
  }));

  document.querySelectorAll('[data-room]').forEach(button => button.addEventListener('click', () => {
    openGroupChatPage(button.dataset.room);
  }));

  function defaultSettings() { return { theme: 'light', notifications: true, pms: true, canAdd: true, sounds: true }; }
  function getSettings() { return { ...defaultSettings(), ...read(SETTINGS_KEY, {}) }; }
  function applySettings(settings) {
    document.body.classList.toggle('dark', settings.theme === 'dark');
    document.body.classList.toggle('light', settings.theme !== 'dark');
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', settings.theme === 'dark' ? '#121212' : '#ffffff');
    updateSoundButtons();
  }

  let audioCtx = null;
  let toastTimer = null;
  function showToast(msg) {
    const el = $('toastPill');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2200);
  }
  function updateSoundButtons() {
    const on = getSettings().sounds !== false;
    const svgOn = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/></svg>';
    const svgOff = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>';
    document.querySelectorAll('[data-toggle-sound]').forEach(btn => {
      btn.innerHTML = on ? svgOn : svgOff;
      btn.classList.toggle('sound-off', !on);
      btn.setAttribute('aria-label', on ? 'Mute message sounds' : 'Unmute message sounds');
      btn.title = on ? 'Sounds On' : 'Sounds Off';
    });
  }
  function playChatSound(kind) {
    try {
      if (getSettings().sounds === false) return;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      if (kind === 'send') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(780, now + 0.08);
        gain.gain.setValueAtTime(0.08, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now); osc.stop(now + 0.095);
      } else if (kind === 'receive') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.setValueAtTime(860, now + 0.06);
        gain.gain.setValueAtTime(0.09, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.start(now); osc.stop(now + 0.17);
      } else if (kind === 'react') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.exponentialRampToValueAtTime(660, now + 0.055);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
        osc.start(now); osc.stop(now + 0.07);
      } else {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(784, now);
        osc.frequency.setValueAtTime(988, now + 0.07);
        gain.gain.setValueAtTime(0.07, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.start(now); osc.stop(now + 0.19);
      }
    } catch {}
  }
  document.querySelectorAll('[data-toggle-sound]').forEach(btn => btn.addEventListener('click', () => {
    const st = getSettings();
    st.sounds = !(st.sounds !== false);
    write(SETTINGS_KEY, st);
    updateSoundButtons();
    if (st.sounds) playChatSound('react');
    showToast(st.sounds ? 'Message sounds enabled' : 'Message sounds muted');
  }));

  function openSettingsModal() {
    const settings = getSettings();
    pendingSettings = { ...settings };
    openModal('Settings', `
      <p>Customize your Aqofy appearance and privacy preferences.</p>
      <div class="field"><label for="themeChoice">Appearance</label>
      <select id="themeChoice" style="width:100%;padding:12px;border-radius:8px;background:#fff;color:#1c1e21;border:1px solid #dddfe2">
        <option value="light" ${settings.theme === 'light' ? 'selected' : ''}>Light Theme</option>
        <option value="dark" ${settings.theme === 'dark' ? 'selected' : ''}>Dark Theme</option>
      </select></div>
      <label style="display:flex;gap:10px;align-items:center;color:var(--text);font-size:14px"><input id="notifyChoice" type="checkbox" ${settings.notifications ? 'checked' : ''}> Enable browser notifications</label>
      <div class="switch-row"><span>Message Sounds<small>Play sound effects for sending, receiving, and reactions.</small></span><label class="switch"><input id="soundsChoice" type="checkbox" ${settings.sounds ? 'checked' : ''}><span class="track"></span></label></div>
      <div class="switch-row"><span>PMs / DMs<small>Allow other users to send you private messages.</small></span><label class="switch"><input id="pmsChoice" type="checkbox" ${settings.pms ? 'checked' : ''}><span class="track"></span></label></div>
      <div class="switch-row"><span>Users Can Add You<small>Allow other users to send you friend requests.</small></span><label class="switch"><input id="canAddChoice" type="checkbox" ${settings.canAdd ? 'checked' : ''}><span class="track"></span></label></div>`, { mode: 'settings', saveText: 'Save' });
  }
  document.querySelectorAll('[data-open-settings]').forEach(btn => btn.addEventListener('click', openSettingsModal));

  $('modalClose').addEventListener('click', () => hide('modalBackdrop'));
  $('modalBackdrop').addEventListener('click', event => { if (event.target === $('modalBackdrop')) hide('modalBackdrop'); });
  $('modalSave').addEventListener('click', () => {
    if (modalMode === 'settings' && $('themeChoice')) {
      pendingSettings.theme = $('themeChoice').value;
      pendingSettings.notifications = $('notifyChoice').checked;
      if ($('soundsChoice')) pendingSettings.sounds = $('soundsChoice').checked;
      if ($('pmsChoice')) pendingSettings.pms = $('pmsChoice').checked;
      if ($('canAddChoice')) pendingSettings.canAdd = $('canAddChoice').checked;
      write(SETTINGS_KEY, pendingSettings);
      applySettings(pendingSettings);
      renderFriends();
      hide('modalBackdrop');
      return;
    }
    if (modalMode === 'forgot') {
      const idVal = ($('resetIdentifier')?.value || '').trim().toLowerCase();
      const nextPass = $('resetPassword')?.value || '';
      const nextConfirm = $('resetConfirm')?.value || '';
      if (!idVal) { $('resetMessage').textContent = 'Please enter your email or username.'; return; }
      const users = read(USERS_KEY, []);
      const user = users.find(item =>
        item.email.toLowerCase() === idVal ||
        (item.username && item.username.toLowerCase() === idVal) ||
        (item.name && item.name.toLowerCase() === idVal)
      );
      if (!user) { $('resetMessage').textContent = 'No account found for that email or username in this browser.'; return; }
      if (nextPass.length < 6) { $('resetMessage').textContent = 'Password must be at least 6 characters.'; return; }
      if (nextPass !== nextConfirm) { $('resetMessage').textContent = 'Passwords do not match.'; return; }
      user.password = nextPass;
      write(USERS_KEY, users);
      hide('modalBackdrop');
      showInfoModal('Password Updated', 'Your password has been updated. You can now log in.');
      return;
    }
    if (modalMode === 'newMessage') {
      const targetName = $('newMsgTarget')?.value || '';
      if (!targetName) return;
      hide('modalBackdrop');
      openChatPage(targetName);
      return;
    }
    hide('modalBackdrop');
  });
  applySettings({ ...defaultSettings(), ...read(SETTINGS_KEY, {}) });

  // ---------- Friends page ----------
  let friendsTab = 'friends';
  let friendQuery = '';
  function defaultFriendsData() {
    return {
      friends: [
        { name: 'Ayesha Khan', status: 'Online now', online: true },
        { name: 'Ali Raza', status: 'Online now', online: true },
        { name: 'Fatima Noor', status: 'Active 5 min ago', online: false },
        { name: 'Usman Ahmed', status: 'Online now', online: true }
      ],
      requests: [
        { name: 'Bilal Hussain', status: 'Sent you a friend request', online: true },
        { name: 'Sana Malik', status: 'Sent you a friend request', online: false }
      ],
      blocked: [{ name: 'Unknown User', status: 'Blocked', online: false }],
      suggestions: [
        { name: 'Hassan Ali', status: 'From Pakistan Chat', online: true },
        { name: 'Mahnoor Fatima', status: 'From Global Chat', online: true },
        { name: 'Ahmed Sheikh', status: 'From Pakistan Chat', online: false },
        { name: 'Zainab Akhtar', status: 'From Global Chat', online: true }
      ]
    };
  }
  function getFriendsData() {
    const saved = read(FRIENDS_KEY, null);
    if (saved && saved.friends) return saved;
    const fresh = defaultFriendsData();
    write(FRIENDS_KEY, fresh);
    return fresh;
  }
  function saveFriendsData(data) { write(FRIENDS_KEY, data); }
  function avatarLetter(name) { return (name || 'A').trim().charAt(0).toUpperCase(); }
  function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
  function renderFriends() {
    const data = getFriendsData();
    const list = $('friendsList');
    $('friendsSearchWrap').classList.toggle('hidden', friendsTab !== 'add');
    document.querySelectorAll('[data-friends-tab]').forEach(b => b.classList.toggle('active', b.dataset.friendsTab === friendsTab));
    let items = [], actions = friendsTab;
    if (friendsTab === 'friends') items = data.friends;
    else if (friendsTab === 'requests') items = data.requests;
    else if (friendsTab === 'blocked') items = data.blocked;
    else { const q = friendQuery.trim().toLowerCase(); items = data.suggestions.filter(p => !q || p.name.toLowerCase().includes(q)); }
    const mySettings = { ...defaultSettings(), ...read(SETTINGS_KEY, {}) };
    if (friendsTab === 'add' && !mySettings.canAdd) { list.innerHTML = '<div class="empty-state">Users Can Add You is turned off. To allow friend requests, enable it in Settings.</div>'; return; }
    if (!items.length) {
      const emptyText = friendsTab === 'friends' ? 'No friends yet. Add people from the Add tab.' : friendsTab === 'requests' ? 'No friend requests.' : friendsTab === 'blocked' ? 'No blocked users.' : 'No people found. Try another name.';
      list.innerHTML = '<div class="empty-state">' + emptyText + '</div>';
      return;
    }
    list.innerHTML = items.map((person, i) => {
      let btns = '';
      if (actions === 'friends') btns = '<button class="mini-btn primary" data-action="chat" data-index="' + i + '" type="button">Chat</button><button class="mini-btn gray" data-action="unfriend" data-index="' + i + '" type="button">Unfriend</button><button class="mini-btn red" data-action="block" data-index="' + i + '" type="button">Block</button>';
      if (actions === 'requests') btns = '<button class="mini-btn primary" data-action="accept" data-index="' + i + '" type="button">Accept</button><button class="mini-btn gray" data-action="decline" data-index="' + i + '" type="button">Decline</button>';
      if (actions === 'blocked') btns = '<button class="mini-btn primary" data-action="unblock" data-index="' + i + '" type="button">Unblock</button>';
      if (actions === 'add') btns = '<button class="mini-btn primary" data-action="add" data-index="' + i + '" type="button">Add Friend</button>';
      return '<div class="person-card"><span class="person-avatar ' + (person.online ? 'online' : '') + '">' + escapeHtml(avatarLetter(person.name)) + '</span><div class="person-info"><strong>' + escapeHtml(person.name) + '</strong><small>' + escapeHtml(person.status) + '</small></div><div class="person-actions">' + btns + '</div></div>';
    }).join('');

    function askConfirm(title, msg, okText, isDanger, onOk) {
      $('confirmTitle').textContent = title;
      $('confirmMsg').textContent = msg;
      const okBtn = $('confirmOk');
      okBtn.textContent = okText || 'Okay';
      okBtn.classList.toggle('danger', !!isDanger);
      show('confirmBackdrop');
      const close = () => hide('confirmBackdrop');
      $('confirmCancel').onclick = close;
      $('confirmBackdrop').onclick = (e) => { if (e.target.id === 'confirmBackdrop') close(); };
      okBtn.onclick = () => { close(); onOk(); };
    }
    function doFriendAction(action, idx) {
      const data2 = getFriendsData();
      if (friendsTab === 'friends') {
        const person = data2.friends[idx]; if (!person) return;
        if (action === 'chat') { openChatPage(person.name); return; }
        if (action === 'unfriend') data2.friends.splice(idx, 1);
        if (action === 'block') { data2.friends.splice(idx, 1); data2.blocked.push({ ...person, status: 'Blocked', online: false }); }
      } else if (friendsTab === 'requests') {
        const person = data2.requests[idx]; if (!person) return;
        if (action === 'accept') { data2.requests.splice(idx, 1); data2.friends.push({ ...person, status: 'Online now', online: true }); }
        if (action === 'decline') data2.requests.splice(idx, 1);
      } else if (friendsTab === 'blocked') {
        const person = data2.blocked[idx]; if (!person) return;
        if (action === 'unblock') data2.blocked.splice(idx, 1);
      } else if (friendsTab === 'add') {
        const q = friendQuery.trim().toLowerCase();
        const visible = data2.suggestions.filter(p => !q || p.name.toLowerCase().includes(q));
        const person = visible[idx]; if (!person) return;
        data2.suggestions = data2.suggestions.filter(p => p.name !== person.name);
        if (!data2.friends.some(p => p.name === person.name)) data2.friends.push({ ...person, status: 'Online now', online: true });
      }
      saveFriendsData(data2);
      renderFriends();
    }
    list.querySelectorAll('[data-action]').forEach(btn => btn.addEventListener('click', () => {
      const data2 = getFriendsData();
      const action = btn.dataset.action;
      const idx = Number(btn.dataset.index);
      let person = null;
      if (friendsTab === 'friends') person = data2.friends[idx];
      else if (friendsTab === 'requests') person = data2.requests[idx];
      else if (friendsTab === 'blocked') person = data2.blocked[idx];
      else if (friendsTab === 'add') { const q = friendQuery.trim().toLowerCase(); person = data2.suggestions.filter(p => !q || p.name.toLowerCase().includes(q))[idx]; }
      if (!person) return;
      if (action === 'chat') {
        const st = { ...defaultSettings(), ...read(SETTINGS_KEY, {}) };
        if (!st.pms) { showInfoModal('PMs Turned Off', 'PMs / DMs are turned off. Please enable PMs in Settings to start a chat.'); return; }
        openChatPage(person.name);
        return;
      }
      const map = {
        add: ['Add Friend?', 'Do you want to add ' + person.name + ' to your friends?', 'Okay', false],
        accept: ['Accept Request?', 'Do you want to accept the friend request from ' + person.name + '?', 'Okay', false],
        decline: ['Decline Request?', 'Do you want to decline the friend request from ' + person.name + '?', 'Okay', false],
        unfriend: ['Remove Friend?', 'Do you want to remove ' + person.name + ' from your friends?', 'Okay', true],
        block: ['Block User?', 'Do you want to block ' + person.name + '? This user will no longer be able to message you.', 'Okay', true],
        unblock: ['Unblock User?', 'Do you want to unblock ' + person.name + '?', 'Okay', false]
      };
      const c = map[action];
      if (!c) return;
      askConfirm(c[0], c[1], c[2], c[3], () => doFriendAction(action, idx));
    }));
  }
  function openFriendsPage() { hideAllScreens(); show('friendsScreen'); renderFriends(); }

  // ---------- Shared Chat Helpers (Tap Time/3-Dots, IG Reaction Picker, Reply, Emojis) ----------
  const MULTI_REACT_EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '👏', '🎉', '😍', '🤔', '💯'];
  const COMPOSER_EMOJIS = ['😀', '😂', '😍', '🔥', '👍', '❤️', '🙌', '🥳', '😎', '🤔', '👏', '💯', '🎉', '✨', '🇵🇰', '👋'];
  function makeMsgId() { return 'm_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7); }
  function normalizeMessageList(list) {
    let changed = false;
    const out = (list || []).map((m, i) => {
      if (!m.id || !m.reactions) changed = true;
      return {
        ...m,
        id: m.id || ('seed_' + i + '_' + (m.time || '').replace(/\W/g, '')),
        reactions: m.reactions && typeof m.reactions === 'object' ? m.reactions : {}
      };
    });
    return { list: out, changed };
  }
  function formatReplySnippet(text, maxLen = 64) {
    const cleaned = String(text || '').trim().replace(/\s+/g, ' ');
    if (cleaned.length <= maxLen) return cleaned;
    return cleaned.slice(0, Math.max(0, maxLen - 1)).trimEnd() + '…';
  }
  function toggleMessageReaction(reactions, emoji, actorKey) {
    const next = { ...(reactions || {}) };
    const existing = Array.isArray(next[emoji]) ? [...next[emoji]] : [];
    const idx = existing.indexOf(actorKey);
    if (idx >= 0) {
      existing.splice(idx, 1);
    } else {
      existing.push(actorKey);
    }
    if (existing.length === 0) delete next[emoji];
    else next[emoji] = existing;
    return next;
  }
  function renderEmojiTray(trayEl, inputEl) {
    if (!trayEl || !inputEl) return;
    trayEl.innerHTML = COMPOSER_EMOJIS.map(em => '<button type="button" data-insert-emoji="' + em + '">' + em + '</button>').join('');
    trayEl.querySelectorAll('[data-insert-emoji]').forEach(btn => btn.addEventListener('click', () => {
      inputEl.value += btn.dataset.insertEmoji;
      inputEl.focus();
      trayEl.classList.add('hidden');
    }));
  }
  function renderReactionsHtml(reactions, msgId, meKey, scope) {
    const entries = Object.entries(reactions || {}).filter(([, arr]) => Array.isArray(arr) && arr.length > 0);
    if (!entries.length) return '';
    return '<div class="msg-reactions">' + entries.map(([emoji, arr]) => {
      const mine = arr.includes(meKey);
      return '<button type="button" class="react-pill' + (mine ? ' mine' : '') + '" data-chat-scope="' + scope + '" data-react-id="' + escapeHtml(msgId) + '" data-react-emoji="' + escapeHtml(emoji) + '"><span>' + escapeHtml(emoji) + '</span><span>' + arr.length + '</span></button>';
    }).join('') + '</div>';
  }
  function renderIgActionBarHtml(m, meKey, scope) {
    if (m.deleted) return '';
    const key = scope + '_' + m.id;
    const active = activeMsgKey === key;
    const pickerOpen = active && emojiPickerKey === key;
    const reactSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M8 14s1.5 2 4 2 4-2 4-2"/><line x1="9" y1="9" x2="9.01" y2="9"/><line x1="15" y1="9" x2="15.01" y2="9"/></svg>';
    const replySvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 17 4 12 9 7"/><path d="M20 18v-2a4 4 0 0 0-4-4H4"/></svg>';
    const emojiButtons = MULTI_REACT_EMOJIS.map(em => {
      const arr = (m.reactions && m.reactions[em]) || [];
      const mine = Array.isArray(arr) && arr.includes(meKey);
      return '<button type="button" class="ig-emoji-opt' + (mine ? ' mine' : '') + '" data-chat-scope="' + scope + '" data-react-id="' + escapeHtml(m.id) + '" data-react-emoji="' + em + '" aria-label="React ' + em + '">' + em + '</button>';
    }).join('');
    return '<div class="ig-action-bar' + (active ? '' : ' hidden') + '" data-ig-bar="' + escapeHtml(key) + '">' +
      '<button type="button" class="ig-icon-btn' + (pickerOpen ? ' active' : '') + '" data-open-react-picker="' + escapeHtml(key) + '" aria-label="Choose reaction" title="React">' + reactSvg + '</button>' +
      '<span class="ig-divider"></span>' +
      '<button type="button" class="ig-icon-btn" data-reply-msg="' + escapeHtml(m.id) + '" aria-label="Reply to message" title="Reply">' + replySvg + '</button>' +
    '</div>' +
    '<div class="ig-emoji-picker' + (pickerOpen ? '' : ' hidden') + '" data-emoji-picker="' + escapeHtml(key) + '">' + emojiButtons + '</div>';
  }
  function renderMessageMenuHtml(m, isMe, senderName, scope) {
    if (m.deleted) return '';
    const key = scope + '_' + m.id;
    const open = openMenuKey === key;
    const copySvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>';
    const reportSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>';
    const trashSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
    const actionItem = isMe
      ? '<button type="button" class="msg-menu-item danger" data-delete-msg="' + escapeHtml(m.id) + '">' + trashSvg + '<span>Delete</span></button>'
      : '<button type="button" class="msg-menu-item" data-report-msg="1" data-report-sender="' + escapeHtml(senderName) + '" data-report-text="' + escapeHtml(m.text) + '">' + reportSvg + '<span>Report</span></button>';
    return '<div class="msg-menu-popover' + (open ? '' : ' hidden') + '" data-menu-for="' + escapeHtml(key) + '">' +
      '<button type="button" class="msg-menu-item" data-copy-msg="' + escapeHtml(m.text) + '">' + copySvg + '<span>Copy message</span></button>' +
      actionItem +
    '</div>';
  }
  function renderBubbleRowHtml(m, isMe, senderName, roleBadge, meKey, scope) {
    const moreSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="12" cy="19" r="1.8"/></svg>';
    const deletedSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="4.93" y1="4.93" x2="19.07" y2="19.07"/></svg>';
    const avatarClass = scope === 'group' ? 'msg-avatar' : 'msg-avatar online';
    const key = scope + '_' + m.id;
    const isMenuOpen = openMenuKey === key;
    const showTapMeta = activeMsgKey === key || isMenuOpen;

    if (m.deleted) {
      return '<div class="msg-row ' + (isMe ? 'me' : 'them') + '" data-msg-id="' + escapeHtml(m.id) + '">' +
        (!isMe ? '<span class="' + avatarClass + '">' + escapeHtml(avatarLetter(senderName)) + '</span>' : '') +
        '<div class="msg-col">' +
          (!isMe && roleBadge !== undefined ? '<div class="msg-sender"><span>' + escapeHtml(senderName) + '</span>' + roleBadge + '</div>' : '') +
          '<div class="bubble deleted"><span class="deleted-msg">' + deletedSvg + '<span>This message was deleted</span></span></div>' +
        '</div>' +
      '</div>';
    }
    const quote = m.replyTo
      ? '<div class="bubble-quote"><strong>' + escapeHtml(m.replyTo.sender) + '</strong><span>' + escapeHtml(formatReplySnippet(m.replyTo.text, 64)) + '</span></div>'
      : '';
    return '<div class="msg-row ' + (isMe ? 'me' : 'them') + '" data-msg-id="' + escapeHtml(m.id) + '">' +
      (!isMe ? '<span class="' + avatarClass + '">' + escapeHtml(avatarLetter(senderName)) + '</span>' : '') +
      '<div class="msg-col">' +
        (!isMe && roleBadge !== undefined ? '<div class="msg-sender"><span>' + escapeHtml(senderName) + '</span>' + roleBadge + '</div>' : '') +
        '<div class="bubble-wrap">' +
          '<div class="bubble ' + (isMe ? 'me' : 'them') + '" data-tap-msg="' + escapeHtml(m.id) + '">' + quote + '<div>' + escapeHtml(m.text) + '</div></div>' +
        '</div>' +
        '<div class="msg-tap-meta' + (showTapMeta ? '' : ' hidden') + '" data-tap-meta="' + escapeHtml(key) + '">' +
          '<span class="msg-tap-time">' + escapeHtml(m.time) + '</span>' +
          '<button type="button" class="msg-more-btn' + (isMenuOpen ? ' open' : '') + '" data-more-msg="' + escapeHtml(m.id) + '" aria-label="Message options">' + moreSvg + '</button>' +
        '</div>' +
        renderReactionsHtml(m.reactions, m.id, meKey, scope) +
        renderIgActionBarHtml(m, meKey, scope) +
        renderMessageMenuHtml(m, isMe, senderName, scope) +
      '</div>' +
    '</div>';
  }

  // ---------- Inbox: real PMs / DMs ----------
  let currentChatName = '';
  let pmReplyTarget = null;
  let pmTypingTimer = null;
  let activeMsgKey = '';
  let emojiPickerKey = '';
  let openMenuKey = '';
  function timeNow() { const d = new Date(); let h = d.getHours(), m = String(d.getMinutes()).padStart(2, '0'); const ap = h >= 12 ? 'PM' : 'AM'; h = h % 12 || 12; return h + ':' + m + ' ' + ap; }
  function defaultInbox() {
    return [
      { name: 'Ayesha Khan', unread: 2, messages: [{ id: 'pm_1', from: 'them', text: 'Hey! Are you online?', time: '10:24 AM', reactions: { '👋': ['Ayesha Khan'] } }, { id: 'pm_2', from: 'them', text: 'I saw you in Aqofy. Let us talk sometime.', time: '10:25 AM', reactions: {} }] },
      { name: 'Bilal Hussain', unread: 1, messages: [{ id: 'pm_3', from: 'them', text: 'Hi, can we chat? I sent you a friend request too.', time: 'Yesterday', reactions: {} }] },
      { name: 'Sana Malik', unread: 0, messages: [{ id: 'pm_4', from: 'them', text: 'Hello! How are you doing?', time: 'Yesterday', reactions: {} }, { id: 'pm_5', from: 'me', text: 'I am good, thanks! How about you?', time: 'Yesterday', reactions: { '👍': ['Sana Malik'] } }, { id: 'pm_6', from: 'them', text: 'Doing great. Talk later!', time: 'Yesterday', reactions: {} }] }
    ];
  }
  function getInbox() { const saved = read(INBOX_KEY, null); if (saved && Array.isArray(saved)) return saved; const fresh = defaultInbox(); write(INBOX_KEY, fresh); return fresh; }
  function saveInbox(d) { write(INBOX_KEY, d); }
  function getConversation(name) {
    const inbox = getInbox();
    let c = inbox.find(x => x.name === name);
    if (!c) { c = { name, unread: 0, messages: [] }; inbox.push(c); saveInbox(inbox); }
    const norm = normalizeMessageList(c.messages);
    if (norm.changed) { c.messages = norm.list; saveInbox(inbox); }
    return c;
  }
  function receivePM(name, text, replyTo) {
    const st = getSettings();
    if (!st.pms) return;
    const inbox = getInbox();
    let c = inbox.find(x => x.name === name);
    if (!c) { c = { name, unread: 0, messages: [] }; inbox.push(c); }
    const msg = { id: makeMsgId(), from: 'them', text, time: timeNow(), reactions: {} };
    if (replyTo) msg.replyTo = replyTo;
    c.messages.push(msg);
    if (currentChatName !== name) {
      c.unread = (c.unread || 0) + 1;
      addNotification({ kind: 'pm', title: 'New message from ' + name, body: formatReplySnippet(text, 70), screen: 'chat', target: name });
    }
    saveInbox(inbox);
    updateInboxBadge();
    playChatSound('receive');
    if (currentChatName === name) {
      hide('pmTypingRow');
      renderChat({ scrollBottom: true });
    } else if (!$('inboxScreen').classList.contains('hidden')) {
      renderInboxList();
    }
  }
  function updateInboxBadge() {
    const total = getInbox().reduce((n, c) => n + (c.unread || 0), 0);
    if ($('inboxBadge')) {
      $('inboxBadge').textContent = total;
      $('inboxBadge').style.display = total ? 'grid' : 'none';
    }
  }
  function renderInboxList() {
    const st = getSettings();
    const list = $('inboxList');
    if (!st.pms) { list.innerHTML = '<div class="empty-state">PMs / DMs are turned off. To receive and open private messages, enable PMs in Settings.</div>'; return; }
    const chats = getInbox().filter(c => c.messages.length > 0).sort((a, b) => (b.unread || 0) - (a.unread || 0));
    if (!chats.length) { list.innerHTML = '<div class="empty-state">No private messages yet. When someone sends you a PM / DM, it will appear here.</div>'; return; }
    list.innerHTML = chats.map((c, i) => {
      const last = c.messages[c.messages.length - 1];
      const data = getFriendsData();
      const person = data.friends.find(p => p.name === c.name) || { online: true };
      const preview = last.deleted ? 'This message was deleted' : ((last.from === 'me' ? 'You: ' : '') + last.text);
      return '<button class="inbox-card" data-inbox="' + i + '" type="button"><span class="person-avatar ' + (person.online ? 'online' : '') + '">' + escapeHtml(avatarLetter(c.name)) + '</span><span class="inbox-info"><strong>' + escapeHtml(c.name) + '</strong><small>' + escapeHtml(preview) + '</small></span><span class="inbox-meta"><small>' + escapeHtml(last.time) + '</small>' + (c.unread ? '<span class="unread-dot">' + c.unread + '</span>' : '') + '</span></button>';
    }).join('');
    list.querySelectorAll('[data-inbox]').forEach(btn => btn.addEventListener('click', () => {
      const c = chats[Number(btn.dataset.inbox)];
      if (c) openChatPage(c.name);
    }));
  }
  function openInboxPage() { hideAllScreens(); show('inboxScreen'); updateInboxBadge(); renderInboxList(); }
  $('newMessageBtn').addEventListener('click', () => {
    const data = getFriendsData();
    if (!data.friends.length) { showInfoModal('No Friends Yet', 'Add friends from the Friends page to start a private message.'); return; }
    const opts = data.friends.map(p => '<option value="' + escapeHtml(p.name) + '">' + escapeHtml(p.name) + '</option>').join('');
    openModal('New Message', '<p>Choose a friend to message:</p><div class="field"><label for="newMsgTarget">Friend</label><select id="newMsgTarget">' + opts + '</select></div>', { mode: 'newMessage', saveText: 'Start Chat' });
  });

  // ---------- PM & Group Message Actions (Tap Time/3-Dots, Multi-Emoji Picker, Reply) ----------
  function setPmReply(target) {
    pmReplyTarget = target;
    if (!target) { hide('pmReplyBar'); return; }
    $('pmReplySender').textContent = 'Replying to ' + target.sender;
    $('pmReplyText').textContent = formatReplySnippet(target.text, 72);
    show('pmReplyBar');
    $('chatInput').focus();
  }
  $('pmReplyCancel').addEventListener('click', () => setPmReply(null));
  renderEmojiTray($('pmEmojiTray'), $('chatInput'));
  $('pmEmojiBtn').addEventListener('click', () => $('pmEmojiTray').classList.toggle('hidden'));

  function syncBubbleControls(box) {
    box.querySelectorAll('[data-tap-meta]').forEach(el => {
      const k = el.dataset.tapMeta;
      el.classList.toggle('hidden', k !== activeMsgKey && k !== openMenuKey);
    });
    box.querySelectorAll('[data-ig-bar]').forEach(el => {
      el.classList.toggle('hidden', el.dataset.igBar !== activeMsgKey);
    });
    box.querySelectorAll('[data-open-react-picker]').forEach(btn => {
      const k = btn.dataset.openReactPicker;
      btn.classList.toggle('active', Boolean(activeMsgKey && activeMsgKey === k && emojiPickerKey === k));
    });
    box.querySelectorAll('[data-emoji-picker]').forEach(el => {
      const k = el.dataset.emojiPicker;
      el.classList.toggle('hidden', !(activeMsgKey === k && emojiPickerKey === k));
    });
    box.querySelectorAll('[data-menu-for]').forEach(el => {
      el.classList.toggle('hidden', el.dataset.menuFor !== openMenuKey);
    });
    box.querySelectorAll('[data-more-msg]').forEach(btn => {
      const rowScope = btn.closest('.msg-row')?.querySelector('[data-menu-for]')?.dataset.menuFor || '';
      btn.classList.toggle('open', Boolean(openMenuKey && rowScope === openMenuKey));
    });
  }

  function bindMessageActions(box, scope) {
    box.querySelectorAll('[data-tap-msg]').forEach(bubble => bubble.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = scope + '_' + bubble.dataset.tapMsg;
      openMenuKey = '';
      emojiPickerKey = '';
      activeMsgKey = (activeMsgKey === key) ? '' : key;
      syncBubbleControls(box);
      if (activeMsgKey === key) {
        const bar = box.querySelector('[data-ig-bar="' + key + '"]');
        if (bar && bar.scrollIntoView) bar.scrollIntoView({ block: 'nearest' });
      }
    }));
    box.querySelectorAll('[data-open-react-picker]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = btn.dataset.openReactPicker;
      openMenuKey = '';
      activeMsgKey = key;
      emojiPickerKey = (emojiPickerKey === key) ? '' : key;
      syncBubbleControls(box);
      if (emojiPickerKey === key) {
        const picker = box.querySelector('[data-emoji-picker="' + key + '"]');
        if (picker && picker.scrollIntoView) picker.scrollIntoView({ block: 'nearest' });
      }
    }));
    box.querySelectorAll('[data-more-msg]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const key = scope + '_' + btn.dataset.moreMsg;
      activeMsgKey = '';
      emojiPickerKey = '';
      openMenuKey = (openMenuKey === key) ? '' : key;
      syncBubbleControls(box);
      if (openMenuKey === key) {
        const menu = box.querySelector('[data-menu-for="' + key + '"]');
        if (menu && menu.scrollIntoView) menu.scrollIntoView({ block: 'nearest' });
      }
    }));
    box.querySelectorAll('[data-react-id]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const msgId = btn.dataset.reactId;
      const emoji = btn.dataset.reactEmoji;
      const meKey = getProfile().name || 'You';
      if (scope === 'pm') {
        const inbox = getInbox();
        const c = inbox.find(x => x.name === currentChatName);
        const msg = c && c.messages.find(m => m.id === msgId);
        if (!msg || msg.deleted) return;
        msg.reactions = toggleMessageReaction(msg.reactions, emoji, meKey);
        saveInbox(inbox);
        activeMsgKey = '';
        emojiPickerKey = '';
        openMenuKey = '';
        playChatSound('react');
        renderChat({ scrollBottom: false });
      } else {
        const chats = getGroupChats();
        const list = chats[currentGroupName] || [];
        const msg = list.find(m => m.id === msgId);
        if (!msg || msg.deleted) return;
        msg.reactions = toggleMessageReaction(msg.reactions, emoji, meKey);
        saveGroupChats(chats);
        activeMsgKey = '';
        emojiPickerKey = '';
        openMenuKey = '';
        playChatSound('react');
        renderGroupChat({ scrollBottom: false });
      }
    }));
    box.querySelectorAll('[data-reply-msg]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const msgId = btn.dataset.replyMsg;
      activeMsgKey = '';
      emojiPickerKey = '';
      openMenuKey = '';
      syncBubbleControls(box);
      if (scope === 'pm') {
        const c = getConversation(currentChatName);
        const msg = c.messages.find(m => m.id === msgId);
        if (!msg || msg.deleted) return;
        setPmReply({ id: msg.id, sender: msg.from === 'me' ? 'You' : currentChatName, text: msg.text });
      } else {
        const list = getGroupMessages(currentGroupName);
        const msg = list.find(m => m.id === msgId);
        if (!msg || msg.deleted) return;
        setGroupReply({ id: msg.id, sender: msg.from === 'me' ? 'You' : msg.sender, text: msg.text });
      }
    }));
    box.querySelectorAll('[data-copy-msg]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const txt = btn.dataset.copyMsg || '';
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).catch(() => {});
      openMenuKey = '';
      syncBubbleControls(box);
      showToast('Message copied');
    }));
    box.querySelectorAll('[data-delete-msg]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const msgId = btn.dataset.deleteMsg;
      activeMsgKey = '';
      emojiPickerKey = '';
      openMenuKey = '';
      if (scope === 'pm') {
        const inbox = getInbox();
        const c = inbox.find(x => x.name === currentChatName);
        const msg = c && c.messages.find(m => m.id === msgId);
        if (!msg || msg.from !== 'me') return;
        msg.deleted = true;
        msg.text = '';
        msg.reactions = {};
        delete msg.replyTo;
        saveInbox(inbox);
        renderChat({ scrollBottom: false });
      } else {
        const chats = getGroupChats();
        const list = chats[currentGroupName] || [];
        const msg = list.find(m => m.id === msgId);
        if (!msg || msg.from !== 'me') return;
        msg.deleted = true;
        msg.text = '';
        msg.reactions = {};
        delete msg.replyTo;
        saveGroupChats(chats);
        renderGroupChat({ scrollBottom: false });
      }
      showToast('Message deleted');
    }));
    box.querySelectorAll('[data-report-msg]').forEach(btn => btn.addEventListener('click', (e) => {
      e.stopPropagation();
      activeMsgKey = '';
      emojiPickerKey = '';
      openMenuKey = '';
      const who = btn.dataset.reportSender || '';
      const snippet = btn.dataset.reportText || '';
      openSupportPage(who, 'Abusive / Spam Message', 'Reported message from ' + who + ': "' + formatReplySnippet(snippet, 90) + '"');
    }));
  }

  document.addEventListener('click', (e) => {
    if (!activeMsgKey && !emojiPickerKey && !openMenuKey) return;
    if (e.target.closest('.bubble') || e.target.closest('.msg-tap-meta') || e.target.closest('.ig-action-bar') || e.target.closest('.ig-emoji-picker') || e.target.closest('.msg-more-btn') || e.target.closest('.msg-menu-popover')) return;
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    if (!$('chatScreen').classList.contains('hidden')) syncBubbleControls($('chatBox'));
    if (!$('groupChatScreen').classList.contains('hidden')) syncBubbleControls($('groupChatBox'));
  });

  function renderChat(opts = {}) {
    const scrollBottom = opts.scrollBottom !== false;
    const c = getConversation(currentChatName);
    $('chatTitle').textContent = currentChatName;
    const friend = getFriendsData().friends.find(p => p.name === currentChatName);
    $('chatStatus').innerHTML = (friend && !friend.online)
      ? '<span>Recently active</span>'
      : '<span class="dot"></span><span>Active now</span>';
    const box = $('chatBox');
    const prevScroll = box.scrollTop;
    if (!c.messages.length) {
      box.innerHTML = '<div class="empty-state">No messages yet. Say hi to ' + escapeHtml(currentChatName) + '.</div>';
      return;
    }
    const meKey = getProfile().name || 'You';
    box.innerHTML = c.messages.map(m => {
      const isMe = m.from === 'me';
      const senderName = isMe ? 'You' : currentChatName;
      return renderBubbleRowHtml(m, isMe, senderName, undefined, meKey, 'pm');
    }).join('');
    bindMessageActions(box, 'pm');
    box.scrollTop = scrollBottom ? box.scrollHeight : prevScroll;
  }
  function openChatPage(name) {
    const st = getSettings();
    if (!st.pms) { showInfoModal('PMs Turned Off', 'PMs / DMs are turned off. Please enable PMs in Settings to start a chat.'); return; }
    currentChatName = name;
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    setPmReply(null);
    $('pmEmojiTray').classList.add('hidden');
    hide('pmTypingRow');
    const inbox = getInbox();
    const c = inbox.find(x => x.name === name);
    if (c) { c.unread = 0; saveInbox(inbox); }
    hideAllScreens();
    show('chatScreen');
    updateInboxBadge();
    updateSoundButtons();
    renderChat({ scrollBottom: true });
    $('chatInput').focus();
  }
  $('chatBack').addEventListener('click', () => {
    clearTimeout(pmTypingTimer);
    hide('pmTypingRow');
    currentChatName = '';
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    setPmReply(null);
    hide('chatScreen');
    show('inboxScreen');
    renderInboxList();
  });
  $('chatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text || !currentChatName) return;
    const inbox = getInbox();
    let c = inbox.find(x => x.name === currentChatName);
    if (!c) { c = { name: currentChatName, unread: 0, messages: [] }; inbox.push(c); }
    const msg = { id: makeMsgId(), from: 'me', text, time: timeNow(), reactions: {} };
    if (pmReplyTarget) msg.replyTo = { ...pmReplyTarget };
    c.messages.push(msg);
    saveInbox(inbox);
    $('chatInput').value = '';
    $('pmEmojiTray').classList.add('hidden');
    setPmReply(null);
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    playChatSound('send');
    renderChat({ scrollBottom: true });
    const name = currentChatName;
    const lower = text.toLowerCase();
    const replyText = lower.includes('hi') || lower.includes('hello') || lower.includes('salam')
      ? 'Walaikum Assalam! Glad to see you on Aqofy.'
      : lower.includes('how are')
      ? 'Doing great! Loving the new Aqofy chat.'
      : ['Nice! Tell me more.', 'Haha, really? 😄', 'I agree with you!', 'Let us catch up in Pakistan Chat too.', 'Sounds awesome!'][Math.floor(Math.random() * 5)];
    clearTimeout(pmTypingTimer);
    pmTypingTimer = setTimeout(() => {
      if (currentChatName === name) {
        $('pmTypingName').textContent = name + ' is typing';
        show('pmTypingRow');
        $('chatBox').scrollTop = $('chatBox').scrollHeight;
      }
      pmTypingTimer = setTimeout(() => {
        if (currentChatName) {
          const liveMsg = (getInbox().find(x => x.name === name)?.messages || []).find(m => m.id === msg.id);
          const replyRef = (liveMsg && !liveMsg.deleted && Math.random() > 0.55)
            ? { id: msg.id, sender: 'You', text: msg.text }
            : null;
          receivePM(name, replyText, replyRef);
        }
      }, 1100);
    }, 650);
  });

  // ---------- Group Chat Rooms & Members List ----------
  let currentGroupName = 'Pakistan Chat';
  let groupReplyTarget = null;
  let groupTypingTimer = null;

  const GROUP_MEMBERS = {
    'Pakistan Chat': [
      { name: 'Hamza Tariq', role: 'Admin', status: 'Lahore • Active now', online: true },
      { name: 'Ayesha Khan', role: 'Mod', status: 'Karachi • Active now', online: true },
      { name: 'Ali Raza', role: 'VIP', status: 'Islamabad • Active now', online: true },
      { name: 'Bilal Hussain', role: 'Member', status: 'Multan • Active now', online: true },
      { name: 'Sana Malik', role: 'Member', status: 'Rawalpindi • Active now', online: true },
      { name: 'Hassan Ali', role: 'Member', status: 'Peshawar • Active 3m ago', online: true },
      { name: 'Fatima Noor', role: 'Member', status: 'Faisalabad • Away', online: false },
      { name: 'Ahmed Sheikh', role: 'Member', status: 'Quetta • Offline', online: false }
    ],
    'Global Chat': [
      { name: 'Elena Vance', role: 'Admin', status: 'London • Active now', online: true },
      { name: 'Mahnoor Fatima', role: 'Mod', status: 'Dubai • Active now', online: true },
      { name: 'Zainab Akhtar', role: 'VIP', status: 'Toronto • Active now', online: true },
      { name: 'Usman Ahmed', role: 'Member', status: 'Riyadh • Active now', online: true },
      { name: 'Kenji Sato', role: 'Member', status: 'Tokyo • Active now', online: true },
      { name: 'Liam Brooks', role: 'Member', status: 'New York • Active 2m ago', online: true },
      { name: 'Amina Yusuf', role: 'Member', status: 'Istanbul • Away', online: false }
    ]
  };
  function defaultGroupChats() {
    return {
      'Pakistan Chat': [
        { id: 'pk_1', from: 'them', sender: 'Hamza Tariq', role: 'Admin', text: 'Assalam-o-Alaikum everyone! Welcome to Pakistan Chat.', time: '10:15 AM', reactions: { '❤️': ['Ayesha Khan', 'Ali Raza'], '👍': ['Bilal Hussain'] } },
        { id: 'pk_2', from: 'them', sender: 'Ayesha Khan', role: 'Mod', text: 'Anyone up for evening chai & coding talk today?', time: '10:18 AM', reactions: { '🔥': ['Hamza Tariq'] } },
        { id: 'pk_3', from: 'them', sender: 'Ali Raza', role: 'VIP', text: 'Kaise hain sab log? How is everyone doing today?', time: '10:21 AM', reactions: {}, replyTo: { id: 'pk_1', sender: 'Hamza Tariq', text: 'Assalam-o-Alaikum everyone! Welcome to Pakistan Chat.' } }
      ],
      'Global Chat': [
        { id: 'gl_1', from: 'them', sender: 'Elena Vance', role: 'Admin', text: 'Welcome to Global Chat! Meet friends from around the world 🌍', time: '09:40 AM', reactions: { '❤️': ['Mahnoor Fatima', 'Kenji Sato'] } },
        { id: 'gl_2', from: 'them', sender: 'Kenji Sato', role: 'Member', text: 'Hello from Tokyo! Loving the vibe here.', time: '09:44 AM', reactions: { '👍': ['Elena Vance'] } },
        { id: 'gl_3', from: 'them', sender: 'Mahnoor Fatima', role: 'Mod', text: 'Hope everyone is having a great day! Where are you joining from?', time: '09:47 AM', reactions: {} }
      ]
    };
  }
  function getGroupChats() {
    const saved = read(GROUP_CHATS_KEY, null);
    if (saved && typeof saved === 'object' && Array.isArray(saved['Pakistan Chat'])) return saved;
    const fresh = defaultGroupChats();
    write(GROUP_CHATS_KEY, fresh);
    return fresh;
  }
  function saveGroupChats(data) { write(GROUP_CHATS_KEY, data); }
  function getGroupMessages(roomName) {
    const chats = getGroupChats();
    if (!Array.isArray(chats[roomName])) {
      const def = defaultGroupChats();
      chats[roomName] = def[roomName] || [];
      saveGroupChats(chats);
    }
    const norm = normalizeMessageList(chats[roomName]);
    if (norm.changed) { chats[roomName] = norm.list; saveGroupChats(chats); }
    return chats[roomName];
  }
  function setGroupReply(target) {
    groupReplyTarget = target;
    if (!target) { hide('groupReplyBar'); return; }
    $('groupReplySender').textContent = 'Replying to ' + target.sender;
    $('groupReplyText').textContent = formatReplySnippet(target.text, 72);
    show('groupReplyBar');
    $('groupChatInput').focus();
  }
  $('groupReplyCancel').addEventListener('click', () => setGroupReply(null));
  renderEmojiTray($('groupEmojiTray'), $('groupChatInput'));
  $('groupEmojiBtn').addEventListener('click', () => $('groupEmojiTray').classList.toggle('hidden'));

  function getGroupRoster(roomName) {
    const me = getProfile().name || 'You';
    const base = GROUP_MEMBERS[roomName] || GROUP_MEMBERS['Pakistan Chat'];
    return [{ name: me, role: 'You', status: 'Active now in ' + roomName, online: true, isSelf: true }, ...base];
  }
  function roleBadgeHtml(role) {
    if (!role || role === 'Member' || role === 'You') return '';
    const cls = role === 'Admin' ? 'role-admin' : role === 'Mod' ? 'role-mod' : 'role-vip';
    return '<span class="role-badge ' + cls + '">' + escapeHtml(role) + '</span>';
  }
  function renderGroupChat(opts = {}) {
    const scrollBottom = opts.scrollBottom !== false;
    const msgs = getGroupMessages(currentGroupName);
    const roster = getGroupRoster(currentGroupName);
    const onlineCount = currentGroupName === 'Pakistan Chat' ? onlineCounts.pakistan : onlineCounts.global;
    $('groupTitle').textContent = currentGroupName;
    $('groupSubtitle').textContent = formatCount(onlineCount) + ' online • ' + roster.length + ' active';
    $('groupMembersCount').textContent = String(roster.length);
    const box = $('groupChatBox');
    const prevScroll = box.scrollTop;
    if (!msgs.length) {
      box.innerHTML = '<div class="empty-state">No messages yet in ' + escapeHtml(currentGroupName) + '. Start the conversation!</div>';
      return;
    }
    const meKey = getProfile().name || 'You';
    box.innerHTML = msgs.map(m => {
      const isMe = m.from === 'me';
      const sender = isMe ? meKey : (m.sender || 'Member');
      return renderBubbleRowHtml(m, isMe, sender, roleBadgeHtml(m.role), meKey, 'group');
    }).join('');
    bindMessageActions(box, 'group');
    box.scrollTop = scrollBottom ? box.scrollHeight : prevScroll;
  }
  function openGroupChatPage(roomName) {
    currentGroupName = roomName || 'Pakistan Chat';
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    setGroupReply(null);
    $('groupEmojiTray').classList.add('hidden');
    hide('groupTypingRow');
    hideAllScreens();
    show('groupChatScreen');
    updateSoundButtons();
    renderGroupChat({ scrollBottom: true });
    $('groupChatInput').focus();
  }
  $('groupBack').addEventListener('click', () => {
    clearTimeout(groupTypingTimer);
    hide('groupTypingRow');
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    setGroupReply(null);
    showMainScreen('roomsScreen');
  });
  $('groupChatForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('groupChatInput').value.trim();
    if (!text) return;
    const room = currentGroupName;
    const chats = getGroupChats();
    if (!Array.isArray(chats[room])) chats[room] = [];
    const msg = { id: makeMsgId(), from: 'me', sender: getProfile().name || 'You', text, time: timeNow(), reactions: {} };
    if (groupReplyTarget) msg.replyTo = { ...groupReplyTarget };
    chats[room].push(msg);
    saveGroupChats(chats);
    $('groupChatInput').value = '';
    $('groupEmojiTray').classList.add('hidden');
    setGroupReply(null);
    activeMsgKey = '';
    emojiPickerKey = '';
    openMenuKey = '';
    playChatSound('send');
    renderGroupChat({ scrollBottom: true });

    const roster = (GROUP_MEMBERS[room] || GROUP_MEMBERS['Pakistan Chat']).filter(m => m.online);
    const responder = roster[Math.floor(Math.random() * roster.length)];
    if (!responder) return;
    clearTimeout(groupTypingTimer);
    groupTypingTimer = setTimeout(() => {
      if (!$('groupChatScreen').classList.contains('hidden') && currentGroupName === room) {
        $('groupTypingName').textContent = responder.name + ' is typing';
        show('groupTypingRow');
        $('groupChatBox').scrollTop = $('groupChatBox').scrollHeight;
      }
      groupTypingTimer = setTimeout(() => {
        const chats2 = getGroupChats();
        const liveMsg = (chats2[room] || []).find(m => m.id === msg.id);
        const pool = room === 'Pakistan Chat'
          ? ['Welcome to the room! Great to have you here.', 'Bilkul sahi kaha! 👍', 'Haha nice one! Keep the vibe going.', 'Glad you joined Pakistan Chat today!']
          : ['Great point! Hello from our global community 🌍', 'Awesome to see you here!', 'Totally agree with that!', 'Happy chatting everyone!'];
        const replyMsg = {
          id: makeMsgId(),
          from: 'them',
          sender: responder.name,
          role: responder.role,
          text: pool[Math.floor(Math.random() * pool.length)],
          time: timeNow(),
          reactions: {}
        };
        if (liveMsg && !liveMsg.deleted) {
          replyMsg.replyTo = { id: msg.id, sender: msg.sender, text: msg.text };
        }
        chats2[room] = [...(chats2[room] || []), replyMsg];
        saveGroupChats(chats2);
        hide('groupTypingRow');
        playChatSound('receive');
        if (!$('groupChatScreen').classList.contains('hidden') && currentGroupName === room) {
          renderGroupChat({ scrollBottom: true });
        }
      }, 1150);
    }, 700);
  });

  // Group Members Modal
  function renderGroupMembersList() {
    const query = ($('membersSearchInput').value || '').trim().toLowerCase();
    const roster = getGroupRoster(currentGroupName);
    const filtered = roster.filter(m => !query || m.name.toLowerCase().includes(query) || m.role.toLowerCase().includes(query));
    const onlineCnt = roster.filter(m => m.online).length;
    $('membersModalTitle').textContent = currentGroupName + ' Members';
    $('membersModalSub').textContent = onlineCnt + ' online • ' + roster.length + ' listed';
    const friendsData = getFriendsData();
    if (!filtered.length) {
      $('membersModalList').innerHTML = '<div class="empty-state">No matching members found.</div>';
      return;
    }
    $('membersModalList').innerHTML = filtered.map(m => {
      const isFriend = friendsData.friends.some(f => f.name === m.name);
      const btns = m.isSelf
        ? '<span class="chip" style="padding:5px 10px;font-size:12px">You</span>'
        : '<button type="button" class="mini-btn primary" data-member-pm="' + escapeHtml(m.name) + '">PM</button>' +
          (isFriend ? '' : '<button type="button" class="mini-btn gray" data-member-add="' + escapeHtml(m.name) + '">Add</button>') +
          '<button type="button" class="mini-btn red" data-member-report="' + escapeHtml(m.name) + '">Report</button>';
      return '<div class="member-row"><span class="person-avatar ' + (m.online ? 'online' : '') + '" style="width:40px;height:40px;font-size:16px">' + escapeHtml(avatarLetter(m.name)) + '</span><div class="member-info"><strong><span>' + escapeHtml(m.name) + '</span>' + roleBadgeHtml(m.role) + '</strong><small>' + escapeHtml(m.status) + '</small></div><div class="member-actions">' + btns + '</div></div>';
    }).join('');
    $('membersModalList').querySelectorAll('[data-member-pm]').forEach(btn => btn.addEventListener('click', () => {
      hide('groupMembersBackdrop');
      openChatPage(btn.dataset.memberPm);
    }));
    $('membersModalList').querySelectorAll('[data-member-add]').forEach(btn => btn.addEventListener('click', () => {
      const targetName = btn.dataset.memberAdd;
      const fd = getFriendsData();
      if (!fd.friends.some(f => f.name === targetName)) {
        fd.friends.push({ name: targetName, status: 'Added from ' + currentGroupName, online: true });
        fd.suggestions = fd.suggestions.filter(s => s.name !== targetName);
        saveFriendsData(fd);
      }
      showToast('Added ' + targetName + ' to Friends');
      renderGroupMembersList();
    }));
    $('membersModalList').querySelectorAll('[data-member-report]').forEach(btn => btn.addEventListener('click', () => {
      const targetName = btn.dataset.memberReport;
      hide('groupMembersBackdrop');
      openSupportPage(targetName + ' (' + currentGroupName + ')', 'Report User', '');
    }));
  }
  $('groupMembersBtn').addEventListener('click', () => {
    $('membersSearchInput').value = '';
    renderGroupMembersList();
    show('groupMembersBackdrop');
  });
  $('membersSearchInput').addEventListener('input', renderGroupMembersList);
  $('membersCloseBtn').addEventListener('click', () => hide('groupMembersBackdrop'));
  $('groupMembersBackdrop').addEventListener('click', e => { if (e.target === $('groupMembersBackdrop')) hide('groupMembersBackdrop'); });

  // ---------- Notifications Center ----------
  function defaultNotifications() {
    return [
      { id: 'n_1', kind: 'pm', title: 'Ayesha Khan sent you a message', body: 'I saw you in Aqofy. Let us talk sometime.', time: 'Just now', unread: true, screen: 'chat', target: 'Ayesha Khan' },
      { id: 'n_2', kind: 'friend', title: 'New friend request from Bilal Hussain', body: 'Accept or decline in your Friends tab.', time: '12m ago', unread: true, screen: 'friends' },
      { id: 'n_3', kind: 'group', title: 'Pakistan Chat is active', body: 'Hamza Tariq and 1,280+ members are chatting now.', time: '1h ago', unread: false, screen: 'group', target: 'Pakistan Chat' }
    ];
  }
  function getNotifications() {
    const saved = read(NOTIFS_KEY, null);
    if (saved && Array.isArray(saved)) return saved;
    const fresh = defaultNotifications();
    write(NOTIFS_KEY, fresh);
    return fresh;
  }
  function saveNotifications(list) { write(NOTIFS_KEY, list); updateNotifBadge(); }
  function addNotification(item) {
    const list = getNotifications();
    list.unshift({ id: 'n_' + Date.now(), time: timeNow(), unread: true, ...item });
    saveNotifications(list.slice(0, 25));
  }
  function updateNotifBadge() {
    const unread = getNotifications().filter(n => n.unread).length;
    if ($('notifBadge')) {
      $('notifBadge').textContent = unread;
      $('notifBadge').style.display = unread ? 'grid' : 'none';
    }
  }
  function renderNotifications() {
    const list = getNotifications();
    const unread = list.filter(n => n.unread).length;
    $('notifSummary').textContent = unread + ' unread alert' + (unread === 1 ? '' : 's');
    const container = $('notificationsList');
    if (!list.length) {
      container.innerHTML = '<div class="empty-state">You are all caught up! New alerts will appear here.</div>';
      return;
    }
    const iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>';
    container.innerHTML = list.map((n, i) =>
      '<button type="button" class="notif-card' + (n.unread ? ' unread' : '') + '" data-notif-idx="' + i + '">' +
        '<span class="notif-icon">' + iconSvg + '</span>' +
        '<span class="notif-body"><strong>' + escapeHtml(n.title) + '</strong><p>' + escapeHtml(n.body) + '</p><small>' + escapeHtml(n.time) + '</small></span>' +
        (n.unread ? '<span class="unread-dot" style="min-width:10px;height:10px;padding:0;margin-top:4px"></span>' : '') +
      '</button>'
    ).join('');
    container.querySelectorAll('[data-notif-idx]').forEach(btn => btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.notifIdx);
      const items = getNotifications();
      const chosen = items[idx];
      if (!chosen) return;
      chosen.unread = false;
      saveNotifications(items);
      if (chosen.screen === 'chat' && chosen.target) openChatPage(chosen.target);
      else if (chosen.screen === 'friends') openFriendsPage();
      else if (chosen.screen === 'group' && chosen.target) openGroupChatPage(chosen.target);
      else renderNotifications();
    }));
  }
  function openNotificationsPage() { hideAllScreens(); show('notificationsScreen'); renderNotifications(); }
  $('markAllReadBtn').addEventListener('click', () => {
    const items = getNotifications().map(n => ({ ...n, unread: false }));
    saveNotifications(items);
    renderNotifications();
    showToast('All notifications marked as read');
  });

  // ---------- Help & Support / Report Center ----------
  function getReports() { const saved = read(REPORTS_KEY, null); return Array.isArray(saved) ? saved : []; }
  function saveReports(list) { write(REPORTS_KEY, list); }
  function renderReportsList() {
    const reports = getReports();
    const list = $('reportsList');
    if (!reports.length) {
      list.innerHTML = '<div class="empty-state" style="padding:22px 14px">No reports submitted yet.</div>';
      return;
    }
    list.innerHTML = reports.map(r =>
      '<div class="ticket-card">' +
        '<div class="ticket-head"><strong>' + escapeHtml(r.id) + ' • ' + escapeHtml(r.category) + '</strong><span class="status-pill">' + escapeHtml(r.status) + '</span></div>' +
        (r.target ? '<div style="font-size:12.5px;font-weight:600;margin-bottom:4px">Target: ' + escapeHtml(r.target) + ' (' + escapeHtml(r.priority) + ')</div>' : '<div style="font-size:12.5px;font-weight:600;margin-bottom:4px">Priority: ' + escapeHtml(r.priority) + '</div>') +
        '<p style="margin:0 0 6px;font-size:13px;color:var(--muted);line-height:1.4">' + escapeHtml(r.details) + '</p>' +
        '<small style="font-size:11.5px;color:var(--muted)">Submitted ' + escapeHtml(r.createdAt) + '</small>' +
      '</div>'
    ).join('');
  }
  function openSupportPage(prefillTarget = '', prefillCategory = '', prefillDetails = '') {
    hideAllScreens();
    show('supportScreen');
    $('supportMsg').textContent = '';
    if (prefillCategory) $('reportCategory').value = prefillCategory;
    $('reportTarget').value = prefillTarget || '';
    if (prefillDetails) $('reportDetails').value = prefillDetails;
    renderReportsList();
  }
  $('supportForm').addEventListener('submit', e => {
    e.preventDefault();
    const category = $('reportCategory').value;
    const priority = $('reportPriority').value;
    const target = $('reportTarget').value.trim();
    const details = $('reportDetails').value.trim();
    if (!category) { $('supportMsg').textContent = 'Please select an issue category.'; return; }
    if (details.length < 10) { $('supportMsg').textContent = 'Please provide at least 10 characters describing the issue.'; return; }
    const ticketId = 'AQ-' + Math.floor(1000 + Math.random() * 9000);
    const reports = getReports();
    reports.unshift({ id: ticketId, category, priority, target, details, status: 'Under Review', createdAt: timeNow() });
    saveReports(reports);
    $('supportForm').reset();
    $('supportMsg').style.color = 'var(--green)';
    $('supportMsg').textContent = 'Report #' + ticketId + ' submitted! Our team will review it soon.';
    playChatSound('notify');
    renderReportsList();
    setTimeout(() => { $('supportMsg').textContent = ''; $('supportMsg').style.color = ''; }, 4000);
  });
  document.querySelectorAll('[data-faq]').forEach(btn => btn.addEventListener('click', () => {
    const ans = btn.parentElement.querySelector('.faq-a');
    const isHidden = ans.classList.toggle('hidden');
    btn.lastElementChild.textContent = isHidden ? '+' : '−';
  }));

  // ---------- Leaderboard ----------
  function openLeaderboardPage() {
    hideAllScreens();
    show('leaderboardScreen');
    const profile = getProfile();
    const data = getFriendsData();
    const names = [profile.name, ...data.friends.map(p => p.name), ...data.suggestions.map(p => p.name)];
    const seen = [...new Set(names)].slice(0, 10);
    const rows = seen.map((name, i) => {
      let points = 0;
      for (const ch of name) points += ch.charCodeAt(0);
      points = 1200 + (points % 1800) - i * 37;
      return { name, points, level: Math.max(1, Math.floor(points / 400)) };
    }).sort((a, b) => b.points - a.points);
    $('leaderboardList').innerHTML = rows.map((r, i) => {
      const medal = '#' + (i + 1);
      const cls = i === 0 ? ' top1' : i === 1 ? ' top2' : i === 2 ? ' top3' : '';
      const you = r.name === profile.name ? ' • You' : '';
      return '<div class="leader-card' + cls + '"><span class="leader-rank">' + medal + '</span><span class="person-avatar">' + escapeHtml(avatarLetter(r.name)) + '</span><span class="leader-info"><strong>' + escapeHtml(r.name) + you + '</strong><small>Level ' + r.level + '</small></span><span class="leader-points">' + r.points.toLocaleString('en-US') + '<small>points</small></span></div>';
    }).join('');
  }
  updateInboxBadge();
  updateNotifBadge();
  updateSoundButtons();

  document.querySelectorAll('[data-friends-tab]').forEach(b => b.addEventListener('click', () => { friendsTab = b.dataset.friendsTab; renderFriends(); }));
  $('friendSearchBtn').addEventListener('click', () => { friendQuery = $('friendSearch').value; renderFriends(); });
  $('friendSearch').addEventListener('input', () => { friendQuery = $('friendSearch').value; renderFriends(); });

  // ---------- Profile page: DP, bio, age, gender, country ----------
  function getProfileOwnerKey() {
    const session = read(SESSION_KEY, null);
    if (!session) return 'guest';
    return (session.email || session.username || session.name || 'guest').toLowerCase();
  }
  function getProfile() {
    const session = read(SESSION_KEY, null);
    const owner = getProfileOwnerKey();
    const saved = read(PROFILE_KEY, null);
    const baseName = (session && (session.username || session.name || session.email)) || 'Profile';
    const base = { owner, name: baseName, bio: '', age: '', gender: '', country: '', photo: '' };
    if (saved && saved.owner === owner) {
      return { ...base, ...saved, name: saved.name || baseName };
    }
    return base;
  }
  function saveProfile(profile) {
    write(PROFILE_KEY, { ...profile, owner: getProfileOwnerKey() });
  }
  function refreshProfileUI() {
    const profile = getProfile();
    const letter = avatarLetter(profile.name);
    const drawerAvatar = $('drawerAvatar');
    if (drawerAvatar) drawerAvatar.innerHTML = profile.photo ? '<img src="' + profile.photo + '" alt="">' : escapeHtml(letter);
    if ($('drawerProfileName')) $('drawerProfileName').textContent = profile.name;
    if ($('userName')) $('userName').textContent = profile.name;
    if ($('hubUserName')) $('hubUserName').textContent = profile.name;
    const dp = $('profileDp');
    if (dp) dp.innerHTML = profile.photo ? '<img src="' + profile.photo + '" alt="">' : escapeHtml(letter);
    if ($('profileName')) $('profileName').textContent = profile.name;
    if ($('profileBio')) $('profileBio').textContent = profile.bio ? profile.bio : 'No bio yet.';
    if ($('profileAgeChip')) $('profileAgeChip').textContent = profile.age ? 'Age: ' + profile.age : 'Age: Not set';
    if ($('profileGenderChip')) $('profileGenderChip').textContent = profile.gender ? 'Gender: ' + profile.gender : 'Gender: Not set';
    if ($('profileCountryChip')) $('profileCountryChip').textContent = profile.country ? 'Country: ' + profile.country : 'Country: Not set';
    if ($('editName')) $('editName').value = profile.name;
    if ($('editBio')) $('editBio').value = profile.bio || '';
    if ($('editAge')) $('editAge').value = profile.age || '';
    if ($('editGender')) $('editGender').value = profile.gender || '';
    if ($('editCountry')) $('editCountry').value = profile.country || '';
  }
  function openProfilePage() {
    hideAllScreens();
    show('profileScreen');
    refreshProfileUI();
  }
  $('profileEditBtn').addEventListener('click', () => { $('profileEditCard').scrollIntoView({ behavior: 'smooth' }); $('editName').focus(); });
  $('dpCameraBtn').addEventListener('click', () => $('dpInput').click());
  $('dpInput').addEventListener('change', (event) => {
    const file = event.target.files && event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { showInfoModal('Invalid File', 'Please choose an image file.'); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 240;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d');
        const side = Math.min(img.width, img.height);
        const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, 0, 0, size, size);
        const profile = getProfile();
        profile.photo = canvas.toDataURL('image/jpeg', 0.82);
        saveProfile(profile);
        refreshProfileUI();
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  });
  $('profileRemovePhoto').addEventListener('click', () => {
    const profile = getProfile();
    profile.photo = '';
    saveProfile(profile);
    refreshProfileUI();
  });
  $('profileForm').addEventListener('submit', (event) => {
    event.preventDefault();
    const profile = getProfile();
    const name = $('editName').value.trim();
    if (!name) { $('profileMessage').textContent = 'Please enter your username.'; return; }
    const age = $('editAge').value.trim();
    if (age && (Number(age) < 13 || Number(age) > 100)) { $('profileMessage').textContent = 'Age must be between 13 and 100.'; return; }
    profile.name = name;
    profile.bio = $('editBio').value.trim();
    profile.age = age;
    profile.gender = $('editGender').value;
    profile.country = $('editCountry').value;
    saveProfile(profile);
    const session = read(SESSION_KEY, null);
    if (session) { session.name = name; session.username = name; write(SESSION_KEY, session); }
    refreshProfileUI();
    $('profileMessage').textContent = 'Profile saved.';
    setTimeout(() => { $('profileMessage').textContent = ''; }, 2500);
  });

  // Online users - live counter
  const onlineCounts = { pakistan: 1284, global: 3417 };
  function formatCount(n) { return n.toLocaleString('en-US'); }
  function renderOnline() {
    document.querySelectorAll('[data-online]').forEach(el => { el.textContent = formatCount(onlineCounts[el.dataset.online]); });
    const totalCount = formatCount(onlineCounts.pakistan + onlineCounts.global);
    if ($('totalOnline')) $('totalOnline').textContent = totalCount;
    if ($('hubTotalOnline')) $('hubTotalOnline').textContent = totalCount;
  }
  function tickOnline() {
    onlineCounts.pakistan = Math.max(900, onlineCounts.pakistan + Math.floor(Math.random() * 21) - 9);
    onlineCounts.global = Math.max(2400, onlineCounts.global + Math.floor(Math.random() * 31) - 14);
    renderOnline();
  }
  renderOnline();
  setInterval(tickOnline, 8000);

  setMode('login');
  const session = read(SESSION_KEY, null);
  if (session && !session.guest) {
    enterApp(session);
  } else {
    localStorage.removeItem(SESSION_KEY);
  }
})();