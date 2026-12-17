/* Local-first workspace sync. The Worker stores only encrypted snapshots. */
(() => {
  'use strict';
  const LIMIT=24*1024*1024, EXPANDED_LIMIT=128*1024*1024;
  const EMPTY={pages:{},order:[],daily:{},college:{classes:[],work:[]}};
  const encode=new TextEncoder();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
  function same(a,b) {
    if(a===b) return true;
    if(Array.isArray(a)&&Array.isArray(b)) return a.length===b.length && a.every((item,index)=>same(item,b[index]));
    if(object(a)&&object(b)) {
      const keys=Object.keys(a);
      return keys.length===Object.keys(b).length && keys.every(key=>Object.hasOwn(b,key)&&same(a[key],b[key]));
    }
    return false;
  }
  const own=(value,key)=>Object.hasOwn(value,key)?value[key]:undefined;
  const changed=(message,code)=>Object.assign(new Error(message),{code});
  async function keyFor(value) {
    return crypto.subtle.importKey('raw',Uint8Array.from(value.match(/../g),pair=>parseInt(pair,16)),{name:'AES-GCM'},false,['encrypt','decrypt']);
  }
  async function seal(workspace,key) {
    const json=JSON.stringify(workspace);
    const blob=new Blob([json]);
    if(blob.size>EXPANDED_LIMIT) throw changed('This workspace is too large to sync.','size');
    const gzipped=await new Response(blob.stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    if(gzipped.byteLength+28>LIMIT) throw changed('This workspace is too large to sync.','size');
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encode.encode('Aroga workspace v1')},key,gzipped);
    return new Blob([iv,encrypted],{type:'application/octet-stream'});
  }
  async function unseal(response,key) {
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength<29 || bytes.byteLength>LIMIT) throw changed('Invalid shared workspace.','invalid');
    let gzipped;
    try {
      gzipped=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:encode.encode('Aroga workspace v1')},key,bytes.slice(12));
    } catch { throw changed('This key does not unlock the shared workspace.','key'); }
    const reader=new Blob([gzipped]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const parts=[];
    let length=0;
    while (true) {
      const {value,done}=await reader.read();
      if(done) break;
      length+=value.byteLength;
      if(length>EXPANDED_LIMIT) {await reader.cancel(); throw changed('This workspace is too large to sync.','size');}
      parts.push(decoder.decode(value,{stream:true}));
    }
    parts.push(decoder.decode());
    return JSON.parse(parts.join(''));
  }

  // Shared IDs allow independent edits in the same page to merge at block level.
  function merge(base,local,remote) {
    let conflict=false;
    function mergeOrder(original,here,there) {
      if(same(original,here)) return [...new Set([...there,...here])];
      if(same(original,there)) return [...new Set([...here,...there])];
      const hereIds=new Set(here), thereIds=new Set(there);
      const existingInBoth=new Set(original.filter(id=>hereIds.has(id)&&thereIds.has(id)));
      const kept=ids=>ids.filter(id=>existingInBoth.has(id));
      if(!same(kept(original),kept(here)) && !same(kept(original),kept(there)) && !same(kept(here),kept(there))) conflict=true;
      const preferred=same(kept(original),kept(here))?there:here;
      return [...new Set([...preferred,...(preferred===there?here:there)])];
    }
    function reconcile(original,here,there) {
      if(same(here,there) || same(original,there)) return here;
      if(same(original,here)) return there;
      if(object(here)&&object(there)&&(object(original)||original===undefined)) {
        const prior=original||{};
        const keys=new Set([...Object.keys(here),...Object.keys(there)]);
        return Object.fromEntries([...keys].map(key=>[key,key==='updated'&&Number.isFinite(here[key])&&Number.isFinite(there[key])
          ? Math.max(here[key],there[key]) : reconcile(own(prior,key),own(here,key),own(there,key))])
          .filter(([,value])=>value!==undefined));
      }
      if(Array.isArray(here)&&Array.isArray(there)&&(Array.isArray(original)||original===undefined)) {
        const prior=original||[];
        if([prior,here,there].every(rows=>rows.every(row=>object(row)&&typeof row.id==='string'))) {
          const map=rows=>new Map(rows.map(row=>[row.id,row]));
          const [a,b,c]=[prior,here,there].map(map);
          return mergeOrder([...a.keys()],[...b.keys()],[...c.keys()])
            .map(id=>reconcile(a.get(id),b.get(id),c.get(id))).filter(row=>row!==undefined);
        }
      }
      conflict=true;
      return here;
    }
    const values=reconcile(base,{...local,order:base.order},{...remote,order:base.order});
    values.order=mergeOrder(base.order,local.order,remote.order).filter(id=>Object.hasOwn(values.pages,id));
    const dates=new Map(), redirected=new Map();
    values.pages={...values.pages};
    for(const id of values.order) {
      const page=values.pages[id];
      if(!page?.dailyDate || page.trashed) continue;
      const primary=dates.get(page.dailyDate);
      if(!primary) {dates.set(page.dailyDate,id);continue;}
      const main=values.pages[primary];
      values.pages[primary]={...main,updated:Math.max(main.updated||0,page.updated||0),
        blocks:[...main.blocks,...page.blocks],dailyPins:[...(main.dailyPins||[]),...(page.dailyPins||[])],
        archive:[...(main.archive||[]),...(page.archive||[])]};
      redirected.set(id,primary);delete values.pages[id];
    }
    if(redirected.size) {
      values.order=values.order.filter(id=>!redirected.has(id));
      const fix=blocks=>blocks.map(block=>({...block,
        ...(redirected.has(block.pageId)?{pageId:redirected.get(block.pageId)}:{}),
        ...(redirected.has(block.assign)?{assign:redirected.get(block.assign)}:{}),
        ...(block.children?{children:fix(block.children)}:{})}));
      for(const id of values.order) {
        const page=values.pages[id];
        values.pages[id]={...page,parentId:redirected.get(page.parentId)||page.parentId,blocks:fix(page.blocks)};
      }
    }
    return {values,conflict};
  }

  window.createArogaWorkspaceSync=({db,connection,snapshot,validate,apply,canApply,onStatus,isVisible=async()=>true})=>{
    let meta=null, origin, ready=false, busy=false, rerun=false, timer, active=true, controller;
    let state={kind:'disabled',message:'Page sync is off.'};
    const keyName=value=>'workspace-sync:'+value;
    const tell=(kind,message)=>{state={kind,message,last:meta?.saved || 0,conflict:!!meta?.conflict};onStatus(state);};
    const current=using=>connection()===using && meta?.enabled && !controller.signal.aborted;
    function schedule(ms=0,force=true) {
      if(!ready) return;
      clearTimeout(timer);
      timer=setTimeout(()=>{timer=null;run(force);},ms);
    }
    function lifecycle(visible) {
      active=visible;
      if(visible) schedule();
      else {clearTimeout(timer);controller?.abort();}
    }
    async function loadOrigin(using) {
      if(origin===using?.url) return;
      const url=using?.url, stored=url?await db.get(keyName(url)):null;
      if(connection()===using&&!controller.signal.aborted) {origin=url;meta=stored;}
    }
    async function request(using,revision,body) {
      const headers={Authorization:'Bearer '+using.token};
      if(body) headers['Content-Type']='application/octet-stream';
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(25000)]);
      const response=await fetch(using.url+'/v1/workspace?revision='+revision,{method:body?'PUT':'GET',headers,body,
        signal,cache:'no-store',redirect:'error'});
      if(!response.ok) {
        const {error}=await response.json().catch(()=>({}));
        throw changed(error || 'Page sync could not reach the Worker.',response.status);
      }
      return response;
    }
    async function run(force) {
      if(!ready || !active || document.hidden) return;
      if(busy) {rerun=true;return;}
      const using=connection();
      busy=true;
      controller=new AbortController();
      let interval=60000;
      try {
        if(!await isVisible() || !active || controller.signal.aborted) return;
        await loadOrigin(using);
        if(controller.signal.aborted) return;
        if(connection()!==using) {rerun=true;return;}
        if(!meta?.enabled) {tell('disabled',using?'Page sync is off.':'Connect Inbox to set up page sync.');return;}
        if(!navigator.onLine) {tell('offline',"You're offline. Changes are saved here.");return;}
        if(!force && !pending()) return;
        tell('syncing','Syncing pages…');
        const key=await keyFor(meta.key), previous=meta.rev || 0;
        const result=await request(using,previous);
        if(!current(using)) return;
        const rev=Number(result.headers.get('X-Aroga-Revision')),saved=Number(result.headers.get('X-Aroga-Saved-At'));
        if(!Number.isSafeInteger(rev) || rev<previous || !Number.isSafeInteger(saved)) throw changed('The shared workspace changed unexpectedly.','invalid');
        if(meta.mode==='join' && !rev) throw changed('Start page sync on your first device, then try again.','empty');
        if(meta.mode==='start' && rev) throw changed('A shared workspace already exists. Join it with its sync key.','exists');
        const remote=result.status===204 ? (meta.base || EMPTY) : validate(await unseal(result,key));
        if(!current(using)) return;
        const local=snapshot();
        let next=local, conflict=meta.conflict;
        if(result.status!==204) {
          if(meta.mode==='join' && !meta.keep) {
            if(!same(local,remote)) conflict=local;
            next=remote;
          } else {
            const merged=merge(meta.base || EMPTY,local,remote);
            if(merged.conflict) conflict=remote;
            try { next=validate(merged.values); }
            catch { next=remote;conflict=local; }
          }
        }
        const baseline={...meta,mode:null,base:remote,rev,saved,conflict};
        const recovery=same(conflict,meta.conflict)?null:conflict;
        if(!same(local,next)) {
          if(!canApply()) {
            interval=2000;
            tell('pending','Shared edits are ready. Finish editing to apply them.');
            return;
          }
          await apply(next,keyName(origin),baseline,recovery);
        } else if(result.status!==204) await apply(null,keyName(origin),baseline,recovery);
        if(!current(using)) return;
        meta=baseline;
        const outgoing=snapshot();
        if(!rev || !same(outgoing,remote)) {
          const body=await seal(outgoing,key);
          if(!current(using)) return;
          const ack=await (await request(using,rev,body)).json();
          if(!current(using)) return;
          if(ack.revision!==rev+1 || !Number.isSafeInteger(ack.saved)) throw changed('The server did not confirm the save.','invalid');
          const committed={...meta,rev:ack.revision,saved:ack.saved,base:outgoing};
          await db.set(keyName(origin),committed);
          if(!current(using)) return;
          meta=committed;
        }
        if(pending()) {rerun=true;tell('pending','Changes waiting to sync.');}
        else tell('synced','Synced');
      } catch(err) {
        if(controller.signal.aborted || connection()!==using) return;
        if(err.code===409) {interval=500;tell('pending','Merging changes from your other device…');}
        else if(err.code===404) tell('upgrade','Update your Inbox Worker to enable page sync.');
        else if(!navigator.onLine || err instanceof TypeError || err.name==='TimeoutError') {
          interval=10000;tell('offline',"Can't reach sync. Changes are saved here.");
        } else {
          if(!err.code || err.code>=500) interval=12000;
          tell('error',err.message || 'Could not sync. Changes are saved here.');
        }
      } finally {
        busy=false;
        if(active && meta?.enabled && navigator.onLine) {
          if(rerun) {rerun=false;schedule(650);}
          else if(!timer) schedule(interval);
        } else if(rerun && active) {rerun=false;schedule(650);}
      }
    }
    function pending() { return !meta?.base || !same(snapshot(),meta.base); }
    async function configure(key,mode,keep=false) {
      const using=connection();
      if(!using) throw new Error('Connect Inbox first.');
      if(!/^[a-f0-9]{64}$/.test(key)) throw new Error('Enter the full 64-character sync key.');
      controller?.abort();
      const settings={enabled:true,key,mode,keep,rev:0};
      await db.set(keyName(using.url),settings);
      if(connection()!==using) throw new Error('The Inbox connection changed. Try again.');
      origin=using.url;meta=settings;
      tell('pending','Page sync is ready to start.');
      schedule();
    }
    async function disable() {
      if(!meta?.enabled) return;
      const previous=meta, storage=keyName(origin);
      controller?.abort();
      clearTimeout(timer);
      meta={...previous,enabled:false};
      try {await db.set(storage,meta);}
      catch(err) {meta=previous;schedule();throw err;}
      tell('disabled','Page sync is off.');
    }
    async function resume() {
      if(!meta || meta.enabled || connection()?.url!==origin) return;
      const settings={...meta,enabled:true};
      await db.set(keyName(origin),settings);
      meta=settings; schedule();
    }
    return {
      init:()=>{ready=true;schedule();},changed:()=>schedule(950,false),refresh:()=>schedule(),
      lifecycle,configure,disable,resume,
      status:()=>state, settings:()=>meta,
      pairingKey:url=>origin===url && meta?.enabled && meta.rev>0 ? meta.key : null,
      newKey:()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),byte=>byte.toString(16).padStart(2,'0')).join('')
    };
  };
})();
