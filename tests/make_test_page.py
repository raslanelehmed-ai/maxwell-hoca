"""public/index.html'den sahte Firebase'li test sayfası üretir: tests/test.html
Kullanım:  python3 tests/make_test_page.py && (cd tests && python3 -m http.server 8765)
Sayfa:     http://127.0.0.1:8765/test.html?uid=u1   (uid ile hangi kullanıcı olduğun seçilir)"""
import re, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
t = (root / 'public/index.html').read_text()
t = t.replace('<script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script>', '<script src="mockfb3.js"></script>')
t = re.sub(r'<script src="https://www.gstatic.com/firebasejs/[^"]+"></script>\n?', '', t)
t = re.sub(r'<link rel="preload" as="script" href="https://www.gstatic[^"]+">\n', '', t)
(root / 'tests/test.html').write_text(t)
print('tests/test.html hazır')
