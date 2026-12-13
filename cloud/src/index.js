const encoder = new TextEncoder();
const ID = /^[a-f0-9-]{36}$/;
const PART_BYTES = 8 * 1024 * 1024;
const MAX_STORAGE = 9_000_000_000;
const MONTHLY_A = 900_000;
const MONTHLY_B = 9_000_000;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const PAIR_TTL = 5 * 60_000;
const PAIR_CODE = /^[A-Za-z0-9_-]{22}$/;
const WORKSPACE_LIMIT = 24 * 1024 * 1024;
const WORKSPACE_CHUNK = 512 * 1024;
const EVENT_PROTOCOL = 'aroga-events-v1';

class HttpError extends Error {
  constructor(status,message) { super(message); this.status = status; }
}
function number(value,fallback,min,max) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n >= min && n <= max ? n : fallback;
}
function settings(env) {
  const cap = number(env.STORAGE_CAP_BYTES,MAX_STORAGE,1,MAX_STORAGE);
  return {cap,partBytes:PART_BYTES,retentionDays:number(env.RETENTION_DAYS,30,1,365),
    maxBytes:Math.min(cap,number(env.MAX_FILE_BYTES,1_000_000_000,1,MAX_STORAGE))};
}
const reply = (data,status = 200) => Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
function error(err) {
  if (err instanceof HttpError) return reply({error:err.message},err.status);
  return reply({error:'Inbox storage is temporarily unavailable. Try again.'},503);
}
async function smallJson(request) {
  const reader = request.body?.getReader();
  if (!reader) throw new HttpError(400,'Expected JSON');
  const decoder = new TextDecoder();
  let text = '', bytes = 0;
  while (true) {
    const {value,done} = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 8192) { await reader.cancel(); throw new HttpError(413,'Metadata is too large'); }
    text += decoder.decode(value,{stream:true});
  }
  try { return JSON.parse(text + decoder.decode()); }
  catch { throw new HttpError(400,'Invalid JSON'); }
}
const keyFor = async secret => crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify']);
const sign = async (key,text) => new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(text))).toHex();
async function authed(request,secret,key) {
  const auth = request.headers.get('Authorization') || '';
  if (!/^Bearer [\x21-\x7e]{32,256}$/.test(auth)) return false;
  // Compare a fixed-size MAC so token length and matching prefixes are not observable.
  const presented = await sign(key,auth.slice(7));
  return crypto.subtle.verify('HMAC',key,Uint8Array.fromHex(presented),encoder.encode(secret));
}
function endpoints(env) { return env.INBOX.getByName('aroga'); }
function cors(response,origin) {
  const headers = new Headers(response.headers);
  if (origin) headers.set('Access-Control-Allow-Origin',origin);
  headers.set('Vary','Origin');
  headers.set('Access-Control-Expose-Headers','Content-Length, Content-Range, Content-Disposition, Retry-After, X-Aroga-Revision, X-Aroga-Saved-At');
  return new Response(response.body,{status:response.status,headers});
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const origin = request.headers.get('Origin');
    if (origin && !env.ALLOWED_ORIGINS.split(',').includes(origin)) return reply({error:'Origin is not allowed'},403);
    try {
      if (!url.pathname.startsWith('/v1/')) throw new HttpError(404,'Inbox endpoint not found');
      if (request.method === 'OPTIONS') return cors(new Response(null,{status:204,headers:{
        'Access-Control-Allow-Methods':'GET, POST, PUT, DELETE, OPTIONS',
        'Access-Control-Allow-Headers':'Authorization, Content-Type, Range',
        'Access-Control-Max-Age':'600'
      }}),origin);
      if (!(await env.INBOX_RATE.limit({key:request.headers.get('CF-Connecting-IP') || 'local'})).success)
        throw new HttpError(429,'Too many requests. Please wait and retry.');
      const token = env.INBOX_TOKEN;
      if (typeof token !== 'string' || !/^[\x21-\x7e]{32,256}$/.test(token)) throw new HttpError(503,'Inbox is not configured');
      const key = await keyFor(token);
      if (request.method === 'GET' && url.pathname === '/v1/events' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
        const protocols = request.headers.get('Sec-WebSocket-Protocol')?.split(/,\s*/) || [];
        const encoded = protocols.find(value => /^auth\.[a-f0-9]{64,512}$/.test(value))?.slice(5);
        if (!protocols.includes(EVENT_PROTOCOL) || !encoded || encoded.length%2) throw new HttpError(401,'Incorrect Inbox token');
        const presented = String.fromCharCode(...Uint8Array.fromHex(encoded));
        if (!/^[\x21-\x7e]{32,256}$/.test(presented) ||
          !await crypto.subtle.verify('HMAC',key,Uint8Array.fromHex(await sign(key,presented)),encoder.encode(token)))
          throw new HttpError(401,'Incorrect Inbox token');
        return await endpoints(env).fetch('https://internal.invalid/internal/events',{headers:{Upgrade:'websocket'}});
      }
      if (request.method === 'POST' && url.pathname === '/v1/pair/redeem') {
        const {code} = await smallJson(request) || {};
        if (typeof code !== 'string' || !PAIR_CODE.test(code)) throw new HttpError(400,'Invalid pairing code');
        const hash = await sign(key,'pair:'+code);
        const result = await endpoints(env).fetch('https://internal.invalid/internal/pair/redeem',{
          method:'POST',body:JSON.stringify({hash})
        });
        if (!result.ok) return cors(result,origin);
        return cors(reply({token}),origin);
      }
      const download = request.method === 'GET' && url.pathname.match(/^\/v1\/download\/([a-f0-9-]{36})$/);
      if (download) {
        const expires = Number(url.searchParams.get('expires')), signature = url.searchParams.get('signature') || '';
        if (!Number.isSafeInteger(expires) || expires < Date.now() || expires > Date.now()+5*60_000 ||
          !/^[a-f0-9]{64}$/.test(signature) ||
          !await crypto.subtle.verify('HMAC',key,Uint8Array.fromHex(signature),encoder.encode('download:'+download[1]+':'+expires)))
          throw new HttpError(401,'Download link has expired');
      } else if (!await authed(request,token,key)) throw new HttpError(401,'Incorrect Inbox token');
      if (request.method === 'POST' && url.pathname === '/v1/pair') {
        const code = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))))
          .replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
        const hash = await sign(key,'pair:'+code);
        const result = await endpoints(env).fetch('https://internal.invalid/internal/pair',{
          method:'POST',body:JSON.stringify({hash})
        });
        if (!result.ok) return cors(result,origin);
        return cors(reply({code,expiresIn:PAIR_TTL/1000}),origin);
      }
      const link = request.method === 'POST' && url.pathname.match(/^\/v1\/items\/([a-f0-9-]{36})\/link$/);
      if (link) {
        const status = await endpoints(env).fetch(new Request(url.origin+'/v1/items/'+link[1],{method:'GET'}));
        if (!status.ok) return cors(status,origin);
        const expires = Date.now()+5*60_000;
        const signature = await sign(key,'download:'+link[1]+':'+expires);
        return cors(reply({url:url.origin+'/v1/download/'+link[1]+'?expires='+expires+'&signature='+signature}),origin);
      }
      return cors(await endpoints(env).fetch(request),origin);
    } catch (err) { return cors(error(err),origin); }
  },
  scheduled(_event,env,ctx) {
    ctx.waitUntil(endpoints(env).fetch('https://internal.invalid/internal/sweep',{method:'POST'}));
  }
};

