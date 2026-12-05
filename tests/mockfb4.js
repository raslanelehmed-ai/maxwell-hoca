// Test için paylaşımlı sahte Firebase: aynı tarayıcıdaki sekmeler BroadcastChannel ile aynı veritabanını görür.
// ?uid=u1 (sahip, varsayılan) veya ?uid=bot1 (odaya üye test botu). ?nouser=1 -> giriş yapılmamış.
(function(){
  var qs=new URLSearchParams(location.search);
  var uid=qs.get('uid')||'u1';
  var PEOPLE={u1:{name:'Raslan Elahmed',email:'raslanelehmed@gmail.com'},bot1:{name:'Bot Test',email:'bot.test@example.com'}};
  var DB=window.__DB={docs:{},subs:[]};
  var ch=new BroadcastChannel('mockdb');
  try{var seed=JSON.parse(localStorage.getItem('__mockdb')||'null'); if(seed)DB.docs=seed;}catch(e){}
  function persist(){try{localStorage.setItem('__mockdb',JSON.stringify(DB.docs));}catch(e){}}
  var user=null;
  if(!qs.get('nouser')){var P=PEOPLE[uid]||{name:uid,email:uid+'@example.com'};
    user={uid:uid,displayName:P.name,email:P.email,emailVerified:true,getIdTokenResult:function(){return Promise.resolve({claims:{email_verified:true}})}};}
  function fire(){setTimeout(function(){DB.subs.slice().forEach(function(f){try{f()}catch(e){console.log('sub err',e)}})},0)}
  ch.onmessage=function(ev){var m=ev.data; if(m.doc===null)delete DB.docs[m.p]; else DB.docs[m.p]=m.doc; fire();};
  function commit(p){var d=DB.docs[p]; ch.postMessage({p:p,doc:d===undefined?null:JSON.parse(JSON.stringify(d))}); persist(); fire();}
  function snapOf(k){var v=DB.docs[k];return {metadata:{hasPendingWrites:false,fromCache:false},id:k.split('/').pop(),ref:docRef(k),exists:!!v,data:function(){return v?JSON.parse(JSON.stringify(v)):undefined}}}
  function setPath(o,key,x){var parts=key.split('.'),cur=o;for(var i=0;i<parts.length-1;i++){cur[parts[i]]=Object.assign({},cur[parts[i]]||{});cur=cur[parts[i]];}
    var last=parts[parts.length-1];
    if(x&&x.__au){var arr=(cur[last]||[]).slice();x.__au.forEach(function(y){if(arr.indexOf(y)<0)arr.push(y)});cur[last]=arr}
    else if(x&&x.__del){delete cur[last]} else cur[last]=x;}
  function apply(old,v,merge,dotted){var o=merge?JSON.parse(JSON.stringify(old||{})):{};Object.keys(v).forEach(function(k){
    if(dotted)setPath(o,k,v[k]); else { var x=v[k];
      if(x&&x.__au){var arr=(o[k]||[]).slice();x.__au.forEach(function(y){if(arr.indexOf(y)<0)arr.push(y)});o[k]=arr}
      else if(x&&x.__del){delete o[k]} else o[k]=x; }});return o}
  function docRef(p){return {path:p,id:p.split('/').pop(),
    collection:function(c){return coll(p+'/'+c)},
    set:function(v,o){DB.docs[p]=apply(DB.docs[p],v,o&&o.merge,false);commit(p);return Promise.resolve()},
    update:function(a,b){var v={};if(a&&a.__fp){v[a.__fp.join('.')]=b}else v=a;
      if(!DB.docs[p])return Promise.reject(new Error('not-found'));
      DB.docs[p]=apply(DB.docs[p],v,true,true);commit(p);return Promise.resolve()},
    delete:function(){delete DB.docs[p];commit(p);return Promise.resolve()},
    get:function(){return Promise.resolve(snapOf(p))},
    onSnapshot:function(ok,bad){var dead=false;var f=function(){if(dead)return;if(p==='room/members'&&user&&user.uid!=='u1'){var m=DB.docs[p]||{};if((m.ids||[]).indexOf(user.uid)<0&&(m.emails||[]).indexOf(user.email)<0){dead=true;var i=DB.subs.indexOf(f);if(i>=0)DB.subs.splice(i,1);window.__denied=(window.__denied||0)+1;bad&&bad({code:'permission-denied',message:'Missing or insufficient permissions.'});return;}}ok(snapOf(p))};DB.subs.push(f);setTimeout(f,5);return function(){dead=true;var i=DB.subs.indexOf(f);if(i>=0)DB.subs.splice(i,1)}}}}
  function coll(c,filt){function list(){return Object.keys(DB.docs).filter(function(k){return k.indexOf(c+'/')===0&&k.split('/').length===c.split('/').length+1&&(!filt||DB.docs[k][filt[0]]===filt[1])}).map(snapOf)}
    function changes(prev,now){var out=[];now.forEach(function(s){out.push({type:prev[s.id]?'modified':'added',doc:s})});return out}
    return {doc:function(id){return docRef(c+'/'+(id||Math.random().toString(36).slice(2)))},
      where:function(f,op,v){return coll(c,[f,v])},
      orderBy:function(){return coll(c,filt)},limit:function(){return coll(c,filt)},
      get:function(){var a=list();return Promise.resolve({forEach:function(fn){a.forEach(fn)},docs:a,size:a.length,empty:!a.length})},
      onSnapshot:function(ok){var prev={};var f=function(){var a=list();var s={docs:a,size:a.length,empty:!a.length,forEach:function(fn){a.forEach(fn)},docChanges:function(){return changes(prev,a)}};ok(s);prev={};a.forEach(function(x){prev[x.id]=1})};DB.subs.push(f);setTimeout(f,5);return function(){var i=DB.subs.indexOf(f);if(i>=0)DB.subs.splice(i,1)}}}}
  var fs={doc:docRef,collection:function(c){return coll(c)},
    runTransaction:function(fn){var tx={get:function(r){return r.get()},set:function(r,v,o){r.set(v,o);return tx},update:function(r,a,b){r.update(a,b);return tx},delete:function(r){r.delete();return tx}};return Promise.resolve(fn(tx))}};
  var auth={currentUser:user,onAuthStateChanged:function(f){setTimeout(function(){f(user)},20)},getRedirectResult:function(){return Promise.resolve(null)},
    signInWithPopup:function(){return Promise.resolve()},signInWithRedirect:function(){},signOut:function(){return Promise.resolve()}};
  function Prov(){} Prov.prototype.setCustomParameters=function(){}; Prov.prototype.addScope=function(){};
  var firestoreFn=function(){return fs};
  firestoreFn.FieldValue={arrayUnion:function(){return {__au:[].slice.call(arguments)}},delete:function(){return {__del:1}},serverTimestamp:function(){return Date.now()}};
  firestoreFn.FieldPath=function(){this.__fp=[].slice.call(arguments)};
  window.firebase={initializeApp:function(){},auth:Object.assign(function(){return auth},{GoogleAuthProvider:Prov}),firestore:firestoreFn};
})();
