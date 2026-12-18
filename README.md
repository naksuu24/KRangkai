# KRangkai: Rakitkata for Kindle

A word game in Bahasa Indonesia for jailbroken Kindle e-readers. Guess a
**three-syllable** word in six tries. Every syllable has three boxes: the first
letter(s) (*awal*), the vowel (*vokal*, the round box) and the last letter
(*akhir*). The game splits what you type into syllables as you type.

<img src="assets/screenshot.png" width="380" alt="Rakitkata on a Kindle-sized screen">

## Feedback

| Box | Meaning |
| --- | --- |
| black, white letter | right letter in this box |
| grey with □ | in the word, but in another box |
| white with × | not in the word |
| black with – | this box really is empty |
| dashed with ? | a letter is missing here |

`NG`, `NY`, `SY` and `KH` are single sounds and have their own keys.
Affixed words and the clitics `-ku -mu -nya -lah -kah -pun` are accepted as
guesses (`rumahku`), while the answers are curated common root words.

**Harian** gives everyone the same word each day (puzzle #1 is 18 Dec 2026).
**Latihan** gives random words, as many as you like. Progress and statistics are
saved on the device.

## Install on a Kindle

You need a jailbroken Kindle that can run scriptlets, the same setup as
[KWordle](https://github.com/crizmo/KWordle).

1. Download `builds/krangkai.zip` and unzip it.
2. Connect the Kindle by USB.
3. Copy the `krangkai` folder **and** `krangkai.sh` into the Kindle's
   `documents` folder.
4. Eject the Kindle.
5. Open the **Rakitkata** book in the library. It installs the app and starts it.

Run `krangkai.sh` again after copying a new version, so the updated files are
installed.

## Play in a browser

Open `krangkai/index.html` in any browser. It works offline with a physical
keyboard too (Enter to guess, Backspace to delete).

## How it is built

- `krangkai/`: the app. Plain ES5 JavaScript, no libraries, no network, so it
  runs in the Kindle's old WebKit. Black, white and grey only, no animations.
  Everything is sized from the screen width, from 600 px Kindles to the Scribe.
- `krangkai/js/words.js`: generated word data (about 250 KB).
- `data/`: the word lists as plain text. `answers.txt` is in daily order.
- `tools/make_lists.py`: makes `data/` from the Rakitkata research lexicon
  (KBBI words annotated with syllables, labels and frequency).
- `tools/build.py`: makes `words.js`, the cover icon, `krangkai.sh` and
  `builds/krangkai.zip`. Run it after changing anything:

  ```sh
  python3 tools/build.py   # needs Pillow
  ```

- `tools/syl.py`: the syllable rules (PUEBI). `main.js` has the same rules in
  JavaScript and gives the same split for every word in the lists.

## Credits

- Word data from KBBI (Badan Bahasa), via
  [dyazincahya/KBBI-SQL-database](https://github.com/dyazincahya/KBBI-SQL-database).
- Word frequency from [wordfreq](https://github.com/rspeer/wordfreq) and
  [hermitdave/FrequencyWords](https://github.com/hermitdave/FrequencyWords).
- Kindle launcher and widget config adapted from
  [KWordle](https://github.com/crizmo/KWordle) by kurizu (MIT, see
  [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)).
