/* Provision the same Inbox Worker used by the manual deployment. */
(() => {
  'use strict';
  const dashboard = 'https://dash.cloudflare.com';
  const apiBase = 'https://api.cloudflare.com/client/v4';
  const redirect = 'aroga://cloudflare/callback';
  const scopes = 'account-settings.read workers-scripts.write workers-r2.write';
  const name = 'aroga-inbox';
  const hex = length => Array.from(crypto.getRandomValues(new Uint8Array(length)),n=>n.toString(16).padStart(2,'0')).join('');
  const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
  const tokenTemplate = dashboard+'/profile/api-tokens?'+new URLSearchParams({
    permissionGroupKeys:JSON.stringify([
      {key:'account_settings',type:'read'},
      {key:'workers_scripts',type:'edit'},
      {key:'workers_r2',type:'edit'}
    ]),
    name:'Aroga Inbox setup',accountId:'*',zoneId:'all'
  });
  const upgradeTokenTemplate=dashboard+'/profile/api-tokens?'+new URLSearchParams({
    permissionGroupKeys:JSON.stringify([{key:'account_settings',type:'read'},{key:'workers_scripts',type:'edit'}]),
    name:'Aroga Worker update',accountId:'*',zoneId:'all'
  });

  async function authorization(clientId) {
    const state = hex(32), verifier = hex(32);
    const challenge = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier));
    const params = new URLSearchParams({
      client_id:clientId, redirect_uri:redirect, scope:scopes, state, response_type:'code',
      code_challenge:base64url(new Uint8Array(challenge)), code_challenge_method:'S256'
    });
    return {state,verifier,clientId,expires:Date.now()+10*60_000,url:dashboard+'/oauth2/auth?'+params};
  }

  function requestWith(native,bearer) {
    return async (path,{method='GET',json,body,contentType='application/json',absent=[]}={}) => {
      const url = path.startsWith('/') ? apiBase+path : path;
      const result = await native('inboxCloudflareRequest',{
        url,method,bearer,body:json===undefined?body:JSON.stringify(json),contentType
      });
      let data;
      try { data=JSON.parse(result.body); } catch {}
      if (result.status >= 200 && result.status < 300 && data && data.success !== false && !data.error)
        return data.result ?? data;
      const code = Number(data?.errors?.[0]?.code);
      if (absent.includes(code)) return null;
      let message = 'Cloudflare could not complete this step. Try again.';
      if (result.status === 401 || result.status === 403 || code === 10000)
        message = 'Cloudflare denied access. Check the account permissions and sign in again.';
      if (code === 10042)
        message = 'Activate R2 in this Cloudflare account, then try again.';
      if (url === dashboard+'/oauth2/token')
        message = 'Cloudflare sign-in could not be completed. Start sign-in again.';
      const error = new Error(message+(Number.isInteger(code)?' (Cloudflare '+code+')':''));
      error.code=code;
      error.status=result.status;
      throw error;
    };
  }

  async function exchange(native,session,value) {
    const url = new URL(value);
    if (url.protocol !== 'aroga:' || url.host !== 'cloudflare' || url.pathname !== '/callback' ||
        url.username || url.password || url.hash || url.searchParams.get('state') !== session.state)
      return null;
    const code = url.searchParams.get('code');
    if (!code || Date.now() > session.expires) throw new Error('Cloudflare sign-in expired or was canceled. Start sign-in again.');
    const payload = new URLSearchParams({grant_type:'authorization_code',client_id:session.clientId,
      code,code_verifier:session.verifier,redirect_uri:redirect});
    const result = await requestWith(native)(dashboard+'/oauth2/token',{
      method:'POST',body:payload.toString(),contentType:'application/x-www-form-urlencoded'
    });
    if (!result.access_token) throw new Error('Cloudflare did not return an access token.');
    return result.access_token;
  }

  function workerUpload(source,draft) {
    const variables = {
      STORAGE_CAP_BYTES:'9000000000',MAX_FILE_BYTES:'1000000000',RETENTION_DAYS:'30',
      ALLOWED_ORIGINS:'https://localhost,http://localhost,http://tauri.localhost,https://tauri.localhost,tauri://localhost'
    };
    const metadata = {
      main_module:'index.js',compatibility_date:'2026-11-25',tags:[draft.tag],
      migrations:{new_tag:'v1',steps:[{new_sqlite_classes:['Inbox']}]},
      bindings:[
        ...Object.entries(variables).map(([name,text])=>({name,text,type:'plain_text'})),
        {name:'FILES',type:'r2_bucket',bucket_name:name},
        {name:'INBOX',type:'durable_object_namespace',class_name:'Inbox'},
        {name:'INBOX_RATE',type:'ratelimit',namespace_id:'19001',simple:{limit:120,period:60}},
        {name:'INBOX_TOKEN',type:'secret_text',text:draft.token}
      ]
    };
    return moduleUpload(source,metadata);
  }

  function moduleUpload(source,metadata) {
    const boundary = 'aroga-'+hex(16);
    return {
      contentType:'multipart/form-data; boundary='+boundary,
      body:[`--${boundary}\r\nContent-Disposition: form-data; name="metadata"\r\nContent-Type: application/json\r\n\r\n`,
        JSON.stringify(metadata),`\r\n--${boundary}\r\nContent-Disposition: form-data; name="index.js"; filename="index.js"\r\n`,
        'Content-Type: application/javascript+module\r\n\r\n',source,`\r\n--${boundary}--\r\n`].join('')
    };
  }

  async function upgrade(request,origin,source) {
    const accounts=await request('/accounts?per_page=50');
    for(const {id} of accounts || []) {
      if(!/^[a-f0-9]{32}$/i.test(id)) continue;
      const root='/accounts/'+id;
      let domain;
      try {domain=(await request(root+'/workers/subdomain',{absent:[10007]}))?.subdomain;}
      catch(err) {if([401,403].includes(err.status)) continue; throw err;}
      if(origin!=='https://'+name+'.'+domain+'.workers.dev') continue;
      const service=await request(root+'/workers/services/'+name,{absent:[10007,10090]});
      const tags=service?.default_environment?.script?.tags;
      if(!tags?.some(tag=>/^aroga-setup-[a-f0-9]{32}$/.test(tag))) break;
      await request(root+'/workers/scripts/'+name+'/content',{method:'PUT',...moduleUpload(source,{main_module:'index.js'})});
      return;
    }
    throw new Error('No matching Aroga Inbox Worker was found. Use a token for the account that owns this Inbox.');
  }

  async function deploy(request,account,source,draft,status) {
    if (!/^[a-f0-9]{32}$/i.test(account)) throw new Error('Invalid Cloudflare account.');
    const root = '/accounts/'+account;
    const worker = root+'/workers/scripts/'+name;
    const bucket = root+'/r2/buckets/'+name;
    status(4,'Checking your Cloudflare account…');
    const service = await request(root+'/workers/services/'+name,{absent:[10007,10090]});
    const script = service?.default_environment?.script;
    if (service && !script?.tags?.includes(draft.tag)) {
      const error = new Error('This account already has an Inbox. You can connect to it with a pairing code or its existing credentials.');
      error.code='inbox-exists';
      throw error;
    }
    let domain = (await request(root+'/workers/subdomain',{absent:[10007]}))?.subdomain;
    if (!domain) {
      status(4,'Preparing your Inbox address…');
      domain = (await request(root+'/workers/subdomain',{method:'PUT',json:{subdomain:'aroga-'+hex(6)}})).subdomain;
    }
    if (!/^[a-z0-9][a-z0-9-]{0,62}$/.test(domain || '')) throw new Error('Cloudflare did not return a valid workers.dev address.');
    status(4,'Preparing private storage…');
    const existing = await request(bucket,{absent:[10006]});
    if (!existing) {
      await request(root+'/r2/buckets',{method:'POST',json:{name}});
    } else if (!script) {
      const [objects,managed,custom] = await Promise.all([
        request(bucket+'/objects?per_page=1'), request(bucket+'/domains/managed'), request(bucket+'/domains/custom')
      ]);
      if (!Array.isArray(objects) || objects.length || managed.enabled !== false ||
          !Array.isArray(custom.domains) || custom.domains.length ||
          (existing.storage_class ?? existing.storageClass) !== 'Standard')
        throw new Error('The existing aroga-inbox bucket must be empty, private and use Standard storage.');
    }
    status(5,'Publishing Inbox…');
    if (!script) {
      await request(worker,{method:'PUT',...workerUpload(source,draft)});
    }
    status(5,'Turning on automatic cleanup…');
    await request(worker+'/schedules',{method:'PUT',json:[{cron:'17 * * * *'}]});
    await request(worker+'/subdomain',{method:'POST',json:{enabled:true,previews_enabled:false}});
    return {url:'https://'+name+'.'+domain+'.workers.dev',token:draft.token};
  }

  window.arogaCloudflareSetup = {authorization,exchange,requestWith,deploy,upgrade,tokenTemplate,upgradeTokenTemplate,newDraft:()=>({tag:'aroga-setup-'+hex(16),token:hex(32)})};
})();
