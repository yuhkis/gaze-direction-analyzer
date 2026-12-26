#!/usr/bin/env python3
"""コミット済みのファイルから、配布用のZIPを dist/ に作る。

説明書のPDFは docs/ のHTMLから、macOS版のGoogle Chromeで作る。別の場所にあるChromeは、環境変数 CHROME で指定する。
入れるファイルは、review.html が読み込むものと、下の一覧だけ。
"""
import hashlib
import os
import re
import subprocess
import tempfile
import unicodedata
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CHROME = os.environ.get('CHROME', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
EXTRA = ['compare.py', 'LICENSE.txt', 'THIRD_PARTY_NOTICES.txt', 'lib/LICENSE.txt', 'lib/mediabunny-LICENSE.txt']
PDFS = {'docs/guide.html': 'はじめにお読みください.pdf', 'docs/record.html': '正面と8方向の確認_手順と記録.pdf'}


def git(*args):
    return subprocess.run(['git', '-C', str(ROOT), *args], check=True, capture_output=True).stdout


def pdf(html, folder):
    source, out = Path(folder) / 'source.html', Path(folder) / 'out.pdf'
    source.write_bytes(html)
    subprocess.run([CHROME, '--headless=new', '--disable-gpu', '--no-pdf-header-footer', f'--user-data-dir={folder}/profile',
                    f'--print-to-pdf={out}', source.as_uri()], check=True, capture_output=True, timeout=120)
    return out.read_bytes()


def main():
    if git('status', '--porcelain'):
        raise SystemExit('コミットしていない変更があります。')
    show = lambda name: git('show', 'HEAD:' + name)
    html = show('review.html').decode()
    version = re.search(r"analysisVersion='([^']+)'", show('app.js').decode()).group(1)
    names = ['review.html', *dict.fromkeys(n for n in re.findall(r'(?:src|href)="([^"#]+)"', html) if not n.startswith('data:')), *EXTRA]
    files = {n: show(n) for n in names}
    for source, name in PDFS.items():
        with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
            files[unicodedata.normalize('NFC', name)] = pdf(show(source), folder)
    top = f'gaze-direction-analyzer-{version}'
    out = ROOT / 'dist' / (top + '.zip')
    out.parent.mkdir(exist_ok=True)
    date = tuple(map(int, git('show', '-s', '--format=%cd', '--date=format:%Y %m %d %H %M %S', 'HEAD').split()))
    with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z:
        for name, data in files.items():
            z.writestr(zipfile.ZipInfo(f'{top}/{name}', date), data, zipfile.ZIP_DEFLATED)
    print(out.relative_to(ROOT), out.stat().st_size, 'バイト', len(files), 'ファイル')
    print('SHA-256', hashlib.sha256(out.read_bytes()).hexdigest())


if __name__ == '__main__':
    main()
