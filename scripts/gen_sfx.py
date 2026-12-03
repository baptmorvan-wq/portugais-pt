#!/usr/bin/env python3
"""Génère les sons d'interface de public/sfx/ (à lancer à la main, les MP3 sont commités).

Sources libres uniquement :
- kit SND, paquet npm snd-lib 1.2.4 (licence MIT) : téléchargé avec `npm pack` ;
- sons de synthèse (cloche, marimba, goutte) calculés ici avec numpy.
Chaque son est coupé au début (aucun silence) pour partir au moment exact du toucher.
"""
import json, os, subprocess, sys, tarfile, tempfile, wave
import numpy as np

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sfx')
SR = 44100

# nom de fichier -> (kit SND, nom dans le kit, durée max en s)
SND = {
    'correct': ('01', 'notification', 0.4),
    'wrong': ('01', 'caution', 0.3),
    'tap': ('01', 'button', 0.15),
    'combo': ('01', 'celebration', 1.0),
    'complete': ('02', 'celebration', 3.0),
    # Choix « réussite »
    'success-snd-notif': ('01', 'notification', 0.4),
    'success-snd-select': ('02', 'select', 0.4),
    'success-snd-chime': ('03', 'notification', 0.8),
    'success-snd-pop': ('03', 'select', 0.3),
    # Choix « paire »
    'pair-snd-toggle': ('01', 'toggle_on', 0.15),
    'pair-snd-tap': ('02', 'tap_02', 0.25),
    'pair-snd-bulle': ('03', 'toggle_on', 0.3),
}


def run(*a):
    subprocess.run(a, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def to_mp3(src, dst, start=None, dur=None, gain_db=0):
    args = ['ffmpeg', '-y', '-hide_banner', '-loglevel', 'error']
    if start is not None:
        args += ['-ss', str(start), '-t', str(dur)]
    args += ['-i', src, '-ac', '1', '-af',
             f'silenceremove=start_periods=1:start_threshold=-50dB,volume={gain_db}dB,afade=t=out:st={max(0.01, (dur or 1) - 0.03)}:d=0.03',
             '-c:a', 'libmp3lame', '-b:a', '96k', dst]
    run(*args)


def write_wav(path, x):
    x = np.clip(x / max(1e-9, np.abs(x).max()) * 0.5, -1, 1)  # crête ~ -6 dB
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 32767).astype(np.int16).tobytes())


def note(freq, dur, partials=((1, 1.0), (2, 0.35), (3, 0.12)), decay=6.0, attack=0.003):
    t = np.arange(int(SR * dur)) / SR
    env = np.minimum(1, t / attack) * np.exp(-decay * t)
    return sum(a * np.sin(2 * np.pi * freq * k * t) for k, a in partials) * env


def seq(notes, total):
    out = np.zeros(int(SR * total))
    for at, x in notes:
        i = int(SR * at)
        out[i:i + len(x)] += x[: len(out) - i]
    return out


SYNTH = {
    # Deux notes de cloche montantes (quinte), brillantes et courtes.
    'success-cloche': lambda: seq([(0, note(1046.5, 0.5, ((1, 1), (2.76, 0.3), (5.4, 0.1)), 7)),
                                   (0.075, note(1568.0, 0.6, ((1, 1), (2.76, 0.3), (5.4, 0.1)), 6))], 0.6),
    # Marimba : timbre boisé, tierce majeure montante.
    'success-marimba': lambda: seq([(0, note(659.3, 0.35, ((1, 1), (4, 0.25), (10, 0.05)), 11)),
                                    (0.07, note(830.6, 0.45, ((1, 1), (4, 0.25), (10, 0.05)), 9))], 0.5),
    # Goutte : note brève qui monte légèrement, très discrète.
    'pair-goutte': lambda: (lambda t: np.sin(2 * np.pi * (900 * t + 1200 * t * t)) * np.minimum(1, t / 0.002) * np.exp(-30 * t))(np.arange(int(SR * 0.14)) / SR),
    # Clochette : une seule note aiguë et courte.
    'pair-clochette': lambda: note(1760, 0.25, ((1, 1), (2.76, 0.25)), 14),
}


def main():
    os.makedirs(OUT, exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        run('npm', 'pack', 'snd-lib@1.2.4', '--pack-destination', tmp)
        with tarfile.open(os.path.join(tmp, 'snd-lib-1.2.4.tgz')) as t:
            t.extractall(tmp, filter='data')
        sprite = os.path.join(tmp, 'package', 'assets', 'sounds', 'sprite')
        for name, (kit, key, maxd) in SND.items():
            m = json.load(open(os.path.join(sprite, kit, 'audioSprite.json')))['spritemap'][key]
            dur = min(maxd, m['end'] - m['start'] + 0.05)
            to_mp3(os.path.join(sprite, kit, 'audioSprite.mp3'), os.path.join(OUT, name + '.mp3'), m['start'], dur,
                   -4 if name.startswith('pair') else 0)
        for name, fn in SYNTH.items():
            wav = os.path.join(tmp, name + '.wav')
            write_wav(wav, fn())
            to_mp3(wav, os.path.join(OUT, name + '.mp3'), None, 0.6, -4 if name.startswith('pair') else 0)
    # La paire par défaut reste le nom historique.
    run('cp', os.path.join(OUT, 'pair-snd-toggle.mp3'), os.path.join(OUT, 'pair.mp3'))
    print('ok', sorted(os.listdir(OUT)))


if __name__ == '__main__':
    sys.exit(main())
