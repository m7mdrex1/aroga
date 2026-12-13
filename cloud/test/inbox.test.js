import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';

const token = randomBytes(32).toString('hex');
const cap = 502_000_000;
const partBytes = 8*1024*1024;
const worker = new Miniflare(convertV4MiniflareOptions({workers:[{
  name:'inbox-test',
  modules:true, scriptPath:fileURLToPath(new URL('../src/index.js',import.meta.url)), compatibilityDate:'2026-11-25',
  bindings:{INBOX_TOKEN:token,STORAGE_CAP_BYTES:String(cap),MAX_FILE_BYTES:'500000000',RETENTION_DAYS:'30',ALLOWED_ORIGINS:'http://tauri.localhost'},
  durableObjects:{INBOX:{className:'Inbox',useSQLite:true}},
  r2Buckets:['FILES'],
  ratelimits:{INBOX_RATE:{namespace_id:'1',simple:{limit:1000,period:60}}}
}]}));
before(async()=>{ await worker.ready; });
after(async()=>{ await worker.dispose(); });
function req(path,{method='GET',body,bearer=token,extra={}}={}) {
  const headers = new Headers(extra);
  if (bearer) headers.set('Authorization','Bearer '+bearer);
  if (Buffer.isBuffer(body)) headers.set('Content-Length',String(body.length));
  else if (body) { headers.set('Content-Type','application/json'); body=JSON.stringify(body); }
  return worker.dispatchFetch(new URL(path,'http://worker.test'),{method,headers,body});
}
async function ok(response) {
  const value = await response;
  assert.ok(value.ok, value.status+' '+(!value.ok ? await value.text() : ''));
  return value.json();
}
const create = meta => req('/v1/uploads',{method:'POST',body:meta});
const put = (id,n,body) => req('/v1/uploads/'+id+'/'+n,{method:'PUT',body});
const finish = id => ok(req('/v1/uploads/'+id+'/complete',{method:'POST'}));
const remove = id => ok(req('/v1/items/'+id,{method:'DELETE'}));
const link = async id => (await ok(req('/v1/items/'+id+'/link',{method:'POST'}))).url;
const metadata = (name,size,kind='file',device='pc') => ({id:randomUUID(),name,size,kind,device,
  mime:kind==='text'?'text/plain':kind==='folder'?'application/zip':'application/octet-stream'});

test('live Inbox events require authorization and arrive when a transfer is ready',async()=>{
  const request=secret=>worker.dispatchFetch('http://worker.test/v1/events',{headers:{
    Upgrade:'websocket',Origin:'http://tauri.localhost',
    'Sec-WebSocket-Protocol':'aroga-events-v1, auth.'+Buffer.from(secret).toString('hex')
  }});
  assert.equal((await request('x'.repeat(64))).status,401);
  const response=await request(token);
  assert.equal(response.status,101);
  assert.equal(response.headers.get('sec-websocket-protocol'),'aroga-events-v1');
  const ws=response.webSocket;
  ws.accept();
  const messages=[];
  ws.addEventListener('message',event=>messages.push(event.data));
  try {
    const data=Buffer.from('event test');
    const item=metadata('event test',data.length);
    await ok(create(item));await ok(put(item.id,1,data));await finish(item.id);
    for(let i=0;i<20&&!messages.length;i++) await new Promise(resolve=>setTimeout(resolve,25));
    assert.deepEqual(messages,['inbox']);
    await remove(item.id);
  } finally {ws.close(1000);}
});

test('workspace stores opaque data across SQLite chunks and rejects stale or unauthorized writes',async()=>{
  const path='/v1/workspace?revision=';
  const putWorkspace=(rev,body,bearer=token)=>req(path+rev,{method:'PUT',body,bearer});
  const blank=await req(path+0);
  assert.equal(blank.status,204);
  assert.equal(blank.headers.get('x-aroga-revision'),'0');
  assert.equal((await putWorkspace(0,Buffer.alloc(30),null)).status,401);
  const first=Buffer.alloc(1_200_000,27), second=Buffer.alloc(1_100_000,12);
  const writes=await Promise.all([putWorkspace(0,first),putWorkspace(0,second)]);
  assert.deepEqual(writes.map(r=>r.status).sort(),[200,409]);
  const won=writes[0].ok?first:second;
  const shared=await req(path+0);
  assert.equal(shared.headers.get('x-aroga-revision'),'1');
  assert.deepEqual(Buffer.from(await shared.arrayBuffer()),won);
  assert.equal((await req(path+1)).status,204);
  assert.equal((await ok(putWorkspace(1,Buffer.alloc(30,5)))).revision,2);
});

