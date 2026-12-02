#!/usr/bin/env python3
"""
Génère les fichiers audio MP3 (voix neuronales pt-PT de Microsoft Edge, gratuites)
pour tous les textes du catalogue. Ne génère que les fichiers manquants.
Usage : python scripts/gen_audio.py [dossier_sortie]
Le nom de fichier est le hash FNV-1a du texte, identique à hashText() côté app.
"""
import asyncio, json, os, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ARGS = [a for a in sys.argv[1:] if not a.startswith('--')]
OUT = ARGS[0] if ARGS else os.path.join(ROOT, 'public', 'audio')
VOICE_MAIN = 'pt-PT-RaquelNeural'
VOICE_ALT = 'pt-PT-DuarteNeural'
# Budget de temps par publication : le reste sera généré à la publication suivante.
BUDGET_S = int(os.environ.get('AUDIO_BUDGET_S', '420'))
START = time.monotonic()
START_WALL = time.time()


def fnv1a(text: str) -> str:
    h = 0x811C9DC5
    data = text.strip().encode('utf-16-le')
    for i in range(0, len(data), 2):
        h ^= data[i] | (data[i + 1] << 8)
        h = (h * 0x01000193) & 0xFFFFFFFF
    return f'{h:08x}'


async def synth(text: str, voice: str, path: str) -> bool:
    import edge_tts
    for attempt in range(2):
        if time.monotonic() - START > BUDGET_S:
            return False
        try:
            await edge_tts.Communicate(text, voice).save(path + '.tmp')
            if os.path.getsize(path + '.tmp') > 500:
                os.replace(path + '.tmp', path)
                return True
        except Exception as e:  # noqa: BLE001
            print(f'  échec ({attempt + 1}/2) {text!r}: {e}', file=sys.stderr)
            await asyncio.sleep(2 * (attempt + 1))
    if os.path.exists(path + '.tmp'):
        os.remove(path + '.tmp')
    return False


async def main():
    os.makedirs(OUT, exist_ok=True)
    texts = json.load(open(os.path.join(ROOT, 'content', 'tts_texts.json'), encoding='utf-8'))
    dlg = json.load(open(os.path.join(ROOT, 'public', 'data', 'dialogues.json'), encoding='utf-8'))
    npc_lines = {t['npc']['pt'] for d in dlg['dialogues'] for t in d['turns']}
    piper_path = os.path.join(OUT, 'piper.json')
    piper = set(json.load(open(piper_path))) if os.path.exists(piper_path) else set()
    todo = [t for t in texts if fnv1a(t) in piper or not os.path.exists(os.path.join(OUT, fnv1a(t) + '.mp3'))]
    # Les mots isolés d'abord (les plus écoutés), puis les phrases.
    todo.sort(key=lambda t: (len(t.split()) > 3, t))
    print(f'{len(texts)} textes, {len(todo)} à générer')
    sem = asyncio.Semaphore(3)
    failures = 0

    # Test rapide : si le service ne répond pas, on n'insiste pas.
    if todo:
        probe = todo[0]
        if not await synth(probe, VOICE_MAIN, os.path.join(OUT, fnv1a(probe) + '.mp3')):
            print('Service vocal indisponible : l’app utilisera la voix de l’appareil.')
            todo = []
        else:
            todo = todo[1:]

    async def one(t):
        nonlocal failures
        async with sem:
            ok = await synth(t, VOICE_ALT if t in npc_lines else VOICE_MAIN, os.path.join(OUT, fnv1a(t) + '.mp3'))
            if not ok:
                failures += 1

    await asyncio.gather(*(one(t) for t in todo))
    still_piper = {h for h in piper if os.path.getmtime(os.path.join(OUT, h + '.mp3')) < START_WALL} if piper else set()
    json.dump(sorted(still_piper), open(piper_path, 'w'))
    have = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith('.mp3'))
    wanted = {fnv1a(t) for t in texts}
    index = [h for h in have if h in wanted]
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'))
    print(f'{len(index)} fichiers audio disponibles, {failures} échecs')


def piper_fill():
    """Complète les fichiers manquants avec Piper (voix pt-PT « tugão », libre, hors ligne).
    Ces fichiers sont notés dans piper.json pour être remplacés par la voix neuronale plus tard."""
    import subprocess, wave
    texts = json.load(open(os.path.join(ROOT, 'content', 'tts_texts.json'), encoding='utf-8'))
    missing = [t for t in texts if not os.path.exists(os.path.join(OUT, fnv1a(t) + '.mp3'))]
    if not missing:
        return
    print(f'Piper : {len(missing)} fichiers à compléter')
    model_dir = os.path.join(ROOT, '.piper')
    os.makedirs(model_dir, exist_ok=True)
    name = 'pt_PT-tugão-medium'
    model = os.path.join(model_dir, name + '.onnx')
    if not os.path.exists(model):
        from urllib.parse import quote
        from urllib.request import urlretrieve
        base = 'https://huggingface.co/rhasspy/piper-voices/resolve/main/pt/pt_PT/' + quote('tugão') + '/medium/' + quote(name)
        for ext in ('.onnx.json', '.onnx'):
            urlretrieve(base + ext, os.path.join(model_dir, name + ext))
    from piper import PiperVoice
    voice = PiperVoice.load(model)
    done = json.load(open(os.path.join(OUT, 'piper.json'))) if os.path.exists(os.path.join(OUT, 'piper.json')) else []
    for t in missing:
        h = fnv1a(t)
        wav = os.path.join(model_dir, h + '.wav')
        with wave.open(wav, 'wb') as w:
            if hasattr(voice, 'synthesize_wav'):
                voice.synthesize_wav(t, w)
            else:
                voice.synthesize(t, w)
        subprocess.run(['ffmpeg', '-loglevel', 'error', '-y', '-i', wav, '-ac', '1', '-b:a', '48k', os.path.join(OUT, h + '.mp3')], check=True)
        os.remove(wav)
        done.append(h)
    json.dump(sorted(set(done)), open(os.path.join(OUT, 'piper.json'), 'w'))
    wanted = {fnv1a(t) for t in texts}
    index = sorted(f[:-4] for f in os.listdir(OUT) if f.endswith('.mp3') and f[:-4] in wanted)
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'))
    print(f'{len(index)} fichiers audio disponibles après Piper')


if __name__ == '__main__':
    if '--piper' in sys.argv:
        piper_fill()
    else:
        asyncio.run(main())
