"""Récupère l'audio déjà publié sur GitHub Pages (voix normales et lentes) pour l'app iPhone.

L'app native embarque toutes les voix : elle marche sans réseau dès l'installation.
Usage : python scripts/fetch_audio_pages.py https://<compte>.github.io/<depot>/
"""
import json
import os
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'audio')


def get(url: str, tries: int = 4) -> bytes | None:
    for i in range(tries):
        try:
            with urllib.request.urlopen(url, timeout=30) as r:
                return r.read()
        except Exception as e:  # noqa: BLE001
            if getattr(e, 'code', None) == 404:
                return None
            time.sleep(1 + 2 * i)
    return None


def main() -> None:
    base = sys.argv[1].rstrip('/') + '/audio/'
    os.makedirs(OUT, exist_ok=True)
    index = json.loads(get(base + 'index.json') or b'[]')
    slow = json.loads(get(base + 'slow.json') or b'[]')
    names = [h + '.mp3' for h in index] + [h + '-lent.mp3' for h in slow]
    todo = [n for n in names if not os.path.exists(os.path.join(OUT, n))]
    print(f'{len(index)} voix, {len(slow)} voix lentes, {len(todo)} fichiers à télécharger')

    def fetch(name: str) -> bool:
        data = get(base + name)
        if not data:
            return False
        with open(os.path.join(OUT, name), 'wb') as f:
            f.write(data)
        return True

    with ThreadPoolExecutor(max_workers=24) as pool:
        ok = sum(pool.map(fetch, todo))
    # On ne liste que les fichiers vraiment présents : l'app prend la voix de l'iPhone pour le reste.
    have = set(os.listdir(OUT))
    json.dump([h for h in index if h + '.mp3' in have], open(os.path.join(OUT, 'index.json'), 'w'))
    json.dump([h for h in slow if h + '-lent.mp3' in have], open(os.path.join(OUT, 'slow.json'), 'w'))
    print(f'{ok}/{len(todo)} téléchargés')
    if index and ok < len(todo) * 0.9:
        sys.exit('Trop de fichiers audio manquants.')


if __name__ == '__main__':
    main()
