#!/usr/bin/env python3
"""Build the plain-text word lists in data/ from the project's word-length research lexicon.

Inputs (from the word-length research, not stored in this repo):
  lexicon.csv          51k annotated KBBI words (syllable counts, labels, frequency)
  candidates_3syl.csv  3-syllable answer candidates with tiers

Usage:
  python3 tools/make_lists.py path/to/lexicon.csv path/to/candidates_3syl.csv

Outputs:
  data/answers.txt     daily answers, one per line, already in daily order
  data/guesses3.txt    every accepted 3-syllable guess, sorted
  data/words2.txt      2-syllable words, sorted (used for clitic guesses: rumah+ku)
  data/splits.txt      word<TAB>syllables for words the rule syllabifier splits wrongly
"""
import csv
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import syl  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')

# Fixed seed so the daily order never changes once published.
SEED = 20261218

# Answers that are fine as guesses but not as a daily puzzle.
ANSWER_BLOCKLIST = {
    'vagina', 'zionis', 'keparat', 'celaka', 'kafir', 'biadab', 'rasisme',
    'maksiat', 'kolera', 'autisme', 'marine', 'sodomi', 'idiot', 'teroris',
    'nasrani', 'lesbian', 'islami', 'kelamin', 'seksual', 'telanjang', 'orgasme',
    'komunis', 'yahudi', 'onani', 'neraka',
}


def norm(w):
    return w.replace('é', 'e').replace('è', 'e').lower()


def plain(w):
    return w.isascii() and w.isalpha()


def slot_ok(syllables):
    """Answers must fit the board nicely: onset of at most 2 letters, coda of 1 unit."""
    for s in syllables:
        on, nu, co = syl.slots(s)
        if not nu or len(on) > 2 or len(syl.units(co)) > 1 or len(nu) > 2:
            return False
    return True


def main(lex_path, cand_path):
    lex = {}
    for x in csv.DictReader(open(lex_path, encoding='utf-8')):
        lex[norm(x['word'])] = x

    guesses3, words2, splits = set(), set(), {}
    for w, x in lex.items():
        if not plain(w):
            continue
        rule = syl.syllabify(w)
        data_split = x.get('kbbi_syllabification') or ''
        if len(rule) == 3:
            guesses3.add(w)
        elif x['syl'] == '3' and data_split and len(data_split.split('.')) == 3 \
                and data_split.replace('.', '') == w:
            # rule gets the count wrong (ma.in.an vs mai.nan): store the real split
            guesses3.add(w)
            splits[w] = data_split
        if len(rule) == 2:
            words2.add(w)

    words2 -= set(splits)  # mainan is really ma.in.an, so mainanku is not 3 syllables
    two = words2
    # forms that KBBI lists as non-standard variants of another word (propinsi -> provinsi)
    nonstandard = set()
    for x in lex.values():
        for v in (x.get('nonbaku') or '').split('|'):
            if v:
                nonstandard.add(norm(v))
    answers = []
    for x in csv.DictReader(open(cand_path, encoding='utf-8')):
        w = norm(x['word'])
        L = lex.get(w, {})
        if x['tier'] != 'A' or x['kind'] != 'root' or x['field_label']:
            continue
        if not plain(w) or w in ANSWER_BLOCKLIST:
            continue
        if w in nonstandard or not x['pos']:  # empty POS = cross-reference entry
            continue
        if set(x['pos'].split('|')) & {'p', 'pron'}:
            continue
        if L.get('register') or L.get('regional') or L.get('foreign_label') or L.get('akronim') == '1':
            continue
        if (w.endswith(('ku', 'mu')) and w[:-2] in two) or (w.endswith('nya') and w[:-3] in two):
            continue
        rule = syl.syllabify(w)
        if '.'.join(rule) != x['syllables'] or not slot_ok(rule):
            continue
        if len(w) > 9:
            continue
        answers.append(w)
        guesses3.add(w)

    answers = sorted(set(answers))
    random.Random(SEED).shuffle(answers)

    os.makedirs(DATA, exist_ok=True)
    with open(os.path.join(DATA, 'answers.txt'), 'w') as f:
        f.write('\n'.join(answers) + '\n')
    with open(os.path.join(DATA, 'guesses3.txt'), 'w') as f:
        f.write('\n'.join(sorted(guesses3)) + '\n')
    with open(os.path.join(DATA, 'words2.txt'), 'w') as f:
        f.write('\n'.join(sorted(words2)) + '\n')
    with open(os.path.join(DATA, 'splits.txt'), 'w') as f:
        f.write(''.join('%s\t%s\n' % kv for kv in sorted(splits.items())))
    print('answers %d, guesses3 %d, words2 %d, split exceptions %d'
          % (len(answers), len(guesses3), len(words2), len(splits)))


if __name__ == '__main__':
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2])
