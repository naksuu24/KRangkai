"""Rule-based Indonesian syllabifier (orthographic, PUEBI/EYD V pemenggalan rules).

Rules implemented
- Vowels: a i u e o (é treated as e). y and w are consonants.
- Digraphs ng, ny, sy, kh are one consonant.
- Diphthongs ai, au, ei, oi form one nucleus (pan.tai, sau.da.ra, ha.ri.mau, sur.vei),
  except when followed by exactly one word-final consonant, where native roots split
  them (la.ut, ma.in, da.un, ba.ik).
- Derived words are counted as root syllables + affix syllables (see build.py), so
  ma.i.nan (main+an) keeps the root's split and ki.lau.an keeps the root's diphthong.
- Any other vowel sequence is split (ra.di.o, su.a.sa.na).
- One consonant between vowels goes to the next syllable (VCV -> V.CV).
- Two or more consonants between vowels: first one closes the previous syllable,
  the rest open the next (man.di, in.stru.men, ap.ril), per PUEBI.
The syllable COUNT depends only on how vowel nuclei are grouped, so the consonant
rules never change the count.
"""
import re

VOW = set('aiueo')
DIGRAPHS = ('ng', 'ny', 'sy', 'kh')
DIPH = {'ai', 'au', 'ei', 'oi'}


def units(word):
    w = word.replace('é', 'e').replace('è', 'e')
    out, i = [], 0
    while i < len(w):
        two = w[i:i + 2]
        if two in DIGRAPHS:
            out.append(two); i += 2
        else:
            out.append(w[i]); i += 1
    return out


def syllabify(word):
    """Return list of syllables for a single a-z word (no hyphen)."""
    u = units(word)
    # group nuclei
    nuclei = []  # list of (start,end) indexes into u (end exclusive)
    i = 0
    while i < len(u):
        if u[i] in VOW:
            j = i + 1
            if j < len(u) and u[j] in VOW and (u[i] + u[j]) in DIPH:
                # diphthong, unless it is followed by exactly one word-final consonant
                # (la.ut, ma.in, ba.ik, da.un) where native roots split the vowels
                final_single_c = (j + 2 == len(u)) and u[j + 1] not in VOW
                rest = ''.join(u[j + 1:])
                isme = u[j] == 'i' and re.match(r'(sme|stis|stik|s$|k$|ksis|ktis)', rest)
                if not final_single_c and not isme:
                    j += 1
            nuclei.append((i, j)); i = j
        else:
            i += 1
    if not nuclei:
        return [word]
    # boundaries
    bounds = [0]
    for (s1, e1), (s2, e2) in zip(nuclei, nuclei[1:]):
        ncons = s2 - e1
        if ncons <= 1:
            bounds.append(e1)
        else:
            bounds.append(e1 + 1)
    bounds.append(len(u))
    return [''.join(u[a:b]) for a, b in zip(bounds, bounds[1:])]


def count(word):
    return sum(len(syllabify(p)) for p in word.split('-') if p)


def slots(syl):
    """Split one syllable into (onset, nucleus, coda)."""
    m = re.fullmatch(r'([^aiueo]*)([aiueo]+)([^aiueo]*)', syl.replace('é', 'e'))
    if not m:
        return (syl, '', '')
    return m.groups()


if __name__ == '__main__':
    for w in ['merpati', 'pantai', 'laut', 'main', 'instrumen', 'april', 'masyarakat', 'akhir', 'radio',
              'mengabadikan', 'harimau', 'sungai', 'bangkrut', 'kesarjanaan']:
        print(w, '.'.join(syllabify(w)), count(w))
