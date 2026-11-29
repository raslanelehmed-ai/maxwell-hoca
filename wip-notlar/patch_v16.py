# v16: "Biri odada çalışmaya başlayınca bana bildir" — Firebase Cloud Messaging (web push)
import sys
p = sys.argv[1]; t = open(p).read()
def rep(a, b, c=1):
    global t
    assert t.count(a) == c, (t.count(a), a[:90]); t = t.replace(a, b)

# 1) Yapılandırma: herkese açık VAPID anahtarı (gizli değildir)
rep('  turnCredentialsUrl:"",', '  turnCredentialsUrl:"",\n  /* Bildirimler: Firebase > Proje ayarları > Cloud Messaging > Web Push sertifikaları > Anahtar çifti (herkese açık anahtar, gizli değil). */\n  pushVapidKey:"BLigAes5dluPsQAhWAwF6PavWfY4JUvbyF9LJdMJ00cy5VnbcP6xpWPe-5sr_Sahme9bYXurV8fkAblpO7QfJ9w",')

# 2) Oda kartında bildirim kutusu (ownerBox'tan önce, roomBody içinde)
rep('          <div id="memList"></div>\n', '''          <div id="pushBox" hidden>
            <div>
              <b id="pushTitle">🔔 Biri çalışmaya başlayınca haber ver</b>
              <p class="mut small" id="pushHelp">Arkadaşların odada çalışmaya başlayınca telefonuna ya da bilgisayarına bildirim gelir, site kapalı olsa bile.</p>
            </div>
            <button type="button" id="pushToggle" class="chip">Bildirimleri aç</button>
            <p class="mut small" id="pushStatus" role="status"></p>
          </div>
          <div id="memList"></div>
''')
k = t.find('</style>')
t = t[:k] + '''
  #pushBox{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:center;margin:12px 0 4px;padding:12px 14px;border:1px solid var(--line);border-radius:12px;background:var(--field)}
  #pushBox[hidden]{display:none}
  #pushBox p{margin:2px 0 0}
  #pushStatus{grid-column:1/-1}
  #pushStatus:empty{display:none}
  #pushToggle[aria-pressed="true"]{border-color:var(--ok);color:var(--ok)}
''' + t[k:]

# 3) Metinler
rep("wa_someone:'Biri',", "wa_someone:'Biri',push_title:'🔔 Biri çalışmaya başlayınca haber ver',push_help:'Arkadaşların odada çalışmaya başlayınca telefonuna ya da bilgisayarına bildirim gelir, site kapalı olsa bile.',push_on:'Bildirimleri aç',push_off:'🔔 Açık · Kapat',push_busy:'Açılıyor…',push_ok:'Bildirimler açık. Bu cihaza haber gelecek.',push_denied:'Tarayıcı bildirimleri engelledi. Adres çubuğundaki kilit simgesinden bu siteye bildirim izni ver.',push_unsupported:'Bu tarayıcı bildirim desteklemiyor. iPhone\\'da önce siteyi Ana Ekrana ekleyip oradan aç.',push_notready:'Bildirimler henüz kurulmadı.',push_err:'Açılamadı: ',push_offmsg:'Bildirimler kapatıldı.',")
rep("wa_someone:'Someone',", "wa_someone:'Someone',push_title:'🔔 Tell me when someone starts studying',push_help:'When friends start studying in the room, you get a notification on your phone or computer, even if the site is closed.',push_on:'Turn on notifications',push_off:'🔔 On · Turn off',push_busy:'Turning on…',push_ok:'Notifications are on for this device.',push_denied:'The browser blocked notifications. Allow them for this site from the lock icon in the address bar.',push_unsupported:'This browser does not support notifications. On iPhone, add the site to the Home Screen first and open it from there.',push_notready:'Notifications are not set up yet.',push_err:'Could not turn on: ',push_offmsg:'Notifications turned off.',")
rep("wa_someone:'أحدهم',", "wa_someone:'أحدهم',push_title:'🔔 أعلمني عندما يبدأ أحدهم الدراسة',push_help:'عندما يبدأ أصدقاؤك الدراسة في الغرفة يصلك إشعار على هاتفك أو حاسوبك حتى لو كان الموقع مغلقاً.',push_on:'تفعيل الإشعارات',push_off:'🔔 مفعّلة · إيقاف',push_busy:'جارٍ التفعيل…',push_ok:'الإشعارات مفعّلة على هذا الجهاز.',push_denied:'المتصفح حظر الإشعارات. اسمح بها لهذا الموقع من رمز القفل في شريط العنوان.',push_unsupported:'هذا المتصفح لا يدعم الإشعارات. على iPhone أضف الموقع إلى الشاشة الرئيسية أولاً وافتحه من هناك.',push_notready:'الإشعارات غير مهيأة بعد.',push_err:'تعذّر التفعيل: ',push_offmsg:'تم إيقاف الإشعارات.',")

