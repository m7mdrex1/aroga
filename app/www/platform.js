/* Native services for the shared Aroga interface. */
(() => {
  'use strict';
  const tauri = window.__TAURI__;
  const cap = window.Capacitor;
  const plugins = cap?.Plugins || {};
  const alerts = plugins.TaskAlerts, notifications = plugins.LocalNotifications, files = plugins.Filesystem;
  const desktop = Boolean(tauri?.core?.invoke);
  const android = Boolean(cap?.isNativePlatform?.());
  const invoke = (action,payload = {}) => tauri.core.invoke('desktop_call',{action,payload});
  const localRead = (key,fallback) => {
    try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
  };
  const localWrite = (key,value) => localStorage.setItem(key,JSON.stringify(value));
  const browserTimers = new Map();
  let previewConnection;
  async function inboxNative(action,payload = {}) {
    if (desktop) return invoke(action,payload);
    if (android && plugins.InboxNative) {
      const result = await plugins.InboxNative[action](payload);
      return result && Object.hasOwn(result,'value') ? result.value : result;
    }
    if (action === 'inboxConfig') return previewConnection;
    if (action === 'inboxConnect') previewConnection = payload;
    if (action === 'inboxDisconnect') previewConnection = null;
  }

  try {
    const pref = localStorage.getItem('aroga.theme') || 'system';
    const dark = pref === 'dark' || (pref === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.backgroundColor = dark ? '#191919' : '#ffffff';
  } catch {}

  async function requestNotificationPermission(exactOnly = false) {
    if (desktop) return {granted:true};
    if (!android && 'Notification' in window) {
      const status = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
      return {granted:false, preview:status === 'granted'};
    }
    if (!notifications || exactOnly && !notifications.checkExactNotificationSetting) return {granted:false};
    if (!exactOnly) {
      let status = await notifications.checkPermissions();
      if (status.display !== 'granted') status = await notifications.requestPermissions();
      if (status.display !== 'granted') return {granted:false};
    }
    if (notifications.checkExactNotificationSetting) {
      const status = await notifications.checkExactNotificationSetting();
      if (status.exact_alarm && status.exact_alarm !== 'granted') {
        if (!exactOnly) await notifications.changeExactNotificationSetting();
        return {granted:!exactOnly, exact:false};
      }
    }
    return {granted:true,exact:true};
  }

  async function syncReminders(tasks, next, fired) {
    if (desktop) return invoke('syncReminders',{tasks});
    if (alerts) return alerts.sync({tasks});
    if (android) return;
    for (const timer of browserTimers.values()) clearTimeout(timer);
    browserTimers.clear();
    for (const task of tasks) {
      const due = next({remindAt:task.at,repeat:task.repeat});
      if (!due) continue;
      browserTimers.set(task.id,setTimeout(() => {
        if (Date.now() >= due && 'Notification' in window && Notification.permission === 'granted') {
          const notice = new Notification(task.text,{body:task.title});
          notice.onclick = () => { window.focus(); fired({blockId:task.id,pageId:task.page}); };
        }
        fired();
      },Math.min(Math.max(due-Date.now(),0),2147483647)));
    }
  }

  function onTask(callback) {
    if (desktop) {
      const receive = () => invoke('takeActivation').then(target => { if (target) callback(target); }).catch(console.warn);
      return tauri.event.listen('aroga-activation',receive).then(receive);
    }
    alerts?.addListener('openTask',callback);
    notifications?.addListener('localNotificationActionPerformed',event => callback(event.notification?.extra));
  }

  function onLifecycle(callback) {
    document.addEventListener('visibilitychange',() => callback(!document.hidden));
    if (desktop) {
      window.addEventListener('focus',() => callback(true));
      tauri.event.listen('aroga-clock',() => callback(true));
      tauri.event.listen('aroga-hide',() => callback(false));
    } else plugins.App?.addListener('appStateChange',event => callback(event.isActive));
  }

  async function migrateReminders() {
    if (!alerts || !notifications) return false;
    const pending = await notifications.getPending();
    if (pending.notifications.length) await notifications.cancel({notifications:pending.notifications.map(({id}) => ({id}))});
    await notifications.removeAllDeliveredNotifications();
    return true;
  }

  async function exportBackup(name,data) {
    if (desktop) return invoke('exportBackup',{name,data});
    if (alerts) return alerts.exportFile({name,data});
    if (files) {
      await files.writeFile({path:name,data,directory:'DOCUMENTS',encoding:'utf8',recursive:true});
      return {saved:true};
    }
    const url = URL.createObjectURL(new Blob([data],{type:'application/json'}));
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(url),1000);
    return {saved:true};
  }

  async function autoBackup(name,data) {
    if (desktop) return invoke('autoBackup',{name,data});
    if (!files) return;
    const folder = 'Aroga/auto';
    await files.writeFile({path:folder+'/'+name,data,directory:'DOCUMENTS',encoding:'utf8',recursive:true});
    const result = await files.readdir({path:folder,directory:'DOCUMENTS'});
    const backups = result.files.map(f => f.name || f).filter(n => /^aroga-auto-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
    for (const name of backups.slice(0,-7)) await files.deleteFile({path:folder+'/'+name,directory:'DOCUMENTS'});
  }

  async function favicon(url) {
    if (desktop) return invoke('favicon',{url});
    if (plugins.CapacitorHttp) {
      const response = await plugins.CapacitorHttp.get({url,responseType:'blob'});
      if (typeof response.data === 'string' && response.data) return 'data:image/png;base64,' + response.data;
    }
    const response = await fetch(url);
    if (!response.ok) throw new Error('Icon unavailable');
    const blob = await response.blob();
    return new Promise((resolve,reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  async function requestJson(url) {
    if (desktop) return invoke('movieSearch',{url});
    if (plugins.CapacitorHttp) {
      const response = await plugins.CapacitorHttp.get({url,readTimeout:12000,connectTimeout:10000});
      if (response.status >= 400) throw new Error('Request failed');
      return typeof response.data === 'string' ? JSON.parse(response.data) : response.data;
    }
    const result = await fetch(url);
    if (!result.ok) throw new Error('Request failed');
    return result.json();
  }

  window.ArogaPlatform = {
    android, desktop, hasFileBackups:desktop || Boolean(files), hasAlarmPicker:Boolean(alerts),
    updates:desktop ? {
      check:()=>invoke('checkUpdate'),
      install:version=>invoke('installUpdate',{version}),
      onProgress:receive=>tauri.event.listen('aroga-update-progress',event=>receive(event.payload))
    } : android && plugins.ArogaUpdates ? {
      check:async()=> (await plugins.ArogaUpdates.checkUpdate()).value,
      install:version=>plugins.ArogaUpdates.installUpdate({version}),
      allow:()=>plugins.ArogaUpdates.allowInstall(),
      onProgress:async receive=>{
        const listener=await plugins.ArogaUpdates.addListener('updateProgress',receive);
        return ()=>listener.remove();
      }
    } : null,
    requestNotificationPermission, syncReminders, onTask, onLifecycle, migrateReminders,
    pickAlarmSound:uri => alerts?.pickSound({uri}),
    saveTheme:theme => alerts?.saveTheme({theme}),
    back:callback => plugins.App?.addListener('backButton',callback),
    minimize:() => plugins.App?.minimizeApp(),
    testReminder:() => desktop ? invoke('testReminder') : notifications?.schedule({
      notifications:[{id:999999,title:'Aroga test',body:'Reminders are working!',schedule:{at:new Date(Date.now()+10000),allowWhileIdle:true}}]
    }),
    exportBackup, autoBackup, openBackup:() => invoke('openBackup'),
    confirm:message => desktop ? invoke('confirm',{message}) : Promise.resolve(window.confirm(message)),
    favicon, requestJson,
    clipboard:() => navigator.clipboard.read(),
    openLink:url => desktop ? invoke('openLink',{url}) : window.open(url,'_blank','noopener'),
    haptic:() => navigator.vibrate?.(15),
    localRead, localWrite,
    desktopSettings:() => invoke('settings'),
    setDesktopSetting:(name,value) => invoke('setSetting',{name,value}),
    pickDesktopAlarm:() => invoke('pickAlarm'),
    stopAlarm:() => invoke('stopAlarm'),
    inboxNative,
    openCloudflare:url => desktop ? invoke('openLink',{url}) : inboxNative('inboxOpenCloudflare',{url}),
    onCloudflareCallback:receive => desktop
      ? tauri.event.listen('aroga-cloudflare-callback',event=>receive(event.payload))
      : plugins.InboxNative?.addListener('cloudflareCallback',event=>receive(event.url)),
    inboxVisibility:() => desktop ? invoke('inboxVisible') : Promise.resolve(!document.hidden),
    onInboxSource:(receive,failed) => {
      if (desktop) {
        tauri.event.listen('aroga-inbox-source',event => receive({items:[event.payload]}));
        tauri.event.listen('aroga-inbox-error',event => failed(event.payload));
      } else {
        plugins.InboxNative?.addListener('inboxShared',receive);
        plugins.InboxNative?.addListener('inboxError',event => failed(event.message));
      }
    },
    onInboxOpen:callback => { if (desktop) tauri.event.listen('aroga-inbox',callback); },
  };
})();
