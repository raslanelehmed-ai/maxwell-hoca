"""Kütüphane testi: kitap oluştur, içine birden çok PDF ekle, dosya/kitap sil.
Gerçek Cloudflare'e dokunmaz: worker/worker.js, tests/fake_api.mjs içinde bellek içi R2 ile çalışır.
Çalıştırma:
  python3 tests/make_test_page.py
  (cd tests && python3 -m http.server 8765) &
  node tests/fake_api.mjs &
  python3 tests/test_kutuphane.py        # sonunda "SONUÇ: HEPSİ GEÇTİ" yazmalı
"""
import asyncio, json, os, re, sys, tempfile, urllib.request
from playwright.async_api import async_playwright
BASE = 'http://127.0.0.1:8765/test.html'
API = 'http://127.0.0.1:8787'
FAILS = []
SEED = {'room/members': {'ids': ['u1', 'bot1']}, 'profiles/u1': {'name': 'Raslan Elahmed', 'email': 'raslanelehmed@gmail.com'}, 'profiles/bot1': {'name': 'Bot Test', 'email': 'bot.test@example.com'}}
def ok(n, c, i=''):
    if not c: FAILS.append(n)
    print(('PASS ' if c else 'FAIL ') + n + (' | ' + json.dumps(i, ensure_ascii=False)[:250] if i != '' else ''), flush=True)

