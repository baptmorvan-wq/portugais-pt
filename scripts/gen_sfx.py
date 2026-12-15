#!/usr/bin/env python3
"""Génère les sons d'interface de public/sfx/ (à lancer à la main, les MP3 sont commités).

Sources libres uniquement :
- kit SND, paquet npm snd-lib 1.2.4 (licence MIT) : téléchargé avec `npm pack` ;
- sons de synthèse (cloche, marimba, goutte) calculés ici avec numpy ;
- sons choisis par Baptiste le 08/12/2026 (après écoute critique par Gemini, voir
  /mnt/project-files/sons/) : UI SFX, paquet npm uisfx 0.4.0 (sons CC0), et SFX Kit de
  Wyzowl, paquet npm @fastmotion/sfx 0.6.0 (sons CC0). `python3 gen_sfx.py --choix` ne refait que ceux-là.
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


# nom de fichier -> (paquet npm, fichier dans le paquet, volume moyen visé en dB, durée max en s)
CHOIX = {
    'success-soft': ('@fastmotion/sfx@0.6.0', 'sounds/notifications/notification-success-soft.flac', -19, 0.8),
    'wrong': ('uisfx@0.4.0', 'sounds/studio/cancel.mp3', -18, 0.6),
    'almost': ('uisfx@0.4.0', 'sounds/cinematic/info.mp3', -20, 0.8),
    'pair-zen-drop': ('uisfx@0.4.0', 'sounds/zen/drop.mp3', -22, 0.4),
    'combo': ('uisfx@0.4.0', 'sounds/cinematic/streak.mp3', -19, 1.5),
    'complete': ('@fastmotion/sfx@0.6.0', 'sounds/logo-stings/sting-warm-long.flac', -21, 4.0),
    'new-word': ('uisfx@0.4.0', 'sounds/cinematic/open.mp3', -22, 0.8),
    'tap': ('@fastmotion/sfx@0.6.0', 'sounds/interface/click-rocker-soft.flac', -24, 0.15),
    'next': ('uisfx@0.4.0', 'sounds/zen/forward.mp3', -26, 0.4),
    'goal': ('@fastmotion/sfx@0.6.0', 'sounds/logo-stings/sting-bold-short.flac', -20, 2.0),
}
# + 'streak' (mélange de deux sons @fastmotion/sfx, voir choix()).


def rms_db(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', path, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'],
                         check=True, capture_output=True).stdout
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768
    e = np.abs(x)
    x = x[e > e.max() * 0.03] if e.max() > 0 else x  # sans les silences
    return 20 * np.log10(np.sqrt(np.mean(x ** 2)) + 1e-9)


def choix():
    with tempfile.TemporaryDirectory() as tmp:
        for pkg in sorted({v[0] for v in CHOIX.values()}):
            d = os.path.join(tmp, pkg.replace('/', '_'))
            os.makedirs(d)
            run('npm', 'pack', pkg, '--pack-destination', d)
            tgz = [f for f in os.listdir(d) if f.endswith('.tgz')][0]
            with tarfile.open(os.path.join(d, tgz)) as t:
                t.extractall(d, filter='data')
        for name, (pkg, rel, target, maxd) in CHOIX.items():
            src = os.path.join(tmp, pkg.replace('/', '_'), 'package', rel)
            dst = os.path.join(OUT, name + '.mp3')
            wav = os.path.join(tmp, name + '.wav')
            run('ffmpeg', '-y', '-v', 'error', '-i', src, '-ac', '1', '-ar', str(SR), '-t', str(maxd),
                '-af', 'silenceremove=start_periods=1:start_threshold=-50dB', wav)
            gain = target - rms_db(wav)
            to_mp3(wav, dst, None, maxd, round(gain, 1))
            print(name, f'{gain:+.1f} dB')
        # Série prolongée : souffle qui monte (0 → 0,7 s) puis étincelle pile quand la flamme s'allume (0,7 s,
        # calé sur l'animation de StreakCelebration.tsx). Pas de coupe des silences : le timing compte.
        fm = os.path.join(tmp, '@fastmotion_sfx@0.6.0', 'package', 'sounds')
        wav = os.path.join(tmp, 'streak.wav')
        run('ffmpeg', '-y', '-v', 'error', '-ss', '0.45', '-i', os.path.join(fm, 'reverse-whooshes/reverse-whoosh-long-soft.flac'),
            '-i', os.path.join(fm, 'notifications/notification-success-sparkle.flac'), '-filter_complex',
            '[0]volume=0.9[a];[1]adelay=690,volume=1.0[b];[a][b]amix=inputs=2:duration=longest:normalize=0',
            '-ac', '1', '-ar', str(SR), '-t', '1.6', wav)
        gain = -20 - rms_db(wav)
        run('ffmpeg', '-y', '-v', 'error', '-i', wav, '-af', f'volume={round(gain, 1)}dB,afade=t=out:st=1.5:d=0.1',
            '-c:a', 'libmp3lame', '-b:a', '96k', os.path.join(OUT, 'streak.mp3'))
        print('streak', f'{gain:+.1f} dB')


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
    sys.exit(choix() if '--choix' in sys.argv else main())
