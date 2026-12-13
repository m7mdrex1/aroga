/* Shared settings UI. Each native platform checks and installs its own package. */
window.createArogaUpdates = (service, save) => {
  let panel, available, progress, message='', busy=false;
  const errorMessage = error => error?.message || String(error);

  function draw() {
    if (!panel?.isConnected) return;
    const check=panel.querySelector('[data-check-update]');
    const install=panel.querySelector('[data-install-update]');
    const status=panel.querySelector('[role=status]');
    const notes=panel.querySelector('[data-update-notes]');
    const meter=panel.querySelector('progress');
    check.disabled=busy;
    install.hidden=!available;
    install.disabled=busy;
    status.textContent=message;
    notes.textContent=available?.notes?.trim() || '';
    notes.hidden=!notes.textContent;
    meter.hidden=!progress;
    if (progress?.total) {
      meter.max=progress.total;
      meter.value=Math.min(progress.downloaded,progress.total);
    } else meter.removeAttribute('value');
  }

  async function check() {
    if (busy) return;
    busy=true;
    available=null;
    message='Checking for updates…';
    draw();
    try {
      available=await service.check();
      message=available ? 'Aroga v'+available.version+' is available.' : 'You’re up to date.';
    } catch (error) { message=errorMessage(error); }
    finally { busy=false; draw(); }
  }

  async function install() {
    if (busy || !available) return;
    busy=true;
    message='Preparing your update…';
    draw();
    let stop;
    try {
      stop=await service.onProgress(event=>{
        progress=event.installing ? null : event;
        message=event.installing ? 'Installing the update. Aroga will reopen when it’s ready.' :
          event.total ? 'Downloading update · '+Math.round(100*event.downloaded/event.total)+'%' : 'Downloading update…';
        draw();
      });
      await save();
      let result=await service.install(available.version);
      if (result?.permission) {
        message='In Android Settings, turn on Allow from this source for Aroga, then return here.';
        draw();
        const {allowed}=await service.allow();
        if (!allowed) {
          message='Tap Install update when you’re ready to allow installation.';
          return;
        }
        message='Downloading update…';
        draw();
        result=await service.install(available.version);
      }
      if (result?.installerOpened) message='Confirm the update in the Android installer.';
    } catch (error) { message=errorMessage(error); }
    finally {
      if (stop) await Promise.resolve().then(stop).catch(console.warn);
      progress=null; busy=false; draw();
    }
  }

  return {
    mount(node) {
      panel=node;
      panel.querySelector('[data-check-update]').onclick=check;
      panel.querySelector('[data-install-update]').onclick=install;
      draw();
    }
  };
};
