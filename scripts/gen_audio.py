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


# Voix lente : les mots séparés par un court silence, puis un peu ralentie (sans changer la hauteur).
SLOW_GAP_S = 0.25
SLOW_TEMPO = 0.85
SR = 24000


def multi(text: str) -> bool:
    """Plusieurs mots : la voix lente sépare les mots (un mot seul est juste ralenti dans l'app)."""
    return len(text.split()) > 1


def slow_path(h: str) -> str:
    return os.path.join(OUT, h + '-lent.mp3')


def make_slow(mp3: str, bounds: list, out: str) -> bool:
    """Fabrique la version lente à partir de l'audio normal et des limites de mots (en secondes)."""
    import subprocess
    from array import array
    words = [(o, d) for o, d, t in bounds if any(c.isalpha() for c in t)]
    if len(words) < 2:
        return False
    raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', mp3, '-f', 's16le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    pcm = array('h')
    pcm.frombytes(raw[: len(raw) // 2 * 2])
    n = len(pcm)
    # Coupe au milieu de l'écart entre la fin d'un mot et le début du suivant.
    cuts = []
    for (o1, d1), (o2, _) in zip(words, words[1:]):
        end = o1 + d1
        c = (end + o2) / 2 if o2 > end else o2
        i = int(c * SR)
        if 0 < i < n and (not cuts or i > cuts[-1]):
            cuts.append(i)
    if not cuts:
        return False
    fade = int(0.006 * SR)
    gap = array('h', [0]) * int(SLOW_GAP_S * SR)
    outpcm = array('h')
    prev = 0
    for i in cuts + [n]:
        seg = pcm[prev:i]
        # Petits fondus aux coupures : pas de clic.
        L = len(seg)
        for k in range(min(fade, L)):
            if prev > 0:
                seg[k] = int(seg[k] * k / fade)
            if i < n:
                seg[L - 1 - k] = int(seg[L - 1 - k] * k / fade)
        outpcm.extend(seg)
        if i < n:
            outpcm.extend(gap)
        prev = i
    subprocess.run(
        ['ffmpeg', '-loglevel', 'error', '-y', '-f', 's16le', '-ar', str(SR), '-ac', '1', '-i', '-', '-filter:a', f'atempo={SLOW_TEMPO}', '-b:a', '48k', out + '.tmp.mp3'],
        input=outpcm.tobytes(),
        check=True,
    )
    os.replace(out + '.tmp.mp3', out)
    return True


async def synth(text: str, voice: str, path: str) -> bool:
    """Voix normale (et lente si plusieurs mots). Faux si le service refuse."""
    import edge_tts
    for attempt in range(3):
        if time.monotonic() - START > BUDGET_S:
            return False
        try:
            audio = bytearray()
            bounds = []
            async for ch in edge_tts.Communicate(text, voice, boundary='WordBoundary').stream():
                if ch['type'] == 'audio':
                    audio += ch['data']
                elif ch['type'] == 'WordBoundary':
                    bounds.append((ch['offset'] / 1e7, ch['duration'] / 1e7, ch.get('text', '')))
            if len(audio) > 500:
                with open(path + '.tmp', 'wb') as f:
                    f.write(audio)
                os.replace(path + '.tmp', path)
                if multi(text):
                    try:
                        make_slow(path, bounds, slow_path(fnv1a(text)))
                    except Exception as e:  # noqa: BLE001
                        print(f'  voix lente ratée {text!r}: {e}', file=sys.stderr)
                return True
        except Exception as e:  # noqa: BLE001
            print(f'  échec ({attempt + 1}/3) {text!r}: {e}', file=sys.stderr)
            # Le service limite les demandes trop rapprochées : on ralentit nettement.
            await asyncio.sleep(5 * (attempt + 1))
    if os.path.exists(path + '.tmp'):
        os.remove(path + '.tmp')
    return False


def write_indexes(texts):
    wanted = {fnv1a(t) for t in texts}
    files = set(os.listdir(OUT))
    index = sorted(f[:-4] for f in files if f.endswith('.mp3') and not f.endswith('-lent.mp3') and f[:-4] in wanted)
    slow = sorted(f[:-9] for f in files if f.endswith('-lent.mp3') and f[:-9] in wanted)
    json.dump(index, open(os.path.join(OUT, 'index.json'), 'w'))
    json.dump(slow, open(os.path.join(OUT, 'slow.json'), 'w'))
    return index, slow


async def main():
    os.makedirs(OUT, exist_ok=True)
    texts = json.load(open(os.path.join(ROOT, 'content', 'tts_texts.json'), encoding='utf-8'))
    dlg = json.load(open(os.path.join(ROOT, 'public', 'data', 'dialogues.json'), encoding='utf-8'))
    npc_lines = {t['npc']['pt'] for d in dlg['dialogues'] for t in d['turns']}
    piper_path = os.path.join(OUT, 'piper.json')
    piper = set(json.load(open(piper_path))) if os.path.exists(piper_path) else set()
    have = lambda t: os.path.exists(os.path.join(OUT, fnv1a(t) + '.mp3'))  # noqa: E731
    # D'abord ce qui manque ou n'a que la voix Piper (moins nette) : les mots isolés, puis les phrases.
    first = [t for t in texts if fnv1a(t) in piper or not have(t)]
    first.sort(key=lambda t: (len(t.split()) > 3, t))
    # Ensuite les phrases en voix neuronale à qui il manque la version lente (mots séparés).
    fs = set(first)
    then = [t for t in texts if t not in fs and multi(t) and not os.path.exists(slow_path(fnv1a(t)))]
    then.sort(key=lambda t: (len(t.split()), t))
    todo = first + then
    print(f'{len(texts)} textes, {len(first)} voix à générer, {len(then)} voix lentes à faire')
    sem = asyncio.Semaphore(int(os.environ.get('AUDIO_PARALLEL', '2')))
    failures = 0
    done = 0

    # Test rapide : si le service ne répond pas, on n'insiste pas.
    if todo:
        ok = False
        for probe in todo[:3]:
            if await synth(probe, VOICE_ALT if probe in npc_lines else VOICE_MAIN, os.path.join(OUT, fnv1a(probe) + '.mp3')):
                ok = True
                todo.remove(probe)
                break
        if not ok:
            print('Service vocal indisponible : on réessaiera à la prochaine publication.')
            todo = []

    async def one(t):
        nonlocal failures, done
        async with sem:
            if time.monotonic() - START > BUDGET_S:
                return
            ok = await synth(t, VOICE_ALT if t in npc_lines else VOICE_MAIN, os.path.join(OUT, fnv1a(t) + '.mp3'))
            if ok:
                done += 1
            else:
                failures += 1

    await asyncio.gather(*(one(t) for t in todo))
    still_piper = {h for h in piper if os.path.exists(os.path.join(OUT, h + '.mp3')) and os.path.getmtime(os.path.join(OUT, h + '.mp3')) < START_WALL} if piper else set()
    json.dump(sorted(still_piper), open(piper_path, 'w'))
    index, slow = write_indexes(texts)
    print(f'{len(index)} fichiers audio disponibles ({len(still_piper)} encore en voix Piper), {len(slow)} voix lentes, {done} générés, {failures} échecs')
    if os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a') as f:
            f.write(f'generated={done}\n')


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
    index, _ = write_indexes(texts)
    print(f'{len(index)} fichiers audio disponibles après Piper')


if __name__ == '__main__':
    if '--piper' in sys.argv:
        piper_fill()
    else:
        asyncio.run(main())