test('rejects an incorrect token and accepts the installed desktop origin',async()=>{
  assert.equal((await req('/v1/items',{bearer:randomBytes(32).toString('hex')})).status,401);
  assert.equal((await req('/v1/items',{bearer:null})).status,401);
  assert.equal((await req('/v1/items',{extra:{Origin:'https://example.invalid'}})).status,403);
  const result=await req('/v1/items',{extra:{Origin:'http://tauri.localhost'}});
  assert.equal(result.headers.get('Access-Control-Allow-Origin'),'http://tauri.localhost');
  assert.equal((await result.json()).retentionDays,30);
});

test('pairing links are created by connected devices and consumed exactly once',async()=>{
  const method='POST';
  assert.equal((await req('/v1/pair',{method,bearer:null})).status,401);
  const {code,expiresIn}=await ok(req('/v1/pair',{method}));
  assert.match(code,/^[A-Za-z0-9_-]{22}$/);
  assert.equal(expiresIn,300);
  const redeem = code => req('/v1/pair/redeem',{method,body:{code},bearer:null});
  assert.equal((await redeem('x'.repeat(22))).status,404);
  const responses = await Promise.all([redeem(code),redeem(code)]);
  assert.deepEqual(responses.map(res=>res.status).sort(),[200,404]);
  assert.equal((await responses.find(res=>res.ok).json()).token,token);
});

test('one-megabyte file and text round-trip without sharing the bearer',async()=>{
  for (const [body,kind] of [[randomBytes(1_000_000),'file'],[Buffer.from('Read https://example.com/'), 'text']]) {
    const item=metadata(kind,body.length,kind,'phone');
    await ok(create(item)); await ok(put(item.id,1,body)); await finish(item.id);
    const url=await link(item.id);
    assert.ok(!url.includes(token));
    assert.equal((await req(url.replace(/signature=.*/,'signature=bad'),{bearer:null})).status,401);
    const result=await req(url,{bearer:null});
    assert.equal(result.status,200);
    assert.deepEqual(Buffer.from(await result.arrayBuffer()),body);
    await remove(item.id);
  }
});

test('500 MB multipart interruption, resume and storage reservations',async()=>{
  const item=metadata('large.bin',500_000_000);
  assert.deepEqual((await ok(create(item))).uploaded,[]);
  assert.equal((await create(metadata('will-not-fit.bin',3_000_000))).status,507);
  assert.equal((await put(item.id,1,Buffer.alloc(10))).status,400);
  const expected=createHash('sha256');
  let n=1;
  for (let offset=0;offset<item.size;offset+=partBytes,n++) {
    const body=Buffer.alloc(Math.min(partBytes,item.size-offset),n);
    expected.update(body);
    await ok(put(item.id,n,body));
    if (n===3) {
      assert.equal((await req('/v1/uploads/'+item.id+'/complete',{method:'POST'})).status,409);
      assert.deepEqual((await ok(create(item))).uploaded,[1,2,3]);
    }
  }
  assert.equal((await finish(item.id)).size,item.size);
  assert.equal((await finish(item.id)).id,item.id);
  const url=await link(item.id), download=await req(url,{bearer:null});
  assert.equal(download.status,200);
  const actual=createHash('sha256');
  for await (const chunk of download.body) actual.update(chunk);
  assert.equal(actual.digest('hex'),expected.digest('hex'));
  const range=await req(url,{bearer:null,extra:{Range:'bytes=499999999-'}});
  assert.equal(range.status,206);
  assert.equal((await range.arrayBuffer()).byteLength,1);
  assert.equal((await ok(req('/v1/items'))).used,item.size);
  await remove(item.id);
  assert.equal((await ok(req('/v1/items'))).used,0);
});
