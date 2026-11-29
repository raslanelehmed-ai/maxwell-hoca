import W from '/home/claude/maxwell-hoca/worker/worker.js';
const ok=(n,c,i)=>console.log((c?'PASS ':'FAIL ')+n+(i!==undefined?' | '+JSON.stringify(i).slice(0,200):''));
const b64=(o)=>Buffer.from(typeof o==='string'?o:JSON.stringify(o)).toString('base64url');
// RSA anahtar + sahte JWKS
const kp=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
const pubJwk={...(await crypto.subtle.exportKey('jwk',kp.publicKey)),kid:'k1',alg:'RS256',use:'sig'};
async function tok(uid,email,name,opts={}){const now=Math.floor(Date.now()/1000);const h=b64({alg:'RS256',kid:'k1',typ:'JWT'});const p=b64({iss:'https://securetoken.google.com/'+(opts.proj||'maxwell-hoca'),aud:opts.proj||'maxwell-hoca',sub:uid,email,name,iat:now,exp:now+(opts.exp??3600)});const s=Buffer.from(await crypto.subtle.sign('RSASSA-PKCS1-v1_5',kp.privateKey,new TextEncoder().encode(h+'.'+p))).toString('base64url');return h+'.'+p+'.'+s;}
const members={ids:['owner','berkay','ali'],emails:['ayse@x.com']};
const memberUids=new Set(['owner','berkay','ali','ayse']);
const pushed=[];
globalThis.fetch=async(url,init={})=>{
  url=String(url);
  if(url.includes('securetoken@system')) return new Response(JSON.stringify({keys:[pubJwk]}));
  if(url.includes('firestore.googleapis.com')){const t=(init.headers.Authorization||'').slice(7);const sub=JSON.parse(Buffer.from(t.split('.')[1],'base64url')).sub;
    if(!memberUids.has(sub)) return new Response('{}',{status:403});
    return new Response(JSON.stringify({fields:{ids:{arrayValue:{values:members.ids.map(s=>({stringValue:s}))}},emails:{arrayValue:{values:members.emails.map(s=>({stringValue:s}))}}}}));}
  if(url.includes('rtc.live.cloudflare.com')){ok('turn api called with secret token', init.headers.Authorization==='Bearer SECRET'); return new Response(JSON.stringify({iceServers:[{urls:['stun:stun.cloudflare.com:3478','turn:turn.cloudflare.com:3478?transport=udp','turn:turn.cloudflare.com:53?transport=udp','turns:turn.cloudflare.com:443?transport=tcp'],username:'u',credential:'c'}]}));}
  if(url.startsWith('https://push.example/')){pushed.push({url,auth:init.headers.Authorization,ce:init.headers['Content-Encoding'],len:init.body.length}); return new Response('',{status:url.endsWith('/gone')?410:201});}
  throw new Error('unexpected '+url);
};
const store=new Map();
const KV={get:async(k,t)=>{const v=store.get(k);return v==null?null:(t==='json'?JSON.parse(v):v);},put:async(k,v)=>{store.set(k,v);},list:async({prefix})=>({keys:[...store.keys()].filter(k=>k.startsWith(prefix)).map(name=>({name})),list_complete:true})};
const env={KV,TURN_KEY_ID:'KID',TURN_KEY_API_TOKEN:'SECRET'};
const O='https://raslanelehmed-ai.github.io';
const call=async(path,{method='GET',token,body,origin=O}={})=>{const h={Origin:origin};if(token)h.Authorization='Bearer '+token;if(body)h['Content-Type']='application/json';const r=await W.fetch(new Request('https://w.dev'+path,{method,headers:h,body:body?JSON.stringify(body):undefined}),env);return {s:r.status,j:await r.json().catch(()=>null),h:r.headers};};
// p256dh/auth için gerçek anahtar
const ua=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
const p256dh=Buffer.from(await crypto.subtle.exportKey('raw',ua.publicKey)).toString('base64url'); const authS=Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('base64url');
const sub=(id)=>({endpoint:'https://push.example/'+id,keys:{p256dh,auth:authS}});

