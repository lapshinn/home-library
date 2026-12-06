# -*- coding: utf-8 -*-
"""Аудит обложек: пропорции, белые поля, разрешение.
Запуск: python tests/covers-audit.py  (из корня репозитория, нужен Pillow)
Выходной код 0 — всё хорошо, 1 — есть проблемы."""

import sys, pathlib
from PIL import Image

COV = pathlib.Path(__file__).parent.parent / 'covers'
THR = 235      # порог «почти белого» пикселя
MAX_MARGIN = 0.06  # максимум доли белых полей по каждой оси
RATIO_MIN, RATIO_MAX = 0.5, 1.4   # шире 0.85 — альбомные издания, показываются на паспарту (fit:contain в data.js); до 1.4 — очень широкие («Рождественская каша»)
MIN_W = 380

# допустимые отклонения по белым полям: это часть дизайна обложки, а не рамка фото
MARGIN_ALLOWLIST = {
    'ptitsa-zimoy.jpg': 'белый низ — снег с именами авторов, часть иллюстрации',
    'lovit-medvedya.jpg': 'белый фон — сам дизайн обложки',
    'makbratni.jpg': 'белый фон — сам дизайн обложки',
}

problems = []
files = sorted(COV.glob('*.jpg'))
for f in files:
    im = Image.open(f).convert('RGB')
    w, h = im.size
    ratio = w / h
    if w < MIN_W:
        problems.append(f'{f.name}: ширина {w}px < {MIN_W}')
    if not (RATIO_MIN <= ratio <= RATIO_MAX):
        problems.append(f'{f.name}: пропорции {w}x{h} (ratio {ratio:.2f}) вне {RATIO_MIN}–{RATIO_MAX}')

    # белые поля: по уменьшенной копии ищем рамку контента
    small = im.resize((min(w, 120), min(h, 160)))
    px = small.load()
    W, H = small.size
    l, r, t, b = W, 0, H, 0
    for y in range(H):
        for x in range(W):
            rr, gg, bb = px[x, y]
            if rr < THR or gg < THR or bb < THR:
                l = min(l, x); r = max(r, x); t = min(t, y); b = max(b, y)
    mx = (l + (W - 1 - r)) / W
    my = (t + (H - 1 - b)) / H
    if (mx > MAX_MARGIN or my > MAX_MARGIN) and f.name not in MARGIN_ALLOWLIST:
        problems.append(f'{f.name}: белые поля x={mx:.0%} y={my:.0%} (>{MAX_MARGIN:.0%})')

print(f'проверено обложек: {len(files)}')
if problems:
    print('ПРОБЛЕМЫ:')
    for p in problems:
        print(' -', p)
    sys.exit(1)
print('все обложки в одном формате — ок')
