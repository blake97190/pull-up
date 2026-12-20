# Theme filter for the rhyme files (2026-12-20)

Every word on the board must fit the round's theme, and every round ends on a strong word.

- `emb.swift`: scores words against a theme with Apple's NLEmbedding word vectors (macOS). Used to shortlist candidates; the keep lists were then reviewed by hand.
- `keep-<lang>.py`: hand-checked on-theme partner words per theme (theme words themselves are always kept).
- `pairs.py <fr|es|pt> <dir>`: rebuilds rhymes-<lang>.json pairs from theme words + keep words using gen.py's sound rule (needs espeakng-loader + phonemizer).
- `strong.py`: strong final words per theme and language, written into each rhymes file as `_end`. The game holds back one of these pairs for the last bar.

Running `gen.py` alone regenerates the old, unfiltered lists: run the filter afterwards.
- `diss.py`: the Diss track theme is hand-written pairs (funny, never rude), added straight into each rhymes file.
- `old_wizard.json`: hand-written Olden days and Wizards pairs (generic wizard words only, no franchise names).
