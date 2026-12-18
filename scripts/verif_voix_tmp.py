"""Temporaire : compare les anciennes voix lentes et les voix lentes recalées (transcription automatique)."""
import json, os, re, sys, subprocess, traceback, urllib.request
import numpy as np
sys.argv = ['x', '/tmp/a']
sys.path.insert(0, os.path.dirname(__file__))
import gen_audio as g
from faster_whisper import WhisperModel

RES = {'items': []}
B = 'https://baptmorvan-wq.github.io/portugais-pt/audio/'


def norm(s):
    return re.sub(r'[^\wà-ü]+', ' ', s.lower()).split()


def wer(ref, hyp):
    r, h = norm(ref), norm(hyp)
    d = list(range(len(h) + 1))
    for i in range(1, len(r) + 1):
        p, d[0] = d[0], i
        for j in range(1, len(h) + 1):
            p, d[j] = d[j], min(d[j] + 1, d[j - 1] + 1, p + (r[i - 1] != h[j - 1]))
    return d[len(h)] / max(1, len(r))


def main():
    texts = json.load(open('content/tts_texts.json'))
    slow = set(json.load(urllib.request.urlopen(B + 'slow.json')))
    cand = [t for t in texts if g.fnv1a(t) in slow and 3 <= len(t.split()) <= 9]
    sel = [t for t in cand if re.search(r'\b(a|o|e|é)\b', t)][::25][:120]
    os.makedirs('/tmp/a', exist_ok=True)
    model = WhisperModel('medium', device='cpu', compute_type='int8')

    def hear(p):
        raw = subprocess.run(['ffmpeg', '-loglevel', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', '16000', '-'], capture_output=True, check=True).stdout
        segs, _ = model.transcribe(np.frombuffer(raw, np.float32), language='pt', beam_size=5, condition_on_previous_text=False)
        return ''.join(s.text for s in segs).strip()

    for t in sel:
        h = g.fnv1a(t)
        try:
            urllib.request.urlretrieve(B + h + '.mp3', f'/tmp/a/{h}.mp3')
            urllib.request.urlretrieve(B + h + '-lent.mp3', f'/tmp/a/{h}-lent.mp3')
            subprocess.run(['cp', f'/tmp/a/{h}-lent.mp3', f'/tmp/a/{h}-old.mp3'], check=True)
            ok = g.repair_slow(h)
            old = hear(f'/tmp/a/{h}-old.mp3')
            new = hear(f'/tmp/a/{h}-lent2.mp3') if ok else ''
            RES['items'].append({'text': t, 'ok': ok, 'old': old, 'new': new, 'wer_old': round(wer(t, old), 3), 'wer_new': round(wer(t, new), 3)})
            print(RES['items'][-1], flush=True)
        except Exception as e:  # noqa: BLE001
            RES['items'].append({'text': t, 'err': str(e)})
    it = [x for x in RES['items'] if 'wer_old' in x]
    RES['summary'] = {'n': len(it), 'wer_old': sum(x['wer_old'] for x in it) / max(1, len(it)), 'wer_new': sum(x['wer_new'] for x in it) / max(1, len(it)),
                      'perfect_old': sum(x['wer_old'] == 0 for x in it), 'perfect_new': sum(x['wer_new'] == 0 for x in it)}


try:
    main()
except Exception:
    RES['error'] = traceback.format_exc()
    print(RES['error'])
json.dump(RES, open('verif-voix-resultats.json', 'w'), ensure_ascii=False, indent=1)
# v2
