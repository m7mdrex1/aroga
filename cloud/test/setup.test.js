import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

globalThis.window = {};
await import('../../app/www/inbox-setup.js');
const {authorization,exchange,requestWith,deploy,upgrade,newDraft,tokenTemplate} = window.arogaCloudflareSetup;
const account = 'a'.repeat(32);
const root = '/accounts/'+account;
const service = root+'/workers/services/aroga-inbox';
const domain = root+'/workers/subdomain';
const bucket = root+'/r2/buckets/aroga-inbox';
const worker = root+'/workers/scripts/aroga-inbox';
const source = await readFile(new URL('../src/index.js',import.meta.url),'utf8');
const ok = result => [200,{success:true,result}];
const missing = code => [404,{success:false,errors:[{code}]}];
function cloudFixture(routes) {
  return requestWith(async (action,{url,method,bearer,...options})=>{
    assert.equal(action,'inboxCloudflareRequest');
    assert.equal(bearer,'test-only');
    assert.equal(new URL(url).origin,'https://api.cloudflare.com');
    const path = url.split('/client/v4')[1];
    const route = method+' '+path;
    const handler = routes[route];
    assert.ok(handler,'Unexpected Cloudflare request: '+route);
    const [status,data] = typeof handler === 'function' ? await handler(options) : handler;
    return {status,body:JSON.stringify(data)};
  },'test-only');
}

test('Cloudflare sign-in uses PKCE and discards callbacks with the wrong state',async()=>{
  const session = await authorization('local-test-client');
  const query = new URL(session.url).searchParams;
  assert.equal(query.get('code_challenge_method'),'S256');
  assert.equal(query.get('code_challenge'),createHash('sha256').update(session.verifier).digest('base64url'));
  const callback = query.get('redirect_uri')+'?code=one-time-code&state=';
  assert.equal(await exchange(()=>assert.fail('Wrong state must not be exchanged'),session,callback+'invalid'),null);
  const bearer = await exchange(async (_,{url,body,bearer})=>{
    assert.equal(url,'https://dash.cloudflare.com/oauth2/token');
    assert.equal(bearer,undefined);
    assert.equal(new URLSearchParams(body).get('code_verifier'),session.verifier);
    return {status:200,body:JSON.stringify({access_token:'mock-access'})};
  },session,callback+session.state);
  assert.equal(bearer,'mock-access');
});

test('the token form link pre-fills the required account permissions',()=>{
  const url=new URL(tokenTemplate);
  assert.equal(url.origin,'https://dash.cloudflare.com');
  assert.equal(url.pathname,'/profile/api-tokens');
  assert.equal(url.searchParams.get('zoneId'),'all');
  assert.deepEqual(JSON.parse(url.searchParams.get('permissionGroupKeys')),[
    {key:'account_settings',type:'read'},{key:'workers_scripts',type:'edit'},{key:'workers_r2',type:'edit'}
  ]);
});

test('setup deploys the shared Worker, keeps R2 private and retries publishing safely',async()=>{
  const draft = newDraft();
  const routes = {
    ['GET '+service]:missing(10007),
    ['GET '+domain]:missing(10007),
    ['PUT '+domain]:ok({subdomain:'my-aroga'}),
    ['GET '+bucket]:missing(10006),
    ['POST '+root+'/r2/buckets']: options=>{
      assert.deepEqual(JSON.parse(options.body),{name:'aroga-inbox'});
      return ok({});
    },
    ['PUT '+worker]:async options=>{
      const form = await new Response(options.body,{headers:{'Content-Type':options.contentType}}).formData();
      const meta = JSON.parse(form.get('metadata'));
      assert.deepEqual(meta.tags,[draft.tag]);
      assert.deepEqual(meta.migrations.steps,[{new_sqlite_classes:['Inbox']}]);
      assert.equal(meta.bindings.find(binding=>binding.name==='INBOX_TOKEN').text,draft.token);
      assert.equal(await form.get('index.js').text(),source);
      return ok({});
    },
    ['PUT '+worker+'/schedules']:options=>{
      assert.deepEqual(JSON.parse(options.body),[{cron:'17 * * * *'}]);
      return ok({});
    },
    ['POST '+worker+'/subdomain']:ok({enabled:true})
  };
  const expected = {url:'https://aroga-inbox.my-aroga.workers.dev',token:draft.token};
  const stages = [];
  assert.deepEqual(await deploy(cloudFixture(routes),account,source,draft,step=>stages.push(step)),expected);
  assert.deepEqual([...new Set(stages)],[4,5]);
  routes['GET '+domain]=ok({subdomain:'my-aroga'});
  routes['GET '+bucket]=ok({storage_class:'Standard'});
  routes['GET '+bucket+'/objects?per_page=1']=ok([]);
  routes['GET '+bucket+'/domains/managed']=ok({enabled:false});
  routes['GET '+bucket+'/domains/custom']=ok({domains:[]});
  assert.deepEqual(await deploy(cloudFixture(routes),account,source,draft,()=>{}),expected);
  routes['GET '+service]=ok({default_environment:{script:{tags:[draft.tag]}}});
  delete routes['PUT '+worker];
  assert.deepEqual(await deploy(cloudFixture(routes),account,source,draft,()=>{}),expected);
});

test('setup never overwrites another Inbox Worker or uses a public bucket',async()=>{
  const existing = cloudFixture({['GET '+service]:ok({default_environment:{script:{tags:[]}}})});
  await assert.rejects(deploy(existing,account,source,newDraft(),()=>{}),{code:'inbox-exists'});
  const publicBucket = cloudFixture({
    ['GET '+service]:missing(10007), ['GET '+domain]:ok({subdomain:'my-aroga'}),
    ['GET '+bucket]:ok({storage_class:'Standard'}),
    ['GET '+bucket+'/objects?per_page=1']:ok([]),
    ['GET '+bucket+'/domains/managed']:ok({enabled:true}),
    ['GET '+bucket+'/domains/custom']:ok({domains:[]})
  });
  await assert.rejects(deploy(publicBucket,account,source,newDraft(),()=>{}),/empty, private/);
});

test('the in-app upgrade replaces only the verified Worker content',async()=>{
  const draft=newDraft();
  const calls=[];
  const routes={
    'GET /accounts?per_page=50':ok([{id:account}]),
    ['GET '+domain]:ok({subdomain:'my-aroga'}),
    ['GET '+service]:ok({default_environment:{script:{tags:[draft.tag]}}}),
    ['PUT '+worker+'/content']:async options=>{
      const form=await new Response(options.body,{headers:{'Content-Type':options.contentType}}).formData();
      assert.deepEqual(JSON.parse(form.get('metadata')),{main_module:'index.js'});
      assert.equal(await form.get('index.js').text(),source);
      calls.push('code only');
      return ok({});
    }
  };
  await assert.rejects(upgrade(cloudFixture(routes),'https://aroga-inbox.other.workers.dev',source),/No matching/);
  await upgrade(cloudFixture(routes),'https://aroga-inbox.my-aroga.workers.dev',source);
  assert.deepEqual(calls,['code only']);
});