export class Inbox {
  constructor(ctx,env) {
    this.ctx = ctx;
    this.db = ctx.storage.sql;
    this.bucket = env.FILES;
    this.config = settings(env);
    this.busy = new Set();
    this.db.exec(`CREATE TABLE IF NOT EXISTS items (
      id TEXT PRIMARY KEY, state TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL,
      kind TEXT NOT NULL, mime TEXT NOT NULL, device TEXT NOT NULL, created INTEGER NOT NULL,
      updated INTEGER NOT NULL, upload TEXT
    )`);
    this.db.exec('CREATE INDEX IF NOT EXISTS by_created ON items(state,created)');
    this.db.exec(`CREATE TABLE IF NOT EXISTS parts (
      id TEXT NOT NULL, number INTEGER NOT NULL, etag TEXT NOT NULL, PRIMARY KEY(id,number)
    )`);
    this.db.exec('CREATE TABLE IF NOT EXISTS budget (month TEXT PRIMARY KEY, a INTEGER NOT NULL, b INTEGER NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS pairing (hash TEXT PRIMARY KEY, expires INTEGER NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS workspace (id INTEGER PRIMARY KEY, rev INTEGER NOT NULL, saved INTEGER NOT NULL)');
    this.db.exec('CREATE TABLE IF NOT EXISTS workspace_chunks (part INTEGER PRIMARY KEY, data BLOB NOT NULL)');
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
  }
  announce(event) {
    for (const socket of this.ctx.getWebSockets()) {
      try { socket.send(event); } catch {}
    }
  }
  webSocketMessage(socket,_message) { socket.close(1008,'Events are read-only'); }
  webSocketClose(socket,code,reason) { socket.close(code,reason); }
  webSocketError(socket) { socket.close(1011,'Connection error'); }
  async workspace(request,url) {
    const known = number(url.searchParams.get('revision'),-1,0,Number.MAX_SAFE_INTEGER);
    if (known < 0) throw new HttpError(400,'Invalid workspace revision');
    const current = () => this.db.exec('SELECT rev,saved FROM workspace WHERE id=1').toArray()[0] || {rev:0,saved:0};
    if (request.method === 'GET') {
      const {rev,saved} = current();
      const headers = {'X-Aroga-Revision':String(rev),'X-Aroga-Saved-At':String(saved),'Cache-Control':'no-store'};
      if (!rev || known === rev) return new Response(null,{status:204,headers});
      const chunks = this.db.exec('SELECT data FROM workspace_chunks ORDER BY part').toArray();
      const stream = new ReadableStream({pull(controller) {
        const chunk = chunks.shift();
        if (chunk) controller.enqueue(new Uint8Array(chunk.data));
        else controller.close();
      }});
      return new Response(stream,{headers:{...headers,'Content-Type':'application/octet-stream'}});
    }
    if (request.method !== 'PUT') throw new HttpError(405,'Method not allowed');
    if (known !== current().rev) throw new HttpError(409,'Workspace changed. Refresh and retry.');
    const length = number(request.headers.get('Content-Length'),-1,29,WORKSPACE_LIMIT);
    if (length < 0) throw new HttpError(413,'Workspace exceeds the sync size limit.');
    const reader=request.body?.getReader();
    if (!reader) throw new HttpError(400,'Expected encrypted workspace');
    const data=new Uint8Array(length);
    let offset=0;
    while (true) {
      const {value,done}=await reader.read();
      if (done) break;
      if (offset+value.length>length) { await reader.cancel(); throw new HttpError(413,'Workspace exceeds the sync size limit.'); }
      data.set(value,offset); offset+=value.length;
    }
    if (offset!==length) throw new HttpError(400,'Workspace upload is incomplete');
    const rev=known+1, saved=Date.now();
    this.ctx.storage.transactionSync(() => {
      if (current().rev!==known) throw new HttpError(409,'Workspace changed. Refresh and retry.');
      this.db.exec('DELETE FROM workspace_chunks');
      for(let start=0;start<length;start+=WORKSPACE_CHUNK)
        this.db.exec('INSERT INTO workspace_chunks VALUES (?,?)',start,data.slice(start,start+WORKSPACE_CHUNK).buffer);
      this.db.exec('INSERT OR REPLACE INTO workspace VALUES (1,?,?)',rev,saved);
    });
    this.announce('workspace');
    return reply({revision:rev,saved});
  }
  row(id) { return this.db.exec('SELECT * FROM items WHERE id = ?',id).toArray()[0]; }
  used() { return this.db.exec('SELECT COALESCE(SUM(size),0) AS size FROM items').one().size; }
  budget(kind) {
    const month = new Date().toISOString().slice(0,7);
    this.db.exec('INSERT OR IGNORE INTO budget VALUES (?,0,0)',month);
    const row = this.db.exec('SELECT a,b FROM budget WHERE month=?',month).one();
    if (row[kind] >= (kind === 'a' ? MONTHLY_A : MONTHLY_B)) throw new HttpError(429,'Monthly Inbox storage operations are paused');
    this.db.exec(kind === 'a' ? 'UPDATE budget SET a=a+1 WHERE month=?' : 'UPDATE budget SET b=b+1 WHERE month=?',month);
  }
  public(row) {
    const {id,name,size,kind,mime,device,created} = row;
    return {id,name,size,kind,mime,device,created};
  }
  session(row) {
    const uploaded = this.db.exec('SELECT number FROM parts WHERE id=? ORDER BY number',row.id).toArray().map(p=>p.number);
    return {id:row.id,state:row.state,uploaded,partBytes:PART_BYTES};
  }
  async locked(id,fn) {
    if (this.busy.has(id)) throw new HttpError(409,'An operation is still in progress. Try again.');
    this.busy.add(id);
    try { return await fn(); } finally { this.busy.delete(id); }
  }
  async create(request) {
    const {id,name,size,kind,mime,device} = await smallJson(request) || {};
    if (typeof id !== 'string' || !ID.test(id) || typeof name !== 'string' || !name.trim() || name.length > 240 || /[\u0000-\u001f/\\]/.test(name) ||
      !Number.isSafeInteger(size) || size < 0 || !['file','folder','photo','text'].includes(kind) ||
      !['phone','pc'].includes(device) || typeof mime !== 'string' || mime.length > 100 || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/i.test(mime))
      throw new HttpError(400,'Invalid upload details');
    if (size > this.config.maxBytes || (kind === 'text' && size > 32768)) throw new HttpError(413,'File exceeds the Inbox size limit');
    return this.locked(id,async () => {
      const existing = this.row(id);
      if (existing) {
        if (existing.size !== size || existing.kind !== kind || existing.name !== name) throw new HttpError(409,'Upload details do not match');
        if (existing.state !== 'starting') return reply(this.session(existing));
      } else {
        this.ctx.storage.transactionSync(() => {
          const used = this.used();
          if (used >= this.config.cap || used + size > this.config.cap) throw new HttpError(507,'Storage full. Remove older items to free space.');
          if (this.db.exec('SELECT COUNT(*) AS size FROM items').one().size >= 5000)
            throw new HttpError(507,'Storage full. Remove older items to free space.');
          const now = Date.now();
          this.db.exec('INSERT INTO items VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)',id,'starting',name,size,kind,mime,device,now,now);
        });
      }
      // Small files (including empty files) use one authenticated PUT.
      if (size <= PART_BYTES) {
        this.db.exec("UPDATE items SET state='uploading' WHERE id=?",id);
      } else {
        this.budget('a');
        const upload = await this.bucket.createMultipartUpload(id,{httpMetadata:{contentType:'application/octet-stream'}});
        this.db.exec("UPDATE items SET state='uploading', upload=? WHERE id=?",upload.uploadId,id);
      }
      return reply(this.session(this.row(id)),201);
    });
  }
  async part(request,id,n) {
    return this.locked(id,async () => {
      const row = this.row(id);
      if (!row) throw new HttpError(404,'Upload session expired');
      if (row.state === 'ready') return reply(this.session(row));
      if (row.state !== 'uploading') throw new HttpError(409,'Upload session is busy');
      const count = Math.max(1,Math.ceil(row.size/PART_BYTES));
      const size = n === count ? row.size-(count-1)*PART_BYTES : PART_BYTES;
      if (n < 1 || n > count || request.headers.get('Content-Length') !== String(size)) throw new HttpError(400,'Invalid part size');
      this.budget('a');
      if (!row.upload) {
        await this.bucket.put(id,request.body || new Uint8Array(),{httpMetadata:{contentType:'application/octet-stream'}});
        this.db.exec("UPDATE items SET state='ready', created=?, updated=? WHERE id=?",Date.now(),Date.now(),id);
        this.announce('inbox');
      } else {
        const saved = await this.bucket.resumeMultipartUpload(id,row.upload).uploadPart(n,request.body);
        this.db.exec('INSERT OR REPLACE INTO parts VALUES (?,?,?)',id,n,saved.etag);
        this.db.exec('UPDATE items SET updated=? WHERE id=?',Date.now(),id);
      }
      return reply(this.session(this.row(id)));
    });
  }
  async complete(id) {
    return this.locked(id,async () => {
      const row = this.row(id);
      if (!row) throw new HttpError(404,'Upload session expired');
      if (row.state === 'ready') return reply(this.public(row));
      const parts = this.db.exec('SELECT number AS partNumber, etag FROM parts WHERE id=? ORDER BY number',id).toArray();
      if (!row.upload || parts.length !== Math.ceil(row.size/PART_BYTES)) throw new HttpError(409,'Some parts are missing');
      this.budget('b');
      const stored = await this.bucket.head(id);
      if (!stored) {
        this.budget('a');
        await this.bucket.resumeMultipartUpload(id,row.upload).complete(parts);
      } else if (stored.size !== row.size) throw new HttpError(409,'Uploaded file size does not match');
      this.ctx.storage.transactionSync(() => {
        this.db.exec("UPDATE items SET state='ready', created=?, updated=?, upload=NULL WHERE id=?",Date.now(),Date.now(),id);
        this.db.exec('DELETE FROM parts WHERE id=?',id);
      });
      this.announce('inbox');
      return reply(this.public(this.row(id)));
    });
  }
  async remove(id,expired = false) {
    return this.locked(id,async () => {
      const row = this.row(id);
      if (row) {
        if (row.upload) {
          try { await this.bucket.resumeMultipartUpload(id,row.upload).abort(); }
          catch (err) { if (!expired && !/multipart.*(does not exist|not found)|10024/i.test(err.message)) throw err; }
        }
        // Keep the reservation until R2 has confirmed removal.
        await this.bucket.delete(id);
        this.ctx.storage.transactionSync(() => {
          this.db.exec('DELETE FROM parts WHERE id=?',id);
          this.db.exec('DELETE FROM items WHERE id=?',id);
        });
        if (row.state==='ready') this.announce('inbox');
      }
      return reply({deleted:true});
    });
  }
  async download(request,id) {
    const row = this.row(id);
    if (!row || row.state !== 'ready' || row.created < Date.now()-this.config.retentionDays*DAY) throw new HttpError(404,'Item not found');
    const range = request.headers.get('Range');
    let offset = 0;
    if (range) {
      const match = /^bytes=(\d+)-$/.exec(range);
      offset = Number(match?.[1]);
      if (!match || !Number.isSafeInteger(offset) || offset >= row.size) throw new HttpError(416,'Invalid download range');
    }
    this.budget('b');
    const result = await this.bucket.get(id,range ? {range:{offset}} : undefined);
    if (!result) throw new HttpError(404,'Item not found');
    const headers = new Headers({
      'Content-Type':'application/octet-stream','Content-Length':String(row.size-offset),'Cache-Control':'no-store',
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(row.name).replace(/['()]/g,c=>'%'+c.charCodeAt(0).toString(16)),
      'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'
    });
    if (range) headers.set('Content-Range',`bytes ${offset}-${row.size-1}/${row.size}`);
    return new Response(result.body,{status:range ? 206 : 200,headers});
  }
  async fetch(request) {
    try {
      const url = new URL(request.url), method = request.method;
      if (method === 'GET' && url.pathname === '/internal/events') {
        if (this.ctx.getWebSockets().length>=20) throw new HttpError(429,'Too many live devices');
        const [client,server]=Object.values(new WebSocketPair());
        this.ctx.acceptWebSocket(server);
        return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':EVENT_PROTOCOL}});
      }
      if (url.pathname === '/v1/workspace') return await this.workspace(request,url);
      if (method === 'POST' && (url.pathname === '/internal/pair' || url.pathname === '/internal/pair/redeem')) {
        const {hash} = await smallJson(request);
        const now = Date.now();
        this.db.exec('DELETE FROM pairing WHERE expires <= ?',now);
        if (url.pathname.endsWith('/redeem')) {
          const consumed = this.db.exec('DELETE FROM pairing WHERE hash = ? RETURNING hash',hash).toArray();
          if (!consumed.length) throw new HttpError(404,'Pairing code expired or was already used');
        } else {
          if (this.db.exec('SELECT COUNT(*) AS count FROM pairing').one().count >= 10)
            throw new HttpError(429,'Too many active pairing codes. Try again in a few minutes.');
          this.db.exec('INSERT INTO pairing VALUES (?,?)',hash,now+PAIR_TTL);
        }
        return reply({ok:true});
      }
      if (method === 'POST' && url.pathname === '/internal/sweep') {
        const now = Date.now();
        this.db.exec('DELETE FROM pairing WHERE expires <= ?',now);
        const expired = this.db.exec("SELECT id FROM items WHERE (state='ready' AND created<?) OR (state!='ready' AND updated<?) LIMIT 25",
          now-this.config.retentionDays*DAY,now-48*HOUR).toArray();
        for (const {id} of expired) await this.remove(id,true).catch(()=>{});
        return reply({ok:true});
      }
      if (method === 'GET' && url.pathname === '/v1/items') {
        const before = number(url.searchParams.get('before'),Date.now()+1,1,Number.MAX_SAFE_INTEGER);
        const marker = url.searchParams.get('beforeId') || '';
        if (marker && !ID.test(marker)) throw new HttpError(400,'Invalid Inbox cursor');
        const since = Date.now()-this.config.retentionDays*DAY;
        const oldest = url.searchParams.get('oldest') === '1';
        const items = oldest ? this.db.exec("SELECT * FROM items WHERE state='ready' AND created>=? ORDER BY created ASC,id ASC LIMIT 100",since).toArray() :
          this.db.exec("SELECT * FROM items WHERE state='ready' AND created>=? AND (created<? OR (created=? AND id<?)) ORDER BY created DESC,id DESC LIMIT 100",
            since,before,before,marker).toArray();
        const last = items.at(-1), next = items.length === 100 && !oldest ? {before:last.created,beforeId:last.id} : null;
        return reply({items:items.map(row=>this.public(row)),used:this.used(),...this.config,next});
      }
      if (method === 'POST' && url.pathname === '/v1/uploads') return await this.create(request);
      const match = /^\/v1\/(items|uploads|download)\/([a-f0-9-]{36})(?:\/(\d+|complete))?$/.exec(url.pathname);
      if (!match) throw new HttpError(404,'Inbox endpoint not found');
      const [,type,id,action] = match;
      if (type === 'download' && method === 'GET' && !action) return await this.download(request,id);
      if (type === 'items' && method === 'GET' && !action) {
        const row = this.row(id);
        if (!row || row.state !== 'ready' || row.created < Date.now()-this.config.retentionDays*DAY) throw new HttpError(404,'Item not found');
        return reply(this.public(row));
      }
      if ((type === 'items' || type === 'uploads') && method === 'DELETE' && !action) return await this.remove(id);
      if (type === 'uploads' && method === 'PUT' && /^\d+$/.test(action)) return await this.part(request,id,Number(action));
      if (type === 'uploads' && method === 'POST' && action === 'complete') return await this.complete(id);
      throw new HttpError(404,'Inbox endpoint not found');
    } catch (err) { return error(err); }
  }
}
