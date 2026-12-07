#!/usr/bin/env python3
"""Install the optional local Qinglong Telegram chart runtime, without touching global packages."""
import hashlib
import os
from pathlib import Path
import subprocess
import sys
import urllib.request

root = Path(os.environ.get('ZEEKR_CHART_HOME', '/ql/data/scripts/.zeekr-chart-runtime'))
root.mkdir(parents=True, exist_ok=True)
subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', '--no-input',
                '--upgrade', '--target', str(root / 'python'), 'pillow==11.3.0'], check=True)
url = 'https://raw.githubusercontent.com/google/fonts/main/ofl/notosanssc/NotoSansSC%5Bwght%5D.ttf'
with urllib.request.urlopen(url, timeout=90) as response:
    data = response.read()
if hashlib.sha256(data).hexdigest() != 'a3041811a78c361b1de50f953c805e0244951c21c5bd412f7232ef0d899af0da':
    raise SystemExit('Font hash mismatch; installation stopped')
font = root / 'font.ttf'
tmp = root / 'font.ttf.tmp'
tmp.write_bytes(data)
os.replace(tmp, font)
sys.path.insert(0, str(root / 'python'))
from PIL import ImageFont
ImageFont.truetype(str(font), 20)
print('Chart runtime ready:', root)
