import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import vm from 'node:vm';

const source=await readFile(new URL('../../app/www/workspace-sync.js',import.meta.url),'utf8');
const empty=()=>({pages:{},order:[],daily:{},college:{classes:[],work:[]}});
const page=(id,title,blocks=[])=>({id,title,updated:1,parentId:null,blocks});
const block=(id,text)=>({id,type:'text',text});
const add=(work,row)=>{work.pages[row.id]=row;work.order.push(row.id);};
const copy=structuredClone;
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));

function server() {
  let body, revision=0, saved=0;
  const fetch=async(url,options)=>{
    const old=Number(new URL(url).searchParams.get('revision'));
    if(options.method==='PUT') {
      const candidate=await options.body.arrayBuffer();
      if(old!==revision) return Response.json({error:'Workspace changed'},{status:409});
      body=candidate;revision++;saved=Date.now();
      return Response.json({revision,saved});
    }
    const headers={'X-Aroga-Revision':String(revision),'X-Aroga-Saved-At':String(saved)};
    return !revision || old===revision ? new Response(null,{status:204,headers}) : new Response(body,{headers});
  };
  return {fetch,rev:()=>revision,bytes:()=>body};
}

function device(remote,current=empty(),storage=new Map()) {
  const window={}, navigator={onLine:true};
  vm.runInNewContext(source,{window,navigator,document:{hidden:false},crypto,Blob,Response,AbortSignal,AbortController,URL,
    CompressionStream,DecompressionStream,TextEncoder,TextDecoder,Uint8Array,setTimeout,clearTimeout,
    fetch:async(url,options)=>{
      if(!navigator.onLine) throw new TypeError('Offline');
      return remote.fetch(url,options);
    }});
  const connection={url:'https://test.workers.dev',token:'mock-token'};
  let workspace=current,status,editing=false;
  const db={get:async key=>copy(storage.get(key)),set:async(key,value)=>{storage.set(key,copy(value));}};
  const sync=window.createArogaWorkspaceSync({db,connection:()=>connection,snapshot:()=>copy(workspace),validate:copy,
    canApply:()=>!editing,onStatus:value=>{status=value;},
    apply:async(next,key,value)=>{if(next) workspace=copy(next);await db.set(key,value);}});
  sync.init();
  async function eventually(check) {
    for(let i=0;i<150;i++) {
      if(check()) return;
      await wait(20);
    }
    assert.fail('Unexpected sync state: '+JSON.stringify(status));
  }
  return {sync,workspace:()=>workspace,storage,eventually,status:()=>status,
    offline:()=>{navigator.onLine=false;sync.refresh();},
    online:()=>{navigator.onLine=true;sync.refresh();},
    edit:fn=>{fn(workspace);sync.changed();},
    editing:value=>{editing=value;sync.refresh();},
    stop:()=>sync.lifecycle(false)};
}

test('two devices preserve offline edits, merge independent blocks, and keep recovery copies',async()=>{
  const endpoint=server(), original=empty(), desktop=empty();
  add(original,page('course','My private university notes',[block('a','Block A'),block('b','Block B')]));
  add(desktop,page('old','Existing PC note'));
  const phone=device(endpoint,original), pc=device(endpoint,desktop);
  const key=phone.sync.newKey();
  try {
    await phone.sync.configure(key,'start');
    await phone.eventually(()=>phone.status()?.kind==='synced');
    assert.ok(!Buffer.from(endpoint.bytes()).includes('My private university notes'));
    await pc.sync.configure(key,'join',false);
    await pc.eventually(()=>pc.status()?.kind==='synced');
    assert.equal(pc.workspace().pages.course.title,'My private university notes');
    assert.equal(pc.sync.settings().conflict.pages.old.title,'Existing PC note');
    phone.offline();
    await phone.eventually(()=>phone.status()?.kind==='offline');
    phone.edit(w=>{w.pages.course.blocks[0].text='Edited offline on phone';});
    pc.edit(w=>{w.pages.course.blocks[1].text='Edited on PC';});
    await pc.eventually(()=>endpoint.rev()===2 && pc.status()?.kind==='synced');
    phone.online();
    await phone.eventually(()=>endpoint.rev()===3 && phone.status()?.kind==='synced');
    pc.sync.refresh();
    await pc.eventually(()=>pc.workspace().pages.course.blocks[0].text==='Edited offline on phone');
    assert.equal(phone.workspace().pages.course.blocks[1].text,'Edited on PC');
    phone.offline();
    phone.edit(w=>{w.pages.course.blocks[0].text='Phone conflict';});
    pc.edit(w=>{w.pages.course.blocks[0].text='PC conflict';});
    await pc.eventually(()=>endpoint.rev()===4);
    phone.online();
    await phone.eventually(()=>endpoint.rev()===5 && phone.status()?.kind==='synced');
    assert.equal(phone.workspace().pages.course.blocks[0].text,'Phone conflict');
    assert.equal(phone.sync.settings().conflict.pages.course.blocks[0].text,'PC conflict');
  } finally {phone.stop();pc.stop();}
});

test('wrong keys and joining an uninitialized workspace never replace data',async()=>{
  const endpoint=server(), own=empty(), original=empty();
  add(own,page('local','Keep my pages'));
  add(original,page('remote','Private shared page'));
  const phone=device(endpoint,original), pc=device(endpoint,own);
  try {
    await pc.sync.configure(pc.sync.newKey(),'join');
    await pc.eventually(()=>pc.status()?.kind==='error');
    assert.equal(endpoint.rev(),0);
    await phone.sync.configure(phone.sync.newKey(),'start');
    await phone.eventually(()=>phone.status()?.kind==='synced');
    pc.sync.refresh();
    await pc.eventually(()=>pc.status()?.message.includes('does not unlock'));
    assert.equal(pc.workspace().pages.local.title,'Keep my pages');
    assert.equal(endpoint.rev(),1);
  } finally {phone.stop();pc.stop();}
});
