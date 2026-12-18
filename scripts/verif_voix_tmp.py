"""Temporaire : transcrit les voix de l'app pour repérer des mots répétés."""
import asyncio, json, os, re, urllib.request
import sys; sys.path.insert(0, os.path.dirname(__file__)); from gen_audio import fnv1a
from faster_whisper import WhisperModel
import edge_tts

import traceback
RES = {'items': [], 'edge': {}}
def main():
    B = 'https://baptmorvan-wq.github.io/portugais-pt/audio/'
    texts = json.load(open('content/tts_texts.json'))
    slow = set(json.load(urllib.request.urlopen(B + 'slow.json')))
    sel = [t for t in texts if re.search(r'\ba (minha|sua|nossa)\b', t, re.I)]
    sel += [t for t in texts if re.search(r'\bele\b', t, re.I)][:25]
    sel += [t for t in texts if t.startswith('A ') and t not in sel][:60]
    os.makedirs('/tmp/a', exist_ok=True)
    model = WhisperModel('medium', device='cpu', compute_type='int8')
    out = RES['items']
    for t in sel:
        h = fnv1a(t)
        for suf in ['', '-lent'] if h in slow else ['']:
            p = f'/tmp/a/{h}{suf}.mp3'
            try:
                urllib.request.urlretrieve(B + h + suf + '.mp3', p)
            except Exception as e:  # noqa: BLE001
                out.append({'text': t, 'file': h + suf, 'err': str(e)}); continue
            import subprocess, numpy as np
            raw = subprocess.run(['ffmpeg','-loglevel','error','-i',p,'-f','f32le','-ac','1','-ar','16000','-'],capture_output=True,check=True).stdout
            segs, _ = model.transcribe(np.frombuffer(raw, np.float32), language='pt', word_timestamps=True, beam_size=5, condition_on_previous_text=False)
            words = [(w.word, round(w.start, 2), round(w.end, 2), round(w.probability, 2)) for s in segs for w in s.words]
            out.append({'text': t, 'file': h + suf, 'heard': ''.join(w[0] for w in words).strip(), 'words': words})
            print(t, '=>', out[-1]['heard'], flush=True)

    async def bounds(t):
        r = []
        async for ch in edge_tts.Communicate(t, 'pt-PT-RaquelNeural', boundary='WordBoundary').stream():
            if ch['type'] == 'WordBoundary':
                r.append((ch.get('text'), ch['offset'] / 1e7, ch['duration'] / 1e7))
        return r
    edge = RES['edge']
    for t in [x for x in sel if re.search(r'\ba minha\b', x, re.I)]:
        try:
            edge[t] = asyncio.run(bounds(t))
        except Exception as e:  # noqa: BLE001
            edge[t] = str(e)

try:
    main()
except Exception:
    RES['error'] = traceback.format_exc()
    print(RES['error'])
json.dump(RES, open('verif-voix-resultats.json', 'w'), ensure_ascii=False, indent=1)
