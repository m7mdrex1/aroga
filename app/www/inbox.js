/* Shared Inbox. Credentials live in the native vault, apart from the notes database. */
(() => {
  'use strict';
  const LIMIT = 1_000_000_000, PART = 8*1024*1024;
  const PREVIEW_LIMIT = 32*1024*1024;
  const FILE_TYPES = {
    png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', webp:'image/webp', gif:'image/gif',
    bmp:'image/bmp', avif:'image/avif', heic:'image/heic', heif:'image/heif', svg:'image/svg+xml',
    pdf:'application/pdf', zip:'application/zip'
  };
  function fileMime(row) {
    if (row.mime && row.mime !== 'application/octet-stream') return row.mime;
    const extension=row.name.toLowerCase().split('.').pop();
    return Object.hasOwn(FILE_TYPES,extension)?FILE_TYPES[extension]:'application/octet-stream';
  }
  function decodePart(encoded) {
    return Uint8Array.fromBase64 ? Uint8Array.fromBase64(encoded) : Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
  }
  const PAIRING_CODE = /^([a-z0-9][a-z0-9-]{0,62}\.[a-z0-9][a-z0-9-]{0,62}\.workers\.dev)\/([A-Za-z0-9_-]{22})(?:#([a-f0-9]{64}))?$/;
  const bytes = n => n >= 1e9 ? (n/1e9).toFixed(2)+' GB' : n >= 1e6 ? (n/1e6).toFixed(1)+' MB' : n >= 1000 ? (n/1000).toFixed(1)+' KB' : n+' B';
  async function drawPairingQr(canvas,value) {
    const {default:{QrCode}} = await import('./vendor/nayuki-qrcode-1.8.0.mjs');
    const qr = QrCode.encodeText(value,QrCode.Ecc.MEDIUM);
    const border = 4, scale = 6;
    const pixels = (qr.size+2*border)*scale;
    canvas.width = canvas.height = pixels;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0,0,pixels,pixels);
    context.fillStyle = '#000';
    for (let row=0; row<qr.size; row++) {
      for (let column=0; column<qr.size; column++) {
        if (qr.getModule(column,row)) context.fillRect((column+border)*scale,(row+border)*scale,scale,scale);
      }
    }
  }
  function openQueue() {
    return new Promise((resolve,reject) => {
      const r = indexedDB.open('aroga-inbox',1);
      r.onupgradeneeded = () => r.result.createObjectStore('queue',{keyPath:'id'});
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
  }
  window.createArogaInbox = ({platform,h,esc,toast,openSheet,closeSheet,heading,icon,onOpen,onSettings,settingsPanel,settingsAction,onWorkspace,onUpgrade,getPairingKey,restorePairedPages}) => {
    const native = platform.inboxNative, installed = platform.android || platform.desktop;
    const device = platform.android ? 'phone' : 'pc';
    let db, connection, jobs = [], items = [], older = [], next, usage, root, content, pollTimer, cooldownTimer, paintTimer;
    let fetcher, pollStarted=0, pollCooldown=0, delay = 5000, seen, latest = 0, failure = '', generation = 0;
    let acceptCloudflareCallback, settingsBody;
    let eventSocket, eventRetry, heartbeat, waitingForPong, eventDelay=2000, visible=true, refreshAgain=false, checkingVisibility=false,eventUnavailable=false;
    let autoSaves=Promise.resolve();
    let refreshButton, liveRefreshTimer, clearing=false, listRevision=0;
    let sendButton, library, matches, query='', filter='all', renderedLibrary;
    const pause = ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const report = err => toast(err.message || String(err));
    const redraw = () => { if (root?.isConnected) draw(); };
    function dbOp(write,fn) {
      return new Promise((resolve,reject) => {
        const tx = db.transaction('queue',write?'readwrite':'readonly'), req = fn(tx.objectStore('queue'));
        tx.oncomplete = () => resolve(req.result);
        tx.onerror = tx.onabort = () => reject(tx.error);
      });
    }
    const persist = job => dbOp(true,table=>table.put(job));
    async function api(path,{method='GET',body,signal,using=connection} = {}) {
      if (!using?.token) throw new Error('Connect Inbox first');
      const headers = {Authorization:'Bearer '+using.token};
      if (body && !(body instanceof Blob) && !(body instanceof Uint8Array)) {
        body = JSON.stringify(body); headers['Content-Type'] = 'application/json';
      }
      const response = await fetch(using.url+'/v1'+path,{method,headers,body,signal,redirect:'error',cache:'no-store'});
      const data = await response.json().catch(()=>({}));
      if (!response.ok) {
        const err = new Error(data.error || 'Inbox request failed ('+response.status+')');
        err.status = response.status;
        const retryAfter=response.headers.get('Retry-After');
        if(retryAfter) err.retryMs=/^\d+$/.test(retryAfter)?Number(retryAfter)*1000:Math.max(0,Date.parse(retryAfter)-Date.now());
        throw err;
      }
      return data;
    }
    function resumePoll(urgent=false) {
      clearTimeout(pollTimer);
      if (!visible || document.hidden || !connection || !navigator.onLine) return;
      if (fetcher || checkingVisibility) {
        refreshAgain=true;
        if(urgent && fetcher && performance.now()-pollStarted>=350) fetcher.abort();
      } else pollTimer=setTimeout(poll,Math.max(0,pollCooldown-Date.now()));
    }
    function finishRefresh() {
      if(refreshButton) {refreshButton.textContent='Refresh';refreshButton.disabled=false;}
    }
    function stopEvents() {
      clearTimeout(eventRetry);
      clearTimeout(liveRefreshTimer);
      liveRefreshTimer=null;
      clearInterval(heartbeat);
      const old=eventSocket;
      eventSocket=null;
      old?.close();
    }
    async function startEvents() {
      if (!visible || document.hidden || !navigator.onLine || !connection || eventSocket) return;
      const using=connection;
      if (!await platform.inboxVisibility().catch(()=>false) || using!==connection || !visible || document.hidden || eventSocket) return;
      clearTimeout(eventRetry);
      const url=new URL('/v1/events',using.url);
      url.protocol=url.protocol==='http:'?'ws:':'wss:';
      const encoded=Array.from(using.token,char=>char.charCodeAt(0).toString(16).padStart(2,'0')).join('');
      const socket=eventSocket=new WebSocket(url,['aroga-events-v1','auth.'+encoded]);
      socket.onopen=()=>{
        if (socket!==eventSocket) return;
        eventDelay=2000;
        if(eventUnavailable) {eventUnavailable=false;drawSettings();}
        waitingForPong=false;
        resumePoll();
        onWorkspace();
        heartbeat=setInterval(()=>{
          if (waitingForPong) return socket.close();
          if (socket.readyState===WebSocket.OPEN) { waitingForPong=true; socket.send('ping'); }
        },45000);
      };
      socket.onmessage=({data})=>{
        if (socket!==eventSocket) return;
        if (data==='inbox' && !clearing && !liveRefreshTimer) {
          liveRefreshTimer=setTimeout(()=>{liveRefreshTimer=null;resumePoll(true);},120);
        }
        else if (data==='workspace') onWorkspace();
        else if (data==='pong') waitingForPong=false;
      };
      socket.onclose=()=>{
        if (socket!==eventSocket) return;
        eventSocket=null;
        if(!eventUnavailable) {eventUnavailable=true;drawSettings();}
        clearInterval(heartbeat);
        resumePoll();
        eventDelay=Math.min(60000,eventDelay*2);
        eventRetry=setTimeout(startEvents,eventDelay);
      };
    }
    async function poll() {
      if (!visible || !connection || document.hidden || fetcher || checkingVisibility || !navigator.onLine) return;
      checkingVisibility=true;
      const foreground=await platform.inboxVisibility().catch(()=>false);
      checkingVisibility=false;
      if (!foreground) {
        finishRefresh();
        pollTimer = setTimeout(poll,10000); return;
      }
      if (!visible || fetcher || !connection || document.hidden) return;
      refreshAgain=false;
      const epoch = generation, controller = new AbortController();
      const revision=listRevision;
      pollStarted=performance.now();
      fetcher = controller;
      try {
        const data = await api('/items',{signal:AbortSignal.any([controller.signal,AbortSignal.timeout(15000)])});
        if (epoch !== generation || controller.signal.aborted || revision!==listRevision) return;
        const fresh = seen ? data.items.filter(row=>row.created >= latest && !seen.has(row.id) && row.device !== device) : [];
        const changed = !usage || failure || usage.used !== data.used || usage.cap !== data.cap ||
          (!data.next&&older.length>0) ||
          JSON.stringify(data.items) !== JSON.stringify(items);
        delay = !seen || fresh.length ? 5000 : Math.min(10000,delay+1000);
        seen = new Set(data.items.map(row=>row.id));
        latest = Math.max(latest,data.items[0]?.created || 0);
        items = data.items; usage = data; failure = '';
        if(!data.next) older=[];
        if (!older.length) next = data.next;
        if (changed) redraw();
        if (platform.desktop && fresh.length && visible && !document.hidden) {
          native('inboxNotify',{name:fresh.length === 1 ? fresh[0].name : fresh.length+' new items'}).catch(console.warn);
          if (platform.localRead('aroga.inboxAutoSave',false)) {
            autoSaves=autoSaves.then(async()=>{
              for (const row of fresh.filter(row=>row.kind !== 'text')) if (epoch===generation) await download(row,'auto');
            }).catch(report);
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          if(err.status===429) pollCooldown=Date.now()+Math.max(10000,err.retryMs||0);
          failure=err.message;delay=10000;redraw();
        }
      } finally {
        fetcher = null;
        if(!refreshAgain) finishRefresh();
        if (visible && connection && !document.hidden) {
          clearTimeout(pollTimer);
          const interval=root?.isConnected && !failure ? (eventSocket?.readyState===WebSocket.OPEN?5000:2500) :
            (eventSocket?.readyState===WebSocket.OPEN&&!failure?30000:delay);
          pollTimer=setTimeout(poll,Math.max(pollCooldown-Date.now(),refreshAgain?0:interval));
        }
      }
    }
    async function enqueue({blob,native:source,name,size,mime,kind='file'}) {
      if (!db) throw new Error('Inbox is still opening. Try again.');
      size = blob?.size ?? size;
      if (!Number.isSafeInteger(size) || size < 0 || size > LIMIT) throw new Error('File exceeds the Inbox limit');
      name = String(name || '').replace(/[\x00-\x1f/\\]/g,'').trim().slice(0,180) || 'Inbox file';
      mime = mime || blob?.type || '';
      const row = {id:crypto.randomUUID(),source,blob,name,size,kind,origin:connection?.url,
        mime:/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(mime) ? mime : 'application/octet-stream',device,status:'queued',sent:0};
      try { await persist(row); }
      catch (err) { if (source) await native('inboxDiscard',{id:source}).catch(console.warn); throw err; }
      jobs.push(row); paintTransfers(); runQueue();
    }
    function enqueueText(text) {
      const blob = new Blob([text],{type:'text/plain'});
      if (blob.size > 32768) throw new Error('Text snippets can be up to 32 KB');
      return enqueue({blob,name:text.trim().split(/\r?\n/)[0].slice(0,90) || 'Text snippet',kind:'text'});
    }
    async function removeLocal(row) {
      await dbOp(true,table=>table.delete(row.id));
      jobs = jobs.filter(job=>job !== row);
      if (row.source) await native('inboxDiscard',{id:row.source}).catch(console.warn);
      paintTransfers();
    }
    const transfers = new Map(), retries = new Map();
    function paintTransfers() {
      if (paintTimer) return;
      paintTimer=setTimeout(()=>{ paintTimer=null; redraw(); },80);
    }
    function runQueue() {
      if (!db || !connection || !navigator.onLine || cooldownTimer) return;
      // Bound native base64 buffers on mobile, especially for multipart uploads.
      const slots = platform.android ? 4 : 6;
      let large = [...transfers.keys()].filter(row=>row.size >= PART).length;
      for (const row of jobs) {
        if (transfers.size >= slots) break;
        if (row.status !== 'queued' || transfers.has(row) || retries.has(row)) continue;
        if (row.origin && row.origin !== connection.url) continue;
        if (row.size >= PART && large >= 2) continue;
        if (row.size >= PART) large++;
        upload(row,connection).catch(report);
      }
    }
    async function upload(row,using) {
      const controller = new AbortController(), transfer = {row,controller};
      transfers.set(row,transfer); paintTransfers();
      const request = (path,method,body) => api(path,{method,body,using,
        signal:AbortSignal.any([controller.signal,AbortSignal.timeout(120000)])});
      try {
        const {id,name,size,kind,mime,device} = row, path = '/uploads/'+id;
        if (!row.origin) { row.origin=using.url; await persist(row); }
        const session = await request('/uploads','POST',{id,name,size,kind,mime,device});
        if (session.state !== 'ready') {
          if (session.partBytes !== PART) throw new Error('Unsupported Inbox part size');
          for (let n=1;n<=Math.max(1,Math.ceil(size/PART));n++) {
            controller.signal.throwIfAborted();
            const offset=(n-1)*PART, end=Math.min(offset+PART,size);
            if (!session.uploaded.includes(n)) {
              const body = row.blob ? row.blob.slice(offset,end) :
                decodePart(await native('inboxRead',{id:row.source,offset,length:end-offset}));
              controller.signal.throwIfAborted();
              const result = await request(path+'/'+n,'PUT',body);
              if (result.state === 'ready') session.state = 'ready';
            }
            row.sent = end;
            const progress = content?.querySelector('[data-job="'+id+'"] progress');
            if (progress) progress.value = end;
          }
          if (session.state !== 'ready') await request(path+'/complete','POST');
        }
        await removeLocal(row); resumePoll();
      } catch (err) {
        if (!transfer.cancel) {
          if (controller.signal.aborted) row.status = 'paused';
          else if (err.code==='INBOX_SOURCE' || (err.status < 500 && ![408,409,429].includes(err.status))) row.status = 'failed';
          else if (err.status===429) {
            clearTimeout(cooldownTimer);
            cooldownTimer=setTimeout(()=>{ cooldownTimer=null; runQueue(); },err.retryMs || 60000);
          } else {
            row.attempts=(row.attempts || 0)+1;
            const delay=Math.min(60000,2000 * 2 ** Math.min(5,row.attempts-1));
            retries.set(row,setTimeout(()=>{ retries.delete(row); runQueue(); },delay));
          }
          row.error = controller.signal.aborted ? 'Paused' : err.message;
          await persist(row).catch(report);
        }
      } finally { transfers.delete(row); paintTransfers(); runQueue(); }
    }
    async function cancel(row) {
      if (!await platform.confirm('Cancel this transfer and remove its queued copy?')) return;
      if (!jobs.includes(row)) return;
      clearTimeout(retries.get(row));
      retries.delete(row);
      const transfer=transfers.get(row);
      if (transfer) { transfer.cancel=true; transfer.controller.abort(); }
      row.status = 'paused';
      await persist(row);
      if (connection && (!row.origin || row.origin === connection.url)) {
        for (let tries=0;;tries++) {
          try { await api('/uploads/'+row.id,{method:'DELETE'}); break; }
          catch (err) {
            if (err.status!==409 || tries===3) throw err;
            await new Promise(resolve=>setTimeout(resolve,500));
          }
        }
      }
      await removeLocal(row); resumePoll(); runQueue();
    }
    async function download(row,mode) {
      try {
        const {url} = await api('/items/'+row.id+'/link',{method:'POST'});
        if (row.kind === 'text') {
          const res = await fetch(url,{cache:'no-store',redirect:'error'});
          if (!res.ok) throw new Error('Could not download text');
          const text = await res.text();
          const box = h('<div><h3>Text snippet</h3><pre class="inbox-snippet"></pre><div class="btns"><button class="btn">Close</button><button class="btn primary">Copy</button></div></div>');
          box.querySelector('pre').textContent = text;
          box.querySelector('.btn').onclick = closeSheet;
          box.querySelector('.primary').onclick = () => navigator.clipboard.writeText(text).then(()=>toast('Text copied')).catch(report);
          openSheet(box);
        } else if (installed) {
          const result=await native('inboxDownload',{url,name:row.name,mime:fileMime(row),mode});
          if (result?.saved && mode !== 'auto') toast(result.gallery?'Saved to Gallery':'Saved '+row.name);
        } else {
          const link = h('<a></a>'); link.href=url; link.download=row.name; link.rel='noopener'; link.click();
        }
      } catch (err) { report(err); }
    }
    function preview(row) {
      if (row.kind==='text') return download(row,'open');
      const mime=fileMime(row), photo=mime.startsWith('image/'), pdf=mime==='application/pdf';
      const box=h(`<div class="inbox-preview"><header><span class="nav-icon">${icon(photo?'image':row.kind==='folder'?'folder':'page')}</span>
        <div class="college-label"><h3>${esc(row.name)}</h3><small>${bytes(row.size)}</small></div>
        <button type="button" class="utility-icon" aria-label="Close preview">${icon('close')}</button></header>
        <p class="menu-note" role="status"></p><div class="inbox-preview-content"></div><div class="btns inbox-preview-actions"></div></div>`);
      const status=box.querySelector('[role=status]'), content=box.querySelector('.inbox-preview-content');
      const controls=box.querySelector('.inbox-preview-actions');
      const abort=new AbortController();
      const current=()=>box.isConnected && !box.closest('#sheetWrap.closing,#sheetWrap.hidden');
      let objectUrl, loadingTask;
      box.querySelector('header button').onclick=closeSheet;
      function addButton(label,mode,primary=false) {
        const button=h(`<button type="button" class="btn${primary?' primary':''}">${label}</button>`);
        button.onclick=async ()=>{
          button.disabled=true;
          try { await download(row,mode); } finally { button.disabled=false; }
        };
        controls.append(button);
      }
      addButton('Save to…','save');
      if (row.kind==='folder' && installed) addButton('Extract folder…','extract');
      if (photo && platform.android) addButton('Save to Gallery','gallery',true);
      if (installed) addButton('Open with…','open',!photo || !platform.android);
      openSheet(box);
      if (!photo && !pdf) { status.textContent='Open or save this file using the options below.'; return; }
      if (row.size>PREVIEW_LIMIT) { status.textContent='Open this large file to view it, or save a copy.'; return; }
      const observer=new MutationObserver(()=>{
        if (current()) return;
        observer.disconnect();
        abort.abort();
        if (objectUrl) URL.revokeObjectURL(objectUrl);
        loadingTask?.destroy().catch(()=>{});
      });
      observer.observe(box.closest('#sheetWrap'),{attributes:true,attributeFilter:['class']});
      observer.observe(box.parentElement,{childList:true});

      const using=connection;
      const cachedThumbnail=photo && thumbnails.get(using?.url+'/'+row.id);
      if(cachedThumbnail) {
        const image=new Image();
        image.alt=row.name;
        image.src=cachedThumbnail;
        content.append(image);
      }

      async function load() {
        status.textContent='Loading preview…';
        const signal=AbortSignal.any([abort.signal,AbortSignal.timeout(30000)]);
        const blob=photo ? await photoBlob(row,using,AbortSignal.timeout(30000)) : await previewBlob(row,using,signal);
        if (!current()) return;
        if (blob.size!==row.size || blob.size>PREVIEW_LIMIT) throw new Error('Invalid preview size');
        if (photo) {
          objectUrl=URL.createObjectURL(blob.slice(0,blob.size,mime));
          const image=new Image();
          image.alt=row.name;
          image.src=objectUrl;
          await image.decode();
          if (current()) { content.replaceChildren(image); status.textContent=''; }
          return;
        }
        const {getDocument,GlobalWorkerOptions}=await import('./vendor/pdfjs/pdf.min.mjs');
        if (!current()) return;
        const assets=new URL('./vendor/pdfjs/',document.baseURI);
        GlobalWorkerOptions.workerSrc=new URL('pdf.worker.min.mjs',assets).href;
        const data=await blob.arrayBuffer();
        if (!current()) return;
        loadingTask=getDocument({data,isEvalSupported:false,useWasm:false,maxImageSize:16000000,cMapPacked:true,
          cMapUrl:new URL('cmaps/',assets).href,standardFontDataUrl:new URL('standard_fonts/',assets).href,
          iccUrl:new URL('iccs/',assets).href,wasmUrl:new URL('wasm/',assets).href});
        const documentPreview=await loadingTask.promise;
        if (!current()) return;
        const canvas=h('<canvas role="img"></canvas>');
        const pages=h('<div class="inbox-preview-pages"><button class="btn">Previous</button><span role="status"></span><button class="btn">Next</button></div>');
        const [previous,next]=pages.querySelectorAll('button'), pageLabel=pages.querySelector('span');
        let pageNumber=1;
        async function renderPage(number) {
          previous.disabled=next.disabled=true;
          try {
            const page=await documentPreview.getPage(number);
            if (!current()) return;
            const size=page.getViewport({scale:1});
            const viewport=page.getViewport({scale:1280/Math.max(size.width,size.height)});
            canvas.width=Math.ceil(viewport.width); canvas.height=Math.ceil(viewport.height);
            await page.render({canvas,viewport,annotationMode:0}).promise;
            pageNumber=number;
            pageLabel.textContent='Page '+pageNumber+' of '+documentPreview.numPages;
            canvas.setAttribute('aria-label','PDF page '+pageNumber);
            status.textContent='';
          } finally {
            previous.disabled=pageNumber===1;
            next.disabled=pageNumber===documentPreview.numPages;
          }
        }
        const onError=()=>{ if (current()) status.textContent='Preview unavailable. You can open the file in another app.'; };
        previous.onclick=()=>renderPage(pageNumber-1).catch(onError);
        next.onclick=()=>renderPage(pageNumber+1).catch(onError);
        await renderPage(pageNumber);
        if (current()) content.append(canvas,pages);
      }
      load().catch(()=>{ if (current()) status.textContent='Preview unavailable. You can still open or save the file.'; });
    }
    async function removeItem(row) {
      const using=connection;
      if (!await platform.confirm('Delete "'+row.name+'" from Inbox on both devices?')) return false;
      if(connection!==using) return false;
      await api('/items/'+row.id,{method:'DELETE',using});
      if(connection!==using) return true;
      forgetItems([row]);
      redraw(); resumePoll();
      return true;
    }
    function forgetItems(rows) {
      const ids=new Set(rows.map(row=>row.id));
      listRevision++;
      items=items.filter(item=>!ids.has(item.id));
      older=older.filter(item=>!ids.has(item.id));
      if(usage) usage.used=Math.max(0,usage.used-rows.reduce((total,row)=>total+row.size,0));
    }
    async function clearInbox() {
      if(clearing || !connection) return;
      if(!navigator.onLine) return toast("You're offline");
      const using=connection;
      const box=h('<div class="action-menu inbox-wizard inbox-clear"><h3>Clear Inbox?</h3><p class="menu-note" data-clear-detail>Checking all shared files and text…</p><p class="menu-note wizard-status" role="status"></p><div class="btns"><button type="button" class="btn">Cancel</button><button type="button" class="btn danger" disabled>Delete all items</button></div></div>');
      const [cancel,confirm]=box.querySelectorAll('button');
      const detail=box.querySelector('[data-clear-detail]'), status=box.querySelector('[role=status]');
      const open=()=>box.isConnected&&!box.closest('#sheetWrap.hidden,#sheetWrap.closing');
      cancel.onclick=closeSheet;
      openSheet(box);
      const selected=new Map();
      try {
        let cursor=null;
        do {
          const suffix=cursor?'?'+new URLSearchParams(cursor):'';
          const page=await api('/items'+suffix,{using,signal:AbortSignal.timeout(15000)});
          if(connection!==using || !open()) return;
          for(const row of page.items) selected.set(row.id,row);
          cursor=page.next;
        } while(cursor);
      } catch(err) {
        if(open()) detail.textContent='Could not check the Inbox. '+err.message;
        return;
      }
      if(!selected.size) {detail.textContent='Inbox is already empty.';return;}
      detail.textContent='Permanently delete '+selected.size+' '+(selected.size===1?'item':'items')+' from the shared Inbox on both devices?';
      confirm.disabled=false;
      confirm.onclick=async()=>{
        if(clearing || connection!==using) return;
        clearing=true;confirm.disabled=true;
        cancel.textContent='Close';
        let deleted=0, lastPaint=0;
        const progress=()=>{
          status.textContent='Deleting '+deleted+' of '+selected.size+'…';
          if(performance.now()-lastPaint>200) {lastPaint=performance.now();redraw();}
        };
        progress();
        try {
          for(const row of selected.values()) {
            for(let retry=0;;retry++) {
              if(connection!==using) throw new Error('The Inbox connection changed.');
              try {
                await api('/items/'+row.id,{method:'DELETE',using,signal:AbortSignal.timeout(15000)});
                break;
              } catch(err) {
                if(retry>=5 || ![409,429].includes(err.status)) throw err;
                const ms=err.status===429?Math.min(60000,Math.max(err.retryMs||0,3000*2**retry)):500;
                status.textContent=err.status===429?'Waiting for Inbox to allow more deletions…':'Waiting for this item…';
                await pause(ms);
              }
            }
            deleted++;
            if(connection===using) forgetItems([row]);
            progress();
          }
          if(open()) closeSheet();
          toast('Cleared '+deleted+' '+(deleted===1?'Inbox item':'Inbox items'));
        } catch(err) {
          const message='Deleted '+deleted+' of '+selected.size+' items. '+err.message;
          if(open()) {status.textContent=message;confirm.hidden=true;}
          else toast(message);
        } finally {clearing=false;redraw();resumePoll(true);}
      };
    }
    function action(label,ic,fn) {
      const button = h(`<button class="mi ${ic==='trash'?'danger':''}"><span class="ic">${icon(ic)}</span><span>${esc(label)}</span></button>`);
      button.onclick = fn; return button;
    }
    function done(box,label='Done') {
      const row = h(`<div class="btns"><button class="btn">${esc(label)}</button></div>`);
      row.firstElementChild.onclick = closeSheet; box.append(row); openSheet(box);
    }
    async function cleanup() {
      const {items:old} = await api('/items?oldest=1');
      const box = h('<div class="action-menu"><h3>Clean up old items</h3><p class="menu-note">Deleting an item frees space on both devices.</p></div>');
      if (!old.length) box.append(h('<p class="panel-empty">No finished items to remove. Check the upload queue for interrupted transfers.</p>'));
      for (const row of old.slice(0,20)) {
        const button = action(row.name+' · '+bytes(row.size),'trash',()=>removeItem(row).then(yes=>{ if (yes) button.remove(); }).catch(report));
        box.append(button);
      }
      done(box);
    }
    async function saveConnection(candidate,isOpen) {
      const url = new URL(candidate.url);
      if (!(url.protocol === 'https:' || (!platform.android && url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) ||
        url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw new Error('Enter the HTTPS address of your Worker');
      const config = {url:url.origin,token:candidate.token.trim()};
      if (!/^[!-~]{32,256}$/.test(config.token)) throw new Error('Enter a valid Inbox token');
      if (jobs.some(job=>job.origin && job.origin !== config.url)) throw new Error('Finish or cancel queued transfers before changing servers');
      const data = await api('/items',{using:config,signal:AbortSignal.timeout(15000)});
      if (!Array.isArray(data.items)) throw new Error('That address did not return an Inbox.');
      if (!isOpen()) return false;
      await native('inboxConnect',config);
      fetcher?.abort(); stopEvents();
      finishRefresh();
      connection=config; generation++; seen=null; latest=0; usage=data; items=data.items; older=[]; next=data.next; failure='';
      pollCooldown=0;
      redraw(); drawSettings(); resumePoll(); startEvents(); onWorkspace(); runQueue();
      return true;
    }
    async function redeemPairingCode(value) {
      const match = PAIRING_CODE.exec(value);
      if (!match) throw new Error('Enter the complete pairing code from your other device.');
      const url='https://'+match[1];
      if (jobs.some(job=>job.origin && job.origin !== url)) throw new Error('Finish or cancel queued transfers before changing servers.');
      const response=await fetch(url+'/v1/pair/redeem',{method:'POST',body:JSON.stringify({code:match[2]}),
        headers:{'Content-Type':'application/json'},cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000)});
      const data=await response.json().catch(()=>({}));
      if (!response.ok || typeof data.token !== 'string') throw new Error(data.error || 'Could not pair this device.');
      return {config:{url,token:data.token},workspaceKey:match[3]};
    }
    function showManualPhoneConnection(using) {
      const box=h('<div class="action-menu inbox-wizard"><h3>Connect your phone with a URL and token</h3><ol class="wizard-instructions"><li>On your phone, open <strong>Inbox → Connect</strong>.</li><li>Choose <strong>Use my Worker URL and token</strong>.</li><li>Enter the address and Inbox token shown here, then tap <strong>Check connection</strong>.</li></ol><label class="field"><span>Worker URL</span><input type="url" readonly></label><label class="field"><span>Inbox token</span><input type="password" readonly autocomplete="off"></label><div class="btns wizard-actions"><button class="btn">Done</button><button class="btn primary">Show token</button></div></div>');
      const [url,token]=box.querySelectorAll('input');
      url.value=using.url;
      const forget=new MutationObserver(()=>{
        if (!box.isConnected || box.closest('#sheetWrap.hidden,#sheetWrap.closing')) {
          token.value='';
          token.type='password';
          forget.disconnect();
        }
      });
      box.querySelector('.btn').onclick=closeSheet;
      box.querySelector('.primary').onclick=event=>{
        const reveal=token.type==='password';
        token.value=reveal?using.token:'';
        token.type=reveal?'text':'password';
        event.currentTarget.textContent=reveal?'Hide token':'Show token';
      };
      openSheet(box);
      forget.observe(box.closest('#sheetWrap'),{attributes:true,attributeFilter:['class']});
      forget.observe(box.parentElement,{childList:true});
    }
    async function showPairingCode(trigger=document.getElementById('sheet').firstElementChild) {
      const using=connection;
      if (!using) return;
      const workspaceKey=getPairingKey?.(using.url);
      const fromSheet=trigger?.closest('#sheetWrap');
      const current=()=>connection===using && trigger?.isConnected && (fromSheet
        ? !fromSheet.matches('.hidden,.closing') : document.getElementById('sheetWrap').classList.contains('hidden'));
      if (!new URL(using.url).hostname.endsWith('.workers.dev')) return showManualPhoneConnection(using);
      try {
        const {code} = await api('/pair',{method:'POST',using,signal:AbortSignal.timeout(15000)});
        if (!current()) return;
        const box = h('<div class="action-menu inbox-wizard"><h3>Connect your phone</h3><p class="menu-note">On your phone, open <strong>Inbox → Scan QR code</strong> and point the camera here.</p><canvas class="inbox-pair-qr" role="img" aria-label="One-time Inbox pairing QR code"></canvas><p class="menu-note">Keep this code private. The connection code works once and expires after five minutes.</p><details class="inbox-pair-manual"><summary>Show code for manual entry</summary><label class="field"><span>One-time pairing code</span><textarea rows="2" readonly spellcheck="false"></textarea></label><button class="btn">Copy code</button></details><div class="btns wizard-actions"><button class="btn">Done</button><button class="btn primary">New code</button></div></div>');
        const field=box.querySelector('textarea');
        field.value=new URL(using.url).hostname+'/'+code+(workspaceKey?'#'+workspaceKey:'');
        box.querySelector('.menu-note').append(workspaceKey
          ? ' Your Inbox and synced pages will restore automatically.'
          : ' This code connects Inbox. Turn on Page sync here to include your pages.');
        const canvas=box.querySelector('canvas');
        try {
          await drawPairingQr(canvas,field.value);
        } catch {
          canvas.replaceWith(h('<p class="menu-note">The QR code could not be shown. Use the manual code below.</p>'));
          box.querySelector('details').open=true;
        }
        if (!current()) return;
        field.onclick=()=>field.select();
        box.querySelector('.wizard-actions .btn').onclick=closeSheet;
        box.querySelector('.primary').onclick=async event=>{
          const control=event.currentTarget;
          control.disabled=true;
          try { await showPairingCode(); } finally {control.disabled=false;}
        };
        box.querySelector('details .btn').onclick=()=>navigator.clipboard.writeText(field.value).then(()=>toast('Pairing code copied')).catch(report);
        openSheet(box);
      } catch (err) {
        if (!current()) return;
        if (err.status===404 || err.status===405) onUpgrade();
        else report(err);
      }
    }
    function connect(scanNow=false) {
      const {authorization,exchange,requestWith,deploy,tokenTemplate,newDraft} = window.arogaCloudflareSetup;
      const box=h('<div class="action-menu inbox-wizard"><p class="menu-note wizard-step"></p><h3 tabindex="-1"></h3><p class="menu-note wizard-help"></p><div class="wizard-body"></div><p class="menu-note wizard-status" role="status" aria-live="polite"></p><div class="btns wizard-actions"></div></div>');
      const counter=box.querySelector('.wizard-step'), title=box.querySelector('h3');
      const help=box.querySelector('.wizard-help'), body=box.querySelector('.wizard-body');
      const status=box.querySelector('.wizard-status'), buttons=box.querySelector('.wizard-actions');
      const isOpen=()=>box.isConnected && !box.closest('#sheetWrap.hidden,#sheetWrap.closing');
      let bundle, accountRequest;
      const note=text=>{status.textContent=text;};
      function button(label,run,primary=false,container=buttons) {
        const control=h('<button type="button" class="btn"></button>');
        control.textContent=label;
        control.classList.toggle('primary',primary);
        control.onclick=async ()=>{
          control.disabled=true;
          try { await run(); } catch (err) { if (isOpen()) note(err.message); }
          finally {control.disabled=false;}
        };
        container.append(control);
        return control;
      }
      const cancel=()=>{
        acceptCloudflareCallback=null;
        accountRequest=null;
        body.replaceChildren();
        closeSheet();
      };
      function screen(step,total,label,detail,back) {
        acceptCloudflareCallback=null;
        counter.textContent='Step '+step+' of '+total;
        title.textContent=label;
        help.textContent=detail;
        body.replaceChildren();
        buttons.replaceChildren();
        button(back?'Back':'Close',back || cancel);
        note('');
        if (isOpen()) title.focus({preventScroll:true});
      }
      function submitForm(form,label,submit) {
        form.id='inbox-wizard-form';
        const control=button(label,()=>{},true);
        control.type='submit';
        control.setAttribute('form',form.id);
        control.onclick=null;
        form.onsubmit=async event=>{
          event.preventDefault();
          if (control.disabled) return;
          control.disabled=true;
          try { await submit(); } catch (err) { if (isOpen()) note(err.message); }
          finally {control.disabled=false;}
        };
        body.append(form);
      }
      function example(text) {
        const hint=h('<p class="menu-note wizard-example">Example only <code></code></p>');
        hint.querySelector('code').textContent=text;
        return hint;
      }
      function choose() {
        accountRequest=null;
        if (platform.android) {
          screen(1,3,'Connect to your computer','On your computer, open Aroga → Inbox → Connect your phone.');
          counter.textContent='';
          button('Scan QR code',scan,true);
          body.append(action('Enter a pairing code','link',()=>pair()));
          body.append(action('Use my Worker URL and token','link',manual));
          return;
        }
        screen(1,6,'Connect Inbox','First time? Choose Set up a new Inbox. If Inbox is already working on another device, choose pairing.');
        if (installed) {
          body.append(action('Set up a new Inbox','settings',async event=>{
            event.currentTarget.disabled=true;
            const launch=event.currentTarget;
            try {
              note('Loading setup…');
              const result=await fetch('./inbox-worker.json');
              if (!result.ok) throw new Error();
              bundle=await result.json();
              if (typeof bundle.source !== 'string' || !bundle.source) throw new Error();
              if (isOpen() && launch.isConnected) authorize();
            } catch { if (isOpen() && launch.isConnected) note('Cloudflare setup is unavailable in this build.'); }
            finally {launch.disabled=false;}
          }));
          body.append(action('Pair with another device','link',pair));
        }
        body.append(action('Use my Worker URL and token','link',manual));
      }
      async function verify(candidate,total,retry,afterSave) {
        if (!isOpen()) return;
        screen(total,total,'Checking the connection','Aroga is checking that this device can open Inbox.');
        try {
          if (!await saveConnection(candidate,isOpen)) return;
          await afterSave?.();
          if (!isOpen()) return;
          accountRequest=null;
          const handoff=platform.desktop && new URL(candidate.url).protocol==='https:';
          screen(total,total,'Inbox connected',handoff
            ? 'Your computer is ready. Continue on your phone to share files between both devices.'
            : 'This device is ready to send and receive.');
          buttons.replaceChildren();
          button('Done',cancel,!handoff);
          if (handoff) button('Connect your phone',showPairingCode,true);
        } catch (err) {
          if (!isOpen()) return;
          note(err.message === 'Failed to fetch' && total===6 ? 'The Worker may still be starting. Try again in a few seconds.' : err.message);
          button('Try again',retry || (()=>verify(candidate,total,undefined,afterSave)),true);
          button('Start over',choose);
        }
      }
      function manual() {
        accountRequest=null;
        screen(2,3,'Connect an existing Inbox','Enter the address and token for your Inbox Worker.',choose);
        const form=h('<form><label class="field"><span>Worker URL</span><input name="url" type="url" required></label><p class="menu-note">In Cloudflare, open <strong>Workers &amp; Pages → aroga-inbox → Settings → Domains &amp; Routes</strong>. Copy the workers.dev address and include https://.</p><label class="field"><span>Inbox token</span><input name="token" type="password" autocomplete="off" required minlength="32" maxlength="256"></label><p class="menu-note">Use the <code>INBOX_TOKEN</code> you saved when the Worker was set up. Cloudflare hides its value after it is saved. If another device is already connected, you can go back and pair using its one-time code.</p></form>');
        form.querySelector('input').closest('label').nextElementSibling.after(example('https://aroga-inbox.your-name.workers.dev'));
        form.append(example('7b2a9c41… (paste your full token)'));
        form.elements.namedItem('url').value=connection?.url || '';
        submitForm(form,'Check connection',()=>{
          const candidate={url:form.elements.namedItem('url').value.trim(),token:form.elements.namedItem('token').value};
          form.elements.namedItem('token').value='';
          return verify(candidate,3,manual);
        });
      }
      async function finishPairing({config,workspaceKey}) {
        if (!isOpen()) return;
        screen(1,1,'Connecting your device','Checking your Inbox connection.');
        counter.textContent='';
        try {
          if (!await saveConnection(config,isOpen)) return;
          const restoring=workspaceKey && await restorePairedPages?.(workspaceKey);
          closeSheet();
          if (!root?.isConnected) onOpen();
          toast(restoring?'Connected. Restoring synced pages…':'Inbox connected');
        } catch (err) {
          if (!isOpen()) return;
          note(err.message);
          button('Try again',()=>finishPairing({config,workspaceKey}),true);
        }
      }
      async function scan() {
        screen(1,1,'Scan the code','Point your camera at the QR code on your computer.',choose);
        counter.textContent='';
        try {
          const code=await native('inboxScanPairingCode');
          if (!isOpen()) return;
          if (!code) return choose();
          if (!PAIRING_CODE.test(code)) throw new Error('Scan the QR code shown under Connect your phone in Aroga.');
          note('Connecting…');
          await finishPairing(await redeemPairingCode(code));
        } catch (err) {
          if (!isOpen()) return;
          choose();
          note(err.message);
        }
      }
      function pair() {
        screen(1,1,'Enter the pairing code','Copy the one-time code shown on the other device.',choose);
        counter.textContent='';
        const form=h('<form><label class="field"><span>Pairing code</span><input required autocomplete="off" spellcheck="false" maxlength="240"></label></form>');
        submitForm(form,'Connect',async ()=>{
          note('Connecting…');
          await finishPairing(await redeemPairingCode(form.querySelector('input').value.trim()));
        });
      }
      function authorize(useToken=!bundle.clientId) {
        accountRequest=null;
        screen(2,6,'Authorize Cloudflare',useToken
          ? 'Create a temporary setup token in Cloudflare and paste it here once.'
          : 'Sign in on Cloudflare and grant Aroga permission to set up your Inbox.',choose);
        if (useToken) {
          const form=h('<form><label class="field"><span>Cloudflare setup token</span><input type="password" required autocomplete="off" spellcheck="false"></label></form>');
          const field=form.querySelector('input');
          button('Open Cloudflare',()=>platform.openCloudflare(tokenTemplate),false,body);
          body.append(h('<ol class="wizard-instructions"><li>Click <strong>Open Cloudflare</strong> and sign in. The token form opens with permissions filled in.</li><li>Under <strong>Account Resources</strong>, choose the account you want to use for Inbox.</li><li>Under <strong>Token expiration</strong>, choose <strong>7 days</strong>. Click <strong>Continue to summary → Create token</strong>.</li><li>Copy the token Cloudflare shows. Return to Aroga, paste it below, and click <strong>Continue</strong>.</li></ol>'));
          form.append(example('cfut_AbC… (paste the full token)'));
          submitForm(form,'Continue',async ()=>{
            const bearer=field.value.trim();
            field.value='';
            if (!/^[!-~]{20,4096}$/.test(bearer)) throw new Error('Enter the setup token issued by Cloudflare.');
            await loadAccounts(bearer,()=>isOpen() && form.isConnected);
          });
          return;
        }
        const signIn=button('Sign in to Cloudflare',async ()=>{
          const session=await authorization(bundle.clientId);
          if (!isOpen() || !signIn.isConnected) return;
          acceptCloudflareCallback=async value=>{
            if (!isOpen() || !signIn.isConnected || new URL(value).searchParams.get('state') !== session.state) return;
            acceptCloudflareCallback=null;
            try {
              const bearer=await exchange(native,session,value);
              if (bearer) await loadAccounts(bearer,()=>isOpen() && signIn.isConnected);
            } catch (err) { if (isOpen() && signIn.isConnected) note(err.message); }
          };
          await platform.openCloudflare(session.url);
          if (signIn.isConnected) note('Finish in your browser. Aroga will continue when you return.');
        },true);
        button('Use a setup token',()=>authorize(true));
      }
      async function loadAccounts(bearer,current) {
        note('Finding your Cloudflare accounts…');
        const request=requestWith(native,bearer);
        const accounts=await request('/accounts?per_page=50');
        if (!current()) return;
        if (!Array.isArray(accounts) || !accounts.length) throw new Error('No Cloudflare accounts are available. Check your account permissions.');
        accountRequest=request;
        screen(3,6,'Confirm your Cloudflare account','Use the same account you selected while creating the token or granting access. Choose the account name you see in your Cloudflare dashboard, then click Set up Inbox.',authorize);
        const form=h('<form></form>');
        const accountField=h('<label class="field"><span>Cloudflare account</span><select required></select></label>');
        const select=accountField.querySelector('select');
        for (const account of accounts) {
          const option=document.createElement('option');
          option.value=account.id;
          option.textContent=account.name;
          select.append(option);
        }
        if (accounts.length>1) form.append(accountField);
        else {
          const display=h('<p class="menu-note"></p>');
          display.textContent=accounts[0].name;
          form.append(display);
        }
        submitForm(form,'Set up Inbox',()=>provision(select.value,accounts.find(account=>account.id===select.value).name));
      }
      async function provision(id,accountName) {
        if (jobs.some(job=>job.origin)) throw new Error('Finish or cancel queued transfers before setting up a different Inbox.');
        const request=accountRequest;
        const progress=(step,detail)=>{
          if (isOpen()) screen(step,6,step===4?'Preparing private storage':'Publishing Inbox',detail);
        };
        progress(4,'Checking private storage for '+accountName+'…');
        try {
          let draft=await native('inboxSetupDraft',{id});
          if (!draft) {
            draft=newDraft();
            await native('inboxSetupDraft',{id,mode:'write',...draft});
          }
          if (!isOpen()) return;
          const candidate=await deploy(request,id,bundle.source,draft,progress);
          await verify(candidate,6,undefined,()=>native('inboxSetupDraft',{id,mode:'clear'}).catch(()=>{}));
        } catch (err) {
          if (!isOpen()) return;
          note(err.message);
          if (err.code==='inbox-exists') {
            button('Pair with another device',pair,true);
            button('Use Worker URL and token',manual);
          } else if (err.code===10042) {
            body.append(h('<ol class="wizard-instructions"><li>Click <strong>Open R2 in Cloudflare</strong>.</li><li>On the R2 Overview page, follow Cloudflare’s prompts to activate R2 for this account.</li><li>Return to Aroga and click <strong>Try again</strong>. Aroga will set up the bucket.</li></ol>'));
            button('Open R2 in Cloudflare',()=>platform.openCloudflare('https://dash.cloudflare.com/?'+new URLSearchParams({to:'/'+id+'/r2/overview'})),true);
            button('Try again',()=>provision(id,accountName));
          } else if (err.status===401 || err.status===403) {
            button('Authorize again',()=>authorize(),true);
          } else button('Try again',()=>provision(id,accountName),true);
        }
      }
      choose();
      openSheet(box);
      if (scanNow===true) scan();
    }
    function drawSettings() {
      if (!settingsBody?.isConnected) return;
      const link = settingsPanel('Connection');
      const status = h(`<p class="settings-note"><strong>${connection?'Connected on this device':'Not connected'}</strong>${connection ? `<small>${esc(connection.url)}</small>` : ''}</p>`);
      link.append(status,settingsAction('link',connection?'Change connection':'Connect',
        connection?'Switch to a different Inbox':'Set up or join an Inbox',connect));
      if(connection && eventUnavailable && installed)
        link.append(settingsAction('up','Update Inbox Worker','Enable instant refresh and page sync',onUpgrade));
      if (platform.desktop && connection && new URL(connection.url).protocol==='https:') {
        const pair = settingsAction('monitor','Connect your phone','Show a QR code to pair your phone',async () => {
          pair.disabled=true;
          try { await showPairingCode(pair); } finally { pair.disabled=false; }
        });
        link.append(pair);
      }
      settingsBody.replaceChildren(link);
      if (platform.desktop) {
        const downloads=settingsPanel('Downloads');
        const label = h('<label class="shortcut-choice settings-switch"><span><strong>Auto-save incoming files</strong><small>Save new files to your chosen folder</small></span><input type="checkbox"></label>');
        const check = label.querySelector('input');
        check.checked=platform.localRead('aroga.inboxAutoSave',false);
        check.onchange=()=>platform.localWrite('aroga.inboxAutoSave',check.checked);
        let folderChanged=false;
        const folder = settingsAction('folder','Auto-save folder','Downloads/Aroga',async () => {
          folder.disabled=true;
          try {
            const path=await native('inboxSaveFolder');
            if (path) { folderChanged=true; caption.textContent=path; toast('Folder selected'); }
          } catch (err) { report(err); }
          finally { folder.disabled=false; }
        });
        const caption = folder.querySelector('small');
        downloads.append(label,folder);
        settingsBody.append(downloads);
        native('inboxDownloadFolder').then(path=>{ if (folder.isConnected && path && !folderChanged) caption.textContent=path; }).catch(()=>{});
      }
      if (connection) {
        const devicePanel=settingsPanel('This device');
        const disconnect=settingsAction('close','Disconnect this device','Files stay in your shared Inbox',async () => {
          const using=connection;
          disconnect.disabled=true;
          try {
            if (!await platform.confirm('Disconnect this device from Inbox? Your shared files will stay in Inbox.') || connection!==using) return;
            await native('inboxDisconnect'); connection=null; generation++; fetcher?.abort(); for (const transfer of transfers.values()) transfer.controller.abort(); stopEvents(); onWorkspace();
            clearTimeout(pollTimer); items=[]; older=[]; next=null; usage=null; failure='';
            redraw(); drawSettings();
            settingsBody.querySelector('.settings-row')?.focus({preventScroll:true});
          } catch (err) { report(err); }
          finally { disconnect.disabled=false; }
        });
        disconnect.classList.add('settings-danger');
        devicePanel.append(disconnect);
        settingsBody.append(devicePanel);
      }
    }
    function renderSettings(body) {
      settingsBody=h('<div></div>');
      body.append(settingsBody);
      drawSettings();
    }
    function sendText() {
      const box = h('<form><h3>Send text or a link</h3><label class="field"><span>Text</span><textarea rows="5" required></textarea></label><div class="btns"><button type="button" class="btn">Cancel</button><button class="btn primary">Send</button></div></form>');
      box.querySelector('[type=button]').onclick=closeSheet;
      box.onsubmit=async e=>{
        e.preventDefault();
        try { const text=box.querySelector('textarea').value.trim(); if (text) { await enqueueText(text); closeSheet(); } }
        catch (err) { report(err); }
      };
      openSheet(box);
    }
    async function pick(kind) {
      if (installed) {
        for (const row of await native('inboxPick',{kind}) || []) await enqueue(row).catch(report);
      } else {
        if (kind==='folder') return toast('Choose folders in the installed app');
        const input=h('<input type="file" multiple>');
        if (kind==='photo') input.accept='image/*';
        input.onchange=()=>Promise.all([...input.files].map(blob=>enqueue({blob,name:blob.name,kind}))).catch(report);
        input.click();
      }
    }
    function panel(title) {return h(`<section class="utility-panel"><header class="panel-head"><h2>${title}</h2></header></section>`);}
    function draw() {
      content.replaceChildren();
      sendButton.disabled=!connection;
      refreshButton.disabled=!connection || refreshButton.textContent==='Refreshing…';
      if (!connection) {
        const button=h('<button class="btn primary"></button>');
        button.textContent=platform.android?'Scan QR code':'Connect';
        button.onclick=()=>connect(platform.android);
        content.append(button);
        if(platform.android) {
          const other=h('<button class="btn">Other ways to connect</button>');
          other.onclick=()=>connect();
          const actions=h('<div class="btns"></div>');
          actions.append(button,other);
          content.append(actions);
        }
      }
      if (usage) {
        const meter=h(`<div class="inbox-meter"><label>Storage <strong>${bytes(usage.used)} / ${bytes(usage.cap)}</strong>
          <progress value="${usage.used}" max="${usage.cap}"></progress></label></div>`);
        const full=usage.used>=usage.cap || jobs.some(job=>job.error?.includes('Storage full'));
        if (full || usage.used/usage.cap>=.8) {
          const button=h(`<button class="chip">${full?'Storage full · ':''}Clean up old items</button>`);
          button.onclick=()=>cleanup().catch(report); meter.append(button);
        }
        content.append(meter);
      }
      if (failure) content.append(h(`<p class="panel-empty" role="status">${esc(failure)}</p>`));
      if (jobs.length) {
        const queue=panel('Transfers');
        queue.querySelector('.panel-head').append(h(`<span class="panel-count">${jobs.length}</span>`));
        for (const row of jobs) {
          const transferring=transfers.has(row);
          const el=h(`<div class="inbox-row" data-job="${row.id}"><div class="college-label"><strong>${esc(row.name)}</strong>
            <small>${esc(transferring?'Uploading':row.error || 'Waiting to upload')} · ${bytes(row.size)}</small>
            <progress aria-label="Upload progress" value="${row.sent}" max="${Math.max(1,row.size)}"></progress></div>
            <button class="chip">Cancel</button></div>`);
          el.querySelector('button').onclick=()=>cancel(row).catch(report);
          if (transferring || row.status!=='queued' || row.error) {
            const button=h(`<button class="chip">${transferring?'Pause':'Retry'}</button>`);
            button.onclick=()=> {
              if (transferring) transfers.get(row)?.controller.abort();
              else {
                row.status='queued'; row.error=''; row.attempts=0; clearTimeout(retries.get(row)); retries.delete(row);
                persist(row).then(runQueue).catch(report);
              }
            };
            el.append(button);
          }
          queue.append(el);
        }
        content.append(queue);
      }
      drawLibrary();
    }
    const selected=new Map();
    let selecting=false, batch, bar;
    function resetSelection() {
      selecting=false;
      selected.clear();
      batch=null;
    }
    function toggle(row) {
      selecting=true;
      batch=null;
      if(selected.has(row.id)) selected.delete(row.id);
      else selected.set(row.id,row);
      drawLibrary();
    }
    async function prepareSelection(save=false) {
      const using=connection, pending=[...selected.values()];
      const current={id:crypto.randomUUID(),done:0,count:pending.length};
      batch=current;
      drawSelection();
      async function worker() {
        while(pending.length && batch===current && using===connection) {
          const row=pending.shift();
          const {url}=await api('/items/'+row.id+'/link',{method:'POST',using,signal:AbortSignal.timeout(15000)});
          if(batch!==current || using!==connection) return;
          const name=row.kind==='text'?row.name.slice(0,120)+'.txt':row.name;
          await native('inboxDownload',{url,name,mode:'drag',batch:current.id});
          current.done++;
          if(batch===current) drawSelection();
        }
      }
      try {
        await Promise.all(Array.from({length:4},worker));
        if(save && batch===current && using===connection) await saveSelection();
      }
      catch(err) {
        if(batch===current) { batch=null; drawSelection(); report(err); }
      }
    }
    async function saveSelection() {
      if(!batch) return prepareSelection(true);
      const current=batch;
      if(current.saving || current.done!==current.count) return;
      current.saving=true;
      drawSelection();
      try {
        const count=await native('inboxSaveSelection',{batch:current.id,count:current.count});
        if(count) {
          toast('Saved '+count+(count===1?' file':' files'));
          if(batch===current) {resetSelection();drawLibrary();}
        }
      } catch(err) { report(err); }
      finally { current.saving=false; if(batch===current) drawSelection(); }
    }
    function beginDrag() {
      if(batch && batch.done===batch.count)
        native('inboxDrag',{batch:batch.id,count:batch.count}).catch(report);
    }
    function bindSelection(button,row) {
      let timer,start;
      button.onpointerdown=e=>{
        if(e.button!==0) return;
        start=e;
        timer=setTimeout(()=>{ start=null; toggle(row); },450);
      };
      const stop=()=>{ clearTimeout(timer); start=null; };
      button.onpointerup=button.onpointerleave=button.onpointercancel=stop;
      button.onpointermove=e=>{
        if(!start || Math.hypot(e.clientX-start.clientX,e.clientY-start.clientY)<6) return;
        stop();
        if(e.buttons===1 && selected.has(row.id)) beginDrag();
      };
      button.onclick=e=>selecting || e.ctrlKey ? toggle(row) : preview(row);
      if(selecting) {
        button.setAttribute('aria-pressed',String(selected.has(row.id)));
        button.prepend(h('<span class="inbox-check" aria-hidden="true"></span>'));
      }
    }
    function drawSelection() {
      bar.hidden=!selecting;
      library.classList.toggle('selecting',selecting);
      if(!selecting) return;
      const [all,save,prepare,drag,cancel]=bar.querySelectorAll('button');
      bar.querySelector('strong').textContent=selected.size+' selected';
      all.onclick=async()=>{
        const using=connection;
        all.disabled=true;
        try {
          while(next && selecting && using===connection) {
            const cursor=next;
            const result=await api('/items?'+new URLSearchParams(cursor),{using,signal:AbortSignal.timeout(15000)});
            if(!selecting || using!==connection || cursor!==next) return;
            older.push(...result.items); next=result.next;
          }
          if(!selecting || using!==connection) return;
          batch=null;
          for(const row of [...items,...older].filter(matchesFilter)) selected.set(row.id,row);
          drawLibrary();
        } catch(err) { report(err); }
        finally {all.disabled=false;}
      };
      const ready=batch && batch.done===batch.count;
      prepare.hidden=!!ready;
      prepare.disabled=!selected.size || !!batch;
      prepare.textContent=batch?'Preparing '+batch.done+' / '+batch.count:'Prepare for drag';
      prepare.onclick=()=>prepareSelection();
      save.disabled=!selected.size || !!batch && (!ready || batch.saving);
      save.textContent=batch?.saving?'Saving…':'Save to folder…';
      save.onclick=saveSelection;
      drag.hidden=!ready;
      drag.onpointerdown=e=>{ if(e.button===0){e.preventDefault();beginDrag();} };
      drag.onclick=()=>toast('Hold and drag this button into a Windows folder');
      cancel.onclick=()=>{resetSelection();drawLibrary();};
    }
    function matchesFilter(row) {
      return row.name.toLocaleLowerCase().includes(query) &&
        (filter==='all' || (filter==='received' && row.device!==device) ||
         (filter==='sent' && row.device===device) ||
         (filter==='photos' && fileMime(row).startsWith('image/')));
    }
    const thumbnails=new Map(), thumbnailRows=new WeakMap(), thumbnailQueue=[];
    let thumbnailLoads=0;
    const thumbnailObserver=new IntersectionObserver(entries=>{
      for(const entry of entries) {
        if(!entry.isIntersecting) continue;
        thumbnailObserver.unobserve(entry.target);
        thumbnailQueue.push(entry.target);
      }
      loadThumbnails();
    });
    function loadThumbnails() {
      while(thumbnailLoads<3 && thumbnailQueue.length) {
        const slot=thumbnailQueue.shift();
        const {row,using}=thumbnailRows.get(slot);
        if(!slot.isConnected || using!==connection) continue;
        const key=using.url+'/'+row.id;
        const cached=thumbnails.get(key);
        if(cached) {
          showThumbnail(slot,cached);
          continue;
        }
        thumbnailLoads++;
        makeThumbnail(row,using).then(src=>{
          thumbnails.set(key,src);
          if(thumbnails.size>160) thumbnails.delete(thumbnails.keys().next().value);
          if(slot.isConnected && using===connection) showThumbnail(slot,src);
        }).catch(()=>{}).finally(()=>{
          thumbnailLoads--;
          loadThumbnails();
        });
      }
    }
    function showThumbnail(slot,src) {
      const image=document.createElement('img');
      image.alt='';
      image.src=src;
      slot.replaceChildren(image);
    }
    const photoCache=new Map(), photoRequests=new Map();
    let cachedPhotoBytes=0;
    async function previewBlob(row,using,signal) {
      const {url}=await api('/items/'+row.id+'/link',{method:'POST',using,signal});
      const response=await fetch(url,{cache:'no-store',redirect:'error',signal});
      if(!response.ok) throw new Error('Could not download preview');
      const blob=await response.blob();
      if(blob.size!==row.size || blob.size>PREVIEW_LIMIT) throw new Error('Invalid preview size');
      return blob;
    }
    function photoBlob(row,using,signal) {
      const key=using?.url+'/'+row.id;
      const cached=photoCache.get(key);
      if(cached) {
        photoCache.delete(key);
        photoCache.set(key,cached);
        return cached;
      }
      if(photoRequests.has(key)) return photoRequests.get(key);
      const request=previewBlob(row,using,signal).then(blob=>{
        photoCache.set(key,blob);
        cachedPhotoBytes+=blob.size;
        while(cachedPhotoBytes>PREVIEW_LIMIT || photoCache.size>24) {
          const oldest=photoCache.keys().next().value;
          cachedPhotoBytes-=photoCache.get(oldest).size;
          photoCache.delete(oldest);
        }
        return blob;
      }).finally(()=>photoRequests.delete(key));
      photoRequests.set(key,request);
      return request;
    }
    async function makeThumbnail(row,using) {
      const blob=await photoBlob(row,using,AbortSignal.timeout(20000));
      const image=await createImageBitmap(blob.slice(0,blob.size,fileMime(row)));
      try {
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=80;
        const side=Math.min(image.width,image.height);
        canvas.getContext('2d').drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,80,80);
        return canvas.toDataURL('image/webp',0.78);
      } finally { image.close(); }
    }
    function drawLibrary() {
      const rows=[...new Map([...items,...older].map(row=>[row.id,row])).values()];
      library.hidden=!connection;
      const clear=library.querySelector('.inbox-clear-button');
      clear.hidden=!rows.length;
      clear.disabled=clearing;
      if(platform.desktop) {
        if(!connection) resetSelection();
        drawSelection();
        library.querySelector('[data-select]').hidden=selecting || !rows.length;
        clear.hidden=selecting || !rows.length;
      }
      const signature=JSON.stringify([rows,next,query,filter,!!usage,!!failure,selecting,[...selected.keys()]]);
      if(signature===renderedLibrary) return;
      renderedLibrary=signature;
      thumbnailObserver.disconnect();
      thumbnailQueue.length=0;
      matches.replaceChildren();
      const displayed=rows.filter(matchesFilter);
      let previousDay;
      for (const row of displayed) {
        const day=new Date(row.created).toLocaleDateString(undefined,{dateStyle:'medium'});
        if(day!==previousDay) {
          const heading=h('<h3 class="inbox-day"></h3>');heading.textContent=day;
          matches.append(heading);previousDay=day;
        }
        const photo=fileMime(row).startsWith('image/');
        const iconName=row.kind==='folder'?'folder':photo?'image':'page';
        const item=h(`<div class="inbox-row inbox-item"><button class="inbox-item-main"><span class="nav-icon">${icon(iconName)}</span><span class="college-label"><strong>${esc(row.name)}</strong>
          <small>${row.device==='phone'?'From phone':'From PC'} · ${bytes(row.size)} · ${new Date(row.created).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'})}</small></span></button>
          <button class="utility-icon" aria-label="Item options for ${esc(row.name)}">${icon('more')}</button></div>`);
        const main=item.querySelector('.inbox-item-main');
        if(photo && row.size<=PREVIEW_LIMIT) {
          const slot=main.querySelector('.nav-icon');
          slot.classList.add('inbox-thumbnail');
          thumbnailRows.set(slot,{row,using:connection});
          thumbnailObserver.observe(slot);
        }
        if(platform.desktop) {
          bindSelection(main,row);
          item.querySelector('.utility-icon').hidden=selecting;
        }
        else main.onclick=()=>preview(row);
        item.querySelector('.utility-icon').onclick=()=>{
          const box=h(`<div class="action-menu"><h3>${esc(row.name)}</h3></div>`);
          const run=mode=>()=>{closeSheet();download(row,mode);};
          if (row.kind==='text') box.append(action('Read and copy','page',run('open')));
          else {
            box.append(action('Preview',photo?'image':'page',()=>preview(row)),action('Save to…','down',run('save')));
            if (photo && platform.android) box.append(action('Save to Gallery','image',run('gallery')));
            if (installed) box.append(action('Open with…','arrow',run('open')));
            if (row.kind==='folder' && installed) box.append(action('Extract folder…','folder',run('extract')));
          }
          box.append(action('Delete item','trash',()=>removeItem(row).then(yes=>{ if(yes) closeSheet(); }).catch(report)));
          done(box,'Cancel');
        };
        matches.append(item);
      }
      if (!displayed.length) {
        const empty=h('<p class="panel-empty" role="status"></p>');
        empty.textContent=query||filter!=='all'?(next?'No matches yet. Load older items to keep looking.':'No matching items.'):
          usage?'No items in Inbox.':failure?'Refresh to try again.':'Loading Inbox…';
        matches.append(empty);
      }
      if (next) {
        const more=h('<button class="panel-action">Load older items</button>');
        more.onclick=async()=>{
          more.disabled=true;
          const revision=listRevision,using=connection;
          try {
            const result=await api('/items?'+new URLSearchParams(next),{using});
            if(revision!==listRevision || connection!==using) {more.disabled=false;return;}
            older.push(...result.items); next=result.next; redraw();
          } catch (err) { report(err); more.disabled=false; }
        };
        matches.append(more);
      }
    }
    function render(view) {
      root=h('<div class="utility-page inbox-page"></div>');
      root.append(heading('archive','Inbox','Files and text between your phone and PC'));
      const controls=h(`<div class="inbox-toolbar"><button class="btn primary inbox-send-button">${icon('plus')} <span>Send</span></button>
        <div><button class="btn">Refresh</button><button class="utility-icon" aria-label="Inbox settings" title="Inbox settings">${icon('settings')}</button></div></div>`);
      const [send,refresh,settings]=controls.querySelectorAll('button');
      sendButton=send;refreshButton=refresh;
      send.onclick=()=>{
        const box=h('<div class="action-menu"><h3>Send to Inbox</h3></div>');
        for(const [name,ic,kind] of [['File','page','file'],['Folder','folder','folder'],['Photo','image','photo'],['Text or link','link','text']]) {
          box.append(action(name,ic,()=>{
            if(kind==='text') sendText();
            else {closeSheet();pick(kind).catch(report);}
          }));
        }
        done(box,'Cancel');
      };
      refresh.onclick=()=>{
        if(!navigator.onLine) return toast("You're offline");
        refresh.disabled=true;refresh.textContent='Refreshing…';resumePoll(true);startEvents();
      };
      settings.onclick=onSettings;
      if(platform.desktop && connection && new URL(connection.url).protocol==='https:') {
        const phone=h('<button class="btn">Connect your phone</button>');
        phone.onclick=async ()=>{
          phone.disabled=true;
          try { await showPairingCode(phone); } finally { phone.disabled=false; }
        };
        settings.before(phone);
      }
      content=h('<div></div>');
      library=panel('Files and text');
      const clear=h(`<button type="button" class="chip inbox-clear-button">${icon('trash')} <span>Clear Inbox</span></button>`);
      clear.onclick=()=>clearInbox().catch(report);
      library.querySelector('.panel-head').append(clear);
      const filters=h(`<div class="inbox-filters"><label>${icon('search')}<input type="search" aria-label="Find files or text" placeholder="Find files or text"></label>
        <div role="group" aria-label="Filter Inbox">${[['all','All'],['received','Received'],['sent','Sent'],['photos','Photos']].map(([value,label])=>
          `<button type="button" class="chip" data-filter="${value}" aria-pressed="${filter===value}">${label}</button>`).join('')}</div></div>`);
      const search=filters.querySelector('input');
      search.value=query;
      search.oninput=()=>{query=search.value.trim().toLocaleLowerCase();drawLibrary();};
      filters.querySelectorAll('[data-filter]').forEach(button=>button.onclick=()=>{
        filter=button.dataset.filter;
        filters.querySelectorAll('[data-filter]').forEach(item=>item.setAttribute('aria-pressed',String(item===button)));
        drawLibrary();
      });
      matches=h('<div></div>');renderedLibrary=null;
      library.append(filters);
      resetSelection();
      if(platform.desktop) {
        const select=h('<button class="chip" data-select>Select</button>');
        clear.before(select);
        select.onclick=()=>{selecting=true;drawLibrary();};
        bar=h('<div class="inbox-selection"><strong aria-live="polite"></strong><button class="chip">Select all</button><button class="btn primary">Save to folder…</button><button class="chip">Prepare for drag</button><button class="btn primary" data-drag hidden>Drag to folder</button><button class="chip">Cancel</button></div>');
        library.append(bar);
      }
      library.append(matches);
      root.append(controls,content,library); view.replaceChildren(root); draw(); resumePoll(true); startEvents();
    }
    async function init() {
      db=await openQueue();
      jobs=await dbOp(false,table=>table.getAll());
      try { connection=await native('inboxConfig'); } catch (err) { failure=err.message; }
      if (!connection?.token) connection=null;
      await platform.onCloudflareCallback(value=>acceptCloudflareCallback?.(value));
      platform.onInboxSource(async ({items,text})=>{
        try { for (const row of items || []) await enqueue(row).catch(report); if (text) await enqueueText(text); if (!root?.isConnected) onOpen(); }
        catch (err) { report(err); }
      },report);
      platform.onInboxOpen(onOpen);
      platform.onLifecycle(visible=>{
        setVisible(visible);
      });
      window.addEventListener('online',()=>{resumePoll();startEvents();onWorkspace();runQueue();});
      window.addEventListener('offline',()=>{clearTimeout(pollTimer);fetcher?.abort();stopEvents();finishRefresh();onWorkspace();});
      window.addEventListener('focus',()=>{
        if(root?.isConnected) {resumePoll(true);startEvents();}
      });
      document.addEventListener('paste',event=>{
        if (!platform.desktop || !root?.isConnected || event.target.closest('input,textarea,[contenteditable="true"]')) return;
        const photo=[...(event.clipboardData?.files || [])].find(file=>file.type.startsWith('image/'));
        if (photo) { event.preventDefault(); enqueue({blob:photo,name:photo.name || 'Clipboard image.png',kind:'photo'}).catch(report); }
      });
      resumePoll(); startEvents(); onWorkspace(); runQueue(); redraw(); drawSettings();
    }
    function setVisible(active) {
      const changed=visible!==active;
      visible=active;
      if (active && changed) {resumePoll();startEvents();onWorkspace();}
      else if (!active) {clearTimeout(pollTimer);fetcher?.abort();stopEvents();}
    }
    return {init,render,renderSettings,connection:()=>connection,reconnectEvents:()=>{stopEvents();startEvents();resumePoll();},setOpen:open=>{
      if (platform.desktop) native('inboxDropEnabled',{enabled:open}).catch(console.warn);
    }};
  };
})();
