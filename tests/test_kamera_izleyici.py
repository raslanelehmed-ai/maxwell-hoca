"""Otomatik kamera testi: iki kullanıcı (u1 = sahip, bot1 = üye) aynı odada.
Beklenen davranış: kamerası KAPALI olan kişi yine de başkalarını görür ("izleyici"),
ama onun boş kutusu başkalarına gösterilmez.
Çalıştırma:
  python3 tests/make_test_page.py
  (cd tests && python3 -m http.server 8765) &
  xvfb-run -a python3 tests/test_kamera_izleyici.py     # ekransız sunucuda
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright
CHROME='/usr/bin/google-chrome' if os.path.exists('/usr/bin/google-chrome') else None
FAILS=[]
BASE='http://127.0.0.1:8765/test.html'
SEED={'room/members':{'ids':['u1','bot1']},'profiles/u1':{'name':'Raslan Elahmed','email':'raslanelehmed@gmail.com'},'profiles/bot1':{'name':'Bot Test','email':'bot.test@example.com'}}
def ok(n,c,i=''):
    if not c: FAILS.append(n)
    print(('PASS ' if c else 'FAIL ')+n+(' | '+json.dumps(i,ensure_ascii=False)[:250] if i!='' else ''),flush=True)
TILES="(()=>[...document.querySelectorAll('#vids .vt')].map(t=>({n:t.querySelector('b').textContent,w:t.querySelector('video').videoWidth})))()"
async def openp(ctx,uid,errs):
    p=await ctx.new_page(); await p.set_viewport_size({'width':1440,'height':900})
    p.on('pageerror',lambda e: errs.append(uid+' PAGEERR: '+str(e)))
    await p.goto(BASE+'?uid='+uid); await p.wait_for_timeout(1500)
    if await p.locator('#onbSkip').is_visible(): await p.click('#onbSkip')
    # Yeni arayüz: önce ana ekrandaki "Odayı aç" ile oda sayfasına geç, sonra "Çalışma odası" modunu seç
    await p.click('#hhEnter'); await p.wait_for_timeout(300)
    await p.click('#modeSeg button[data-m=oda]'); await p.wait_for_timeout(300)
    await p.fill('#intent','x'); await p.click('#startBtn'); await p.wait_for_timeout(700)
    return p
async def main():
  async with async_playwright() as pw:
    b=await pw.chromium.launch(executable_path=CHROME,headless=False,args=['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--autoplay-policy=no-user-gesture-required'])
    ctx=await b.new_context(permissions=['camera','microphone']); errs=[]
    await ctx.add_init_script("if(!localStorage.getItem('__mockdb'))localStorage.setItem('__mockdb',%s)"%json.dumps(json.dumps(SEED)))
    await ctx.add_init_script("setInterval(()=>{try{const u=firebase.auth().currentUser;if(u&&!u.getIdToken)u.getIdToken=async()=>'t'}catch(e){}},50)")
    o=await openp(ctx,'u1',errs); bot=await openp(ctx,'bot1',errs)
    await o.click('#camBtn'); await bot.click('#camBtn'); await o.wait_for_timeout(6000)
    ok('both cams on: owner sees bot', any(t['n']!='Ben' and t['w']>0 for t in await o.evaluate(TILES)), await o.evaluate(TILES))
    # owner turns camera OFF -> must still see bot
    await o.click('#camBtn'); await o.wait_for_timeout(7000)
    to=await o.evaluate(TILES); tb=await bot.evaluate(TILES)
    ok('owner cam OFF: owner still sees bot video', len(to)==1 and to[0]['n']!='Ben' and to[0]['w']>0, to)
    ok('owner cam OFF: bot sees only itself (no empty owner tile)', len(tb)==1 and tb[0]['n']=='Ben', tb)
    await o.screenshot(path='/tmp/kamera_kapali.png',clip={'x':0,'y':0,'width':1440,'height':620})
    # bot also off -> nobody connected
    await bot.click('#camBtn'); await o.wait_for_timeout(5000)
    ok('both off: no tiles', len(await o.evaluate(TILES))==0 and len(await bot.evaluate(TILES))==0)
    # owner turns ON again -> bot (cam off) sees owner
    await o.click('#camBtn'); await o.wait_for_timeout(7000)
    tb=await bot.evaluate(TILES)
    ok('owner back ON: bot (cam off) sees owner video', len(tb)==1 and tb[0]['n']!='Ben' and tb[0]['w']>0, tb)
    await bot.click('#camBtn'); await o.wait_for_timeout(7000)
    ok('bot back ON: both see each other', any(t['n']!='Ben' and t['w']>0 for t in await o.evaluate(TILES)) and any(t['n']!='Ben' and t['w']>0 for t in await bot.evaluate(TILES)), [await o.evaluate(TILES),await bot.evaluate(TILES)])
    # owner ends session -> bot loses owner tile
    await o.click('#endBtn'); await o.click('#endBtn'); await o.wait_for_timeout(5000)
    tb=await bot.evaluate(TILES); ok('owner ends: bot sees only itself', len(tb)==1 and tb[0]['n']=='Ben', tb)
    ok('no page errors', not errs, errs[:4]); await b.close()
  print('SONUÇ:', 'HEPSİ GEÇTİ' if not FAILS else str(len(FAILS))+' test başarısız: '+', '.join(FAILS))
  sys.exit(1 if FAILS else 0)
asyncio.run(main())
