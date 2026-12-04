"""Retro sci-fi theme ambient loop: "Channel Seven".

A 1970s "Berlin school" sequencer piece in A dorian at 104 bpm, the sound of
a film starship's computer room. An eight-note saw sequence runs in
sixteenths through a filter that slowly opens and closes, and is transposed
with the harmony every four bars. Under it sit a string-machine pad and a
sub bass, over it a slow lead with vibrato that enters in the third section,
and now and then the computer answers with a short run of blips. A soft
kick and hat join for the middle sections.

Ten sections of four bars, 40 bars in all (about 92 seconds); the last
chord (D) leads back into the first (Am), so the loop is seamless.

    python3 tools/ambient/retroscifi.py
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from synth import Song, env, fm, hat, hz, kick, lowpass, osc, pad, render, tone  # noqa: E402

np.random.seed(1977)
BPM = 104
S16 = 60.0 / BPM / 4          # one sixteenth note in seconds
BAR = 16 * S16
SECTION = 4 * BAR
# (bass root, minor?) per four-bar section.
CHORDS = [(33, True), (38, False), (33, True), (31, False), (40, True),
          (38, False), (33, True), (36, False), (31, False), (38, False)]
LENGTH = len(CHORDS) * SECTION
# The sequence, as semitones above the chord root (third: minor or major).
SEQ_MINOR = [0, 7, 12, 15, 12, 7, 14, 7]
SEQ_MAJOR = [0, 7, 12, 16, 12, 7, 14, 7]
# The lead, one phrase per section from the third on: (midi, bars).
LEAD = {
    2: [(76, 1.5), (79, 0.5), (81, 2)],
    3: [(79, 1), (78, 1), (74, 2)],
    4: [(76, 2), (79, 1), (83, 1)],
    5: [(81, 1.5), (78, 0.5), (74, 2)],
    6: [(76, 1), (72, 1), (69, 2)],
    7: [(72, 1), (76, 1), (79, 2)],
    8: [(83, 1.5), (79, 0.5), (74, 2)],
}


def seq_note(midi, cutoff, vol):
    """One sequencer step: a short saw blip through the moving filter."""
    dur = S16 * 1.6
    sig = lowpass(osc('saw', hz(midi), dur), cutoff)
    return sig * vol * env(len(sig), 0.004, 0.06, 0.35, 0.08)


def sequencer(song):
    for sec, (root, minor) in enumerate(CHORDS):
        pattern = SEQ_MINOR if minor else SEQ_MAJOR
        for n in range(64):
            start = sec * SECTION + n * S16
            # The filter breathes over the whole loop, so the loop point
            # falls where it is closed.
            sweep = 0.5 - 0.5 * np.cos(2 * np.pi * start / LENGTH * 3)
            accent = 1.0 if n % 8 == 0 else 0.72
            song.add(start, seq_note(root + 24 + pattern[n % 8], 500 + 2300 * sweep, 0.26 * accent))


def harmony(song):
    for sec, (root, minor) in enumerate(CHORDS):
        start = sec * SECTION
        third = 3 if minor else 4
        chord = [root + 24, root + 24 + third, root + 31, root + 38]
        song.add(start, pad(chord, SECTION + 2.5, kind='saw', vol=0.13, attack=1.8, release=2.5, cutoff=1100, spread=11))
        for half in (0, SECTION / 2):
            song.add(start + half, tone('triangle', root, SECTION / 2 + 0.4, vol=0.26, attack=0.08, decay=0.8, sustain=0.6, release=0.6))


def lead(song):
    for sec, phrase in LEAD.items():
        at = sec * SECTION
        for midi, bars in phrase:
            dur = bars * BAR
            song.add(at, tone('sine', midi, dur + 0.3, vol=0.13, attack=0.12, decay=0.3, sustain=0.8, release=0.35, vibrato=0.006))
            # A quiet octave below thickens it, like a two-oscillator lead.
            song.add(at, tone('triangle', midi - 12, dur + 0.3, vol=0.05, attack=0.15, sustain=0.8, release=0.35))
            at += dur


def computer(song):
    """Short runs of blips: the ship's computer thinking out loud."""
    for sec in (1, 3, 4, 6, 8, 9):
        start = sec * SECTION + BAR * 2.5 + np.random.randint(0, 8) * S16
        for k in range(np.random.randint(5, 9)):
            midi = 81 + int(np.random.choice([0, 2, 3, 7, 9, 12, 14]))
            song.add(start + k * S16, fm(midi, 0.12, ratio=1.0, index=0.4, vol=0.05, release=0.05, decay_index=12.0))


def pulse(song):
    """A soft four-on-the-floor heartbeat for sections three to nine."""
    for n in range(int(LENGTH / S16)):
        sec = int(n * S16 / SECTION)
        if sec < 2 or sec > 8:
            continue
        if n % 4 == 0:
            song.add(n * S16, kick(vol=0.34, pitch=50, dur=0.3))
        if n % 4 == 2:
            song.add(n * S16, hat(vol=0.05, dur=0.04))


def main():
    song = Song(LENGTH)
    sequencer(song)
    harmony(song)
    lead(song)
    computer(song)
    pulse(song)
    render('retroscifi', song, echo='0.8:0.7:216|433:0.3|0.18', quality=3)


if __name__ == '__main__':
    main()
