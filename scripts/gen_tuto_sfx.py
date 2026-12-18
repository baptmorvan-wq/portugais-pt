#!/usr/bin/env python3
"""Sons aquatiques des didacticiels de Sardi (public/sfx/tuto-*.mp3), calculés ici : aucune source externe.

Les bulles suivent le modèle physique de Minnaert (une bulle d'air dans l'eau sonne à f ≈ 3,26 / rayon,
avec un amortissement et une légère montée de hauteur), comme en synthèse sonore « procédurale » :
c'est ce qui donne le vrai « bloup » d'une bulle, pas un bip.
- tuto-swim : Sardi nage (souffle d'eau qui passe + traînée de bulles), 0,9 s ;
- tuto-blub : deux ou trois bulles quand Sardi se met à parler, 0,35 s ;
- tuto-pop  : bulle qui éclate quand l'élève touche le bon bouton, 0,2 s ;
- tuto-done : gerbe de bulles qui montent à la fin du didacticiel, 1,3 s.
Lancer : python3 scripts/gen_tuto_sfx.py (les MP3 sont commités).
"""
import os, subprocess, tempfile, wave
import numpy as np

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'sfx')
SR = 44100
rng = np.random.default_rng(28)


def bubble(r_mm, dur=None, amp=1.0, rise=0.12):
    """Une bulle de rayon r_mm : sinus amorti dont la fréquence monte un peu (la bulle remonte et s'étire)."""
    f0 = 3260 / r_mm
    d = 0.043 * f0 + 0.0014 * f0 ** 1.5  # amortissement (van den Doel)
    dur = dur or min(0.5, 7 / d)
    t = np.arange(int(SR * dur)) / SR
    f = f0 * (1 + rise * d * t)
    ph = 2 * np.pi * np.cumsum(f) / SR
    env = np.minimum(1, t / 0.0015) * np.exp(-d * t)
    return amp * np.sin(ph) * env


def mix(parts, total):
    out = np.zeros(int(SR * total))
    for at, x in parts:
        i = int(SR * at)
        if i >= len(out):
            continue
        n = min(len(x), len(out) - i)
        out[i:i + n] += x[:n]
    return out


def lowpass_sweep(x, f_from, f_to):
    """Filtre passe-bas du 1er ordre dont la coupure glisse (eau qui s'ouvre puis se referme)."""
    fc = np.interp(np.arange(len(x)), [0, len(x) // 2, len(x) - 1], [f_from, f_to, f_from])
    a = np.exp(-2 * np.pi * fc / SR)
    y = np.zeros_like(x)
    acc = 0.0
    for i in range(len(x)):
        acc = (1 - a[i]) * x[i] + a[i] * acc
        y[i] = acc
    return y


def swish(dur, f_lo=250, f_hi=1400):
    n = int(SR * dur)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    y = lowpass_sweep(lowpass_sweep(noise, f_lo, f_hi), f_lo, f_hi)
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.6
    return y * env


def swim():
    parts = [(0, swish(0.85) * 0.9)]
    at = 0.12
    for k in range(9):
        r = rng.uniform(1.6, 3.6)
        parts.append((at, bubble(r, amp=rng.uniform(0.25, 0.5))))
        at += rng.uniform(0.04, 0.09)
    return mix(parts, 0.95)


def blub():
    return mix([(0, bubble(4.2, amp=0.9)), (0.09, bubble(3.1, amp=0.6)), (0.17, bubble(2.4, amp=0.45))], 0.38)


def pop():
    click = rng.standard_normal(int(SR * 0.004)) * np.linspace(1, 0, int(SR * 0.004)) * 0.5
    return mix([(0, bubble(2.0, amp=1.0, rise=0.25)), (0.0, click)], 0.2)


def done():
    parts = [(0, swish(0.6, 200, 900) * 0.5)]
    at = 0.05
    for k in range(16):
        # de grosses bulles graves vers de petites aiguës : la gerbe monte
        r = np.interp(k, [0, 15], [5.0, 1.5]) * rng.uniform(0.85, 1.15)
        parts.append((at, bubble(r, amp=rng.uniform(0.45, 0.8))))
        at += rng.uniform(0.035, 0.075)
    return mix(parts, 1.3)


def write(name, x, target_db):
    x = x / max(1e-9, np.abs(x).max()) * 0.5
    with tempfile.TemporaryDirectory() as tmp:
        wav = os.path.join(tmp, name + '.wav')
        with wave.open(wav, 'wb') as w:
            w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
            w.writeframes((np.clip(x, -1, 1) * 32767).astype(np.int16).tobytes())
        e = np.abs(x)
        loud = x[e > e.max() * 0.03]
        gain = target_db - 20 * np.log10(np.sqrt(np.mean(loud ** 2)) + 1e-9)
        dur = len(x) / SR
        subprocess.run(['ffmpeg', '-y', '-v', 'error', '-i', wav, '-af',
                        f'volume={gain:.1f}dB,afade=t=out:st={dur - 0.04:.3f}:d=0.04', '-c:a', 'libmp3lame', '-b:a', '96k',
                        os.path.join(OUT, name + '.mp3')], check=True)
        print(name, f'{gain:+.1f} dB')


if __name__ == '__main__':
    write('tuto-swim', swim(), -26)
    write('tuto-blub', blub(), -24)
    write('tuto-pop', pop(), -22)
    write('tuto-done', done(), -23)