# 4) E-postayla eklenen üye de durumunu yayınlasın (yoksa kimse onun çalıştığını göremez)
rep("    if(mode()!=='oda'||R.members.indexOf(R.me)<0){",
    "    if(mode()!=='oda'||(R.members.indexOf(R.me)<0&&!(typeof isRoomMember==='function'&&isRoomMember(R.me)))){")

# 5) Mantık
rep("  window.__renderAdmin=renderAdmin;", r"""  window.__renderAdmin=renderAdmin;
  // ---- Bildirimler (FCM web push) ----
  var PUSH={busy:false,token:null};
  function pushSupported(){return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;}
  function pushKey(){return (window.SITE_CONFIG&&SITE_CONFIG.pushVapidKey)||'';}
  function pushLang(){var l=(document.documentElement.lang||'tr').slice(0,2);return ['tr','en','ar'].indexOf(l)>=0?l:'tr';}
  function loadMessaging(){
    if(window.firebase&&firebase.messaging)return Promise.resolve();
    return new Promise(function(res,rej){var s=document.createElement('script');s.src='https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js';s.onload=res;s.onerror=function(){rej(new Error('script'));};document.head.appendChild(s);});
  }
  async function pushGetToken(){
    await loadMessaging();
    var reg=await navigator.serviceWorker.register('sw.js'); await navigator.serviceWorker.ready;
    return firebase.messaging().getToken({vapidKey:pushKey(),serviceWorkerRegistration:reg});
  }
  async function pushSave(tok){
    var ref=R.db.doc('pushTokens/'+R.me), cur=[];
    try{var d=await ref.get(); cur=(d.exists&&d.data().tokens)||[];}catch(e){}
    var list=cur.filter(function(x){return x!==tok;}).concat([tok]).slice(-5);
    await ref.set({tokens:list,lang:pushLang(),updatedAt:Date.now()});
  }
  function renderPush(){
    var box=$('#pushBox'); if(!box)return;
    box.hidden=!(R.ready&&R.me&&mode()==='oda');
    $('#pushTitle').textContent=T('push_title'); $('#pushHelp').textContent=T('push_help');
    var on=localStorage.getItem('pushOn')==='1'&&pushSupported()&&Notification.permission==='granted';
    var b=$('#pushToggle'); b.textContent=PUSH.busy?T('push_busy'):(on?T('push_off'):T('push_on')); b.setAttribute('aria-pressed',on?'true':'false'); b.disabled=PUSH.busy;
  }
  async function pushEnable(){
    var st=$('#pushStatus'); st.textContent='';
    if(!pushSupported()){st.textContent=T('push_unsupported');return;}
    if(!pushKey()){st.textContent=T('push_notready');return;}
    PUSH.busy=true; renderPush();
    try{
      var perm=await Notification.requestPermission();
      if(perm!=='granted'){st.textContent=T('push_denied');return;}
      var tok=await pushGetToken(); if(!tok)throw new Error('token');
      await pushSave(tok); PUSH.token=tok; localStorage.setItem('pushOn','1'); st.textContent=T('push_ok');
    }catch(e){st.textContent=T('push_err')+((e&&e.message)||e);}
    finally{PUSH.busy=false; renderPush();}
  }
  async function pushDisable(){
    var st=$('#pushStatus'); PUSH.busy=true; renderPush();
    try{
      var tok=PUSH.token; if(!tok&&window.firebase&&firebase.messaging){try{tok=await pushGetToken();}catch(e){}}
      if(tok){var ref=R.db.doc('pushTokens/'+R.me); var d=await ref.get(); var cur=(d.exists&&d.data().tokens)||[]; await ref.set({tokens:cur.filter(function(x){return x!==tok;}),lang:pushLang(),updatedAt:Date.now()}); try{await firebase.messaging().deleteToken();}catch(e){}}
    }catch(e){}
    localStorage.removeItem('pushOn'); PUSH.token=null; PUSH.busy=false; st.textContent=T('push_offmsg'); renderPush();
  }
  $('#pushToggle').addEventListener('click',function(){ if(localStorage.getItem('pushOn')==='1'&&Notification.permission==='granted')pushDisable(); else pushEnable(); });
  // açıkken anahtarı tazele (anahtar değişebilir)
  function pushRefresh(){
    if(localStorage.getItem('pushOn')!=='1'||!pushSupported()||Notification.permission!=='granted'||!pushKey()||!R.me||!R.db)return;
    pushGetToken().then(function(tok){if(tok){PUSH.token=tok;return pushSave(tok);}}).catch(function(){});
  }
  window.__pushRender=renderPush; window.__pushRefresh=pushRefresh;""")
rep("    $('#ownerBox').hidden=true; renderAdmin();", "    $('#ownerBox').hidden=true; renderAdmin(); renderPush(); if(!R.pushChecked){R.pushChecked=true; pushRefresh();}")
open(p, 'w').write(t); print('ok')