def pdfs(d):
    out = []
    for name in ['Hafta_2.pdf', 'Hafta_10.pdf', 'Hafta_1.pdf']:
        p = os.path.join(d, name); open(p, 'wb').write(b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'); out.append(p)
    t = os.path.join(d, 'not.txt'); open(t, 'w').write('x'); out.append(t)
    return out

async def openp(ctx, uid, errs, w=1440, h=900):
    p = await ctx.new_page(); await p.set_viewport_size({'width': w, 'height': h})
    p.on('pageerror', lambda e: None if 'getIdToken is not a function' in str(e) else errs.append(uid + ' PAGEERR: ' + str(e)))  # sahte Firebase'de getIdToken yok (eski uyarı)
    async def to_api(route):
        u = route.request.url.replace('https://maxwell-hoca-api.raslanelehmed.workers.dev', API)
        await route.fulfill(response=await route.fetch(url=u))
    async def to_r2(route):
        u = re.sub(r'^https://pub-[a-z0-9]+\.r2\.dev/', API + '/__r2/', route.request.url).split('?')[0]
        await route.fulfill(response=await route.fetch(url=u))
    await p.route('https://maxwell-hoca-api.raslanelehmed.workers.dev/**', to_api)
    await p.route(re.compile(r'^https://pub-[a-z0-9]+\.r2\.dev/.*'), to_r2)
    await p.goto(BASE + '?uid=' + uid); await p.wait_for_timeout(1200)
    if await p.locator('#onbSkip').is_visible(): await p.click('#onbSkip')
    email = 'raslanelehmed@gmail.com' if uid == 'u1' else 'bot.test@example.com'
    await p.evaluate("a=>{SITE_CONFIG.apiBase=a;}", API)
    await p.evaluate("e=>{const u=firebase.auth().currentUser; u.getIdToken=()=>fetch('%s/__token?email='+encodeURIComponent(e)).then(r=>r.text());}" % API, email)
    p.on('dialog', lambda d: asyncio.ensure_future(d.accept()))
    await p.click('button[data-nav=lib]'); await p.wait_for_timeout(600)
    return p

LIST = "[...document.querySelectorAll('#bkList li button.f')].map(b=>b.textContent)"
SHELF = "[...document.querySelectorAll('#bkShelves .bk')].map(b=>b.querySelector('span').textContent+'|'+b.querySelector('i').textContent)"

async def main():
  d = tempfile.mkdtemp(); files = pdfs(d)
  async with async_playwright() as pw:
    exe = '/opt/pw-browsers/chromium' if os.path.exists('/opt/pw-browsers/chromium') else None
    br = await pw.chromium.launch(**({'executable_path': exe} if exe and os.path.isfile(exe) else {}))
    ctx = await br.new_context(); errs = []
    await ctx.add_init_script("try{if(!localStorage.getItem('__mockdb'))localStorage.setItem('__mockdb',%s)}catch(e){}" % json.dumps(json.dumps(SEED)))
    p = await openp(ctx, 'u1', errs)
    ok('sahip: yeni kitap formu görünüyor', await p.locator('#bkUp').is_visible())
    await p.fill('#bkUpTitle', 'Diferansiyel'); await p.click('#bkUpBtn'); await p.wait_for_timeout(800)
    ok('kitap oluşturulunca kitap penceresi açılıyor', await p.locator('#bkView').is_visible())
    ok('boş kitap mesajı', await p.locator('#bkFE').is_visible(), await p.text_content('#bkFE'))
    ok('dosya ekle düğmesi var', await p.locator('#bkAddL').is_visible())
    await p.set_input_files('#bkAddFile', files)
    try:
        await p.wait_for_function("document.querySelectorAll('#bkList li').length===3", timeout=8000)
    except Exception: print("DEBUG", await p.text_content("#bkUpMsg2"), errs, await p.evaluate("[...document.querySelectorAll('#bkList li')].length"))
    lst = await p.evaluate(LIST)
    ok('3 PDF eklendi, sıralı ve adları dosya adından', lst == ['Hafta 1', 'Hafta 2', 'Hafta 10'], lst)
    msg = await p.text_content('#bkUpMsg2')
    ok('mesaj: 3 eklendi, 1 atlandı', '3 dosya eklendi' in msg and '1 dosya atlandı' in msg, msg)
    await p.screenshot(path='/tmp/kitap_ici.png')
    await p.click('#bkList li:nth-child(2) button.f'); await p.wait_for_timeout(400)
    src = await p.get_attribute('#bkBody iframe', 'src')
    ok('dosyaya tıklayınca PDF açılıyor', bool(src) and src.endswith('.pdf'), src)
    ok('indirme düğmesi görünüyor', await p.locator('#bkDl').is_visible())
    await p.screenshot(path='/tmp/kitap_pdf.png')
    await p.click('#bkList li:nth-child(1) button.x'); await p.wait_for_timeout(800)
    lst = await p.evaluate(LIST)
    ok('dosya silindi', lst == ['Hafta 2', 'Hafta 10'], lst)
    ok('açık PDF silinmeyince açık kalıyor', await p.locator('#bkBody iframe').count() == 1)
    await p.click('#bkX'); await p.wait_for_timeout(300)
    sh = await p.evaluate(SHELF)
    ok('rafta 1 kitap, sırtında 2 dosya', sh == ['Diferansiyel|2'], sh)
    await p.screenshot(path='/tmp/raf.png')
    # eski yol: POST /notes tek PDF'li kitap
    tok = await p.evaluate("firebase.auth().currentUser.getIdToken()")
    r = await p.evaluate("async t=>{const fd=new FormData(); fd.set('title','Eski not'); fd.set('file',new Blob(['%PDF-1.4 x'],{type:'application/pdf'}),'a.pdf'); const r=await fetch(SITE_CONFIG.apiBase+'/notes',{method:'POST',headers:{Authorization:'Bearer '+t},body:fd}); return r.status}", tok)
    ok('eski yükleme yolu çalışıyor', r == 200, r)
    p2 = await openp(ctx, 'bot1', errs)
    ok('üye: yeni kitap formu gizli', not await p2.locator('#bkUp').is_visible())
    sh = await p2.evaluate(SHELF)
    ok('üye rafta iki kitabı görüyor', sorted(sh) == ['Diferansiyel|2', 'Eski not|1'], sh)
    await p2.click('#bkShelves .bk[title^="Diferansiyel"]'); await p2.wait_for_timeout(400)
    ok('üye: dosya ekle / sil düğmesi yok', not await p2.locator('#bkAdd').is_visible() and await p2.locator('#bkList button.x').count() == 0 and not await p2.locator('#bkDel').is_visible())
    st = await p2.evaluate("async()=>{const t=await firebase.auth().currentUser.getIdToken(); return (await fetch(SITE_CONFIG.apiBase+'/notes/book',{method:'POST',headers:{Authorization:'Bearer '+t,'Content-Type':'application/json'},body:JSON.stringify({title:'x'})})).status}")
    ok('üye sunucuda da kitap oluşturamıyor (401)', st == 401, st)
    await p2.click('#bkX')
    await p2.click('#bkShelves .bk[title^="Eski not"]'); await p2.wait_for_timeout(400)
    ok('tek dosyalı kitap doğrudan PDF açıyor', await p2.locator('#bkBody iframe').count() == 1)
    await p2.close()
    # telefon görünümü
    pm = await openp(ctx, 'u1', errs, 390, 844)
    await pm.click('#bkShelves .bk[title^="Diferansiyel"]'); await pm.wait_for_timeout(400)
    ok('telefon: önce dosya listesi', await pm.locator('#bkList').is_visible() and not await pm.locator('#bkBack').is_visible())
    await pm.screenshot(path='/tmp/tel_liste.png')
    await pm.click('#bkList li:nth-child(1) button.f'); await pm.wait_for_timeout(300)
    ok('telefon: PDF açılınca geri düğmesi', await pm.locator('#bkBack').is_visible() and not await pm.locator('#bkList').is_visible())
    await pm.click('#bkBack'); await pm.wait_for_timeout(200)
    ok('telefon: geri ile listeye dönüyor', await pm.locator('#bkList').is_visible())
    await pm.click('#bkDel'); await pm.wait_for_timeout(800)
    sh = await pm.evaluate(SHELF)
    ok('kitap silindi', sh == ['Eski not|1'], sh)
    keys = json.loads(urllib.request.urlopen(API + '/__keys').read())
    ok('silinen kitabın PDF\'leri buluttan da silindi', len([k for k in keys if k.startswith('pdf/')]) == 1, keys)
    # dil
    for lang, word in [('en', 'Add files'), ('ar', 'إضافة ملفات')]:
        await pm.evaluate("l=>{document.documentElement.lang=l; document.documentElement.dispatchEvent(new Event('langchange'));}", lang)
        await pm.click('#bkX') if await pm.locator('#bkView').is_visible() else None
        await pm.fill('#bkUpTitle', 'L' + lang); await pm.click('#bkUpBtn'); await pm.wait_for_timeout(700)
        t = await pm.text_content('#bkAddT')
        ok('dil ' + lang, word in t, t)
        await pm.click('#bkX')
    ok('sayfa hatası yok', not errs, errs)
    await br.close()
  print('SONUÇ: ' + ('HEPSİ GEÇTİ' if not FAILS else 'BAŞARISIZ: ' + ', '.join(FAILS)))
  sys.exit(1 if FAILS else 0)
asyncio.run(main())
