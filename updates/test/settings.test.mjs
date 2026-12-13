import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const source=await readFile(new URL('../../app/www/updates.js',import.meta.url),'utf8');
function mount(service,save=async()=>{}) {
  const window={};
  runInNewContext(source,{window,console});
  const names=['[data-check-update]','[data-install-update]','[role=status]','[data-update-notes]','progress'];
  const [check,install,status,notes,meter]=names.map(()=>({textContent:'',removeAttribute(){}}));
  const elements=[check,install,status,notes,meter];
  const panel={isConnected:true,querySelector:name=>elements[names.indexOf(name)]};
  window.createArogaUpdates(service,save).mount(panel);
  return {check,install,status,notes,meter};
}

test('check shows up to date, failures, then the newer version without installing',async()=>{
  let answer=null;
  const ui=mount({
    check:async()=>{ if(answer instanceof Error) throw answer; return answer; },
    install:()=>assert.fail('An update must never install from Check for updates')
  });
  await ui.check.onclick();
  assert.equal(ui.status.textContent,'You’re up to date.');
  assert.ok(ui.install.hidden);
  answer=new Error('Connection unavailable');
  await ui.check.onclick();
  assert.equal(ui.status.textContent,answer.message);
  answer={version:'1.9.4',notes:'Release notes'};
  await ui.check.onclick();
  assert.match(ui.status.textContent,/1\.9\.4/);
  assert.equal(ui.notes.textContent,answer.notes);
  assert.equal(ui.install.hidden,false);
});

test('Android saves local state before opening Settings and waits for the installer',async()=>{
  const calls=[];
  let listener, ui;
  ui=mount({
    check:async()=>({version:'1.9.4'}),
    onProgress:callback=>{
      listener=callback;
      return ()=>calls.push('unsubscribe');
    },
    allow:async()=>{calls.push('permission'); return {allowed:true};},
    install:async version=>{
      assert.equal(version,'1.9.4');
      calls.push('install');
      if (!calls.includes('permission')) return {permission:true};
      listener({downloaded:5,total:10});
      assert.equal(ui.meter.value,5);
      assert.equal(ui.meter.max,10);
      return {installerOpened:true};
    }
  },async()=>calls.push('save'));
  await ui.check.onclick();
  await ui.install.onclick();
  assert.deepEqual(calls,['save','install','permission','install','unsubscribe']);
  assert.equal(ui.status.textContent,'Confirm the update in the Android installer.');
  assert.ok(ui.meter.hidden);
});

test('a rejected permission leaves the update available and does not install',async()=>{
  let installs=0;
  const ui=mount({
    check:async()=>({version:'1.9.4'}),
    onProgress:()=>()=>{},
    install:async()=>{installs++;return {permission:true};},
    allow:async()=>({allowed:false})
  });
  await ui.check.onclick();
  await ui.install.onclick();
  assert.equal(installs,1);
  assert.equal(ui.install.disabled,false);
  assert.match(ui.status.textContent,/Tap Install update/);
});