const tB=await tok('berkay','berkay@x.com','Berkay Yılmaz'), tO=await tok('owner','raslanelehmed@gmail.com','Raslan Elahmed'), tA=await tok('ali','ali@x.com','Ali'), tY=await tok('ayse','ayse@x.com','Ayşe'), tX=await tok('yabanci','y@x.com','Y');
let r=await call('/turn'); ok('no token -> 401', r.s===401);
r=await call('/turn',{token:tX}); ok('non-member -> 401', r.s===401);
r=await call('/turn',{token:await tok('berkay','b@x','B',{exp:-10})}); ok('expired token -> 401', r.s===401);
r=await call('/turn',{token:await tok('berkay','b@x','B',{proj:'other'})}); ok('other project token -> 401', r.s===401);
const bad=tB.slice(0,-4)+'AAAA'; r=await call('/turn',{token:bad}); ok('tampered signature -> 401', r.s===401);
r=await call('/turn',{token:tB}); ok('member gets TURN, port 53 removed, 443 kept', r.s===200 && !JSON.stringify(r.j).includes(':53') && JSON.stringify(r.j).includes(':443'), r.j);
ok('CORS only for site origin', r.h.get('Access-Control-Allow-Origin')===O && (await call('/',{origin:'https://evil.com'})).h.get('Access-Control-Allow-Origin')===null);
r=await call('/vapid'); ok('vapid public key', r.j.publicKey && Buffer.from(r.j.publicKey,'base64url').length===65);
for(const [t,id,lang] of [[tO,'owner','tr'],[tA,'ali','en'],[tY,'ayse','ar'],[tB,'berkay','tr']]) await call('/subscribe',{method:'POST',token:t,body:{subscription:sub(id),lang}});
await call('/subscribe',{method:'POST',token:tA,body:{subscription:sub('gone'),lang:'en'}});
r=await call('/subscribe',{method:'POST',token:tX,body:{subscription:sub('x')}}); ok('non-member cannot subscribe', r.s===401);
r=await call('/notify',{method:'POST',token:tB}); 
const urls=pushed.map(p=>p.url).sort();
ok('Berkay notify -> owner, ali, ayse (not Berkay)', JSON.stringify(urls)===JSON.stringify(['https://push.example/ali','https://push.example/ayse','https://push.example/gone','https://push.example/owner']), urls);
ok('push request well-formed (vapid, aes128gcm)', pushed.every(p=>p.auth.startsWith('vapid t=')&&p.ce==='aes128gcm'&&p.len>100));
ok('expired device (410) removed', !JSON.stringify(store.get('sub:ali')).includes('/gone'));
pushed.length=0; r=await call('/notify',{method:'POST',token:tB}); ok('throttled 20 min', r.j.skipped==='recent'&&pushed.length===0);
members.ids=members.ids.filter(x=>x!=='ali'); pushed.length=0; r=await call('/notify',{method:'POST',token:tO});
ok('removed member no longer notified', !pushed.some(p=>p.url.endsWith('/ali')) && pushed.some(p=>p.url.endsWith('/berkay')), pushed.map(p=>p.url));
r=await call('/unsubscribe',{method:'POST',token:tB,body:{endpoint:'https://push.example/berkay'}}); ok('unsubscribe', JSON.parse(store.get('sub:berkay')).subs.length===0);
pushed.length=0; r=await call('/test',{method:'POST',token:tO}); ok('test push goes only to own devices', r.j.ok && pushed.length===1 && pushed[0].url.endsWith('/owner'), pushed.map(p=>p.url));
pushed.length=0; r=await call('/test',{method:'POST',token:tO}); ok('test push limited 1/min', r.j.skipped==='recent' && pushed.length===0);
r=await call('/turn',{token:tO}); 
const envNo={...env}; delete envNo.TURN_KEY_ID; const rr=await W.fetch(new Request('https://w.dev/turn',{headers:{Origin:O,Authorization:'Bearer '+tO}}),envNo); ok('missing TURN key -> 503 clear error', rr.status===503);
