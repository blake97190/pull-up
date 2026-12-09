# Pull Up!

**We bring the beat, you bring the flow.** A rhyme game on the beat: a word drops, you type rhymes in time, and five clean ones in a row make the MC shout for the pull up.

**Play:** https://blake97190.github.io/pull-up/

## How it works
1. **Pick your beat**: Hip Hop, Trap, Afrobeats, Dancehall, Bouyon, Kompa, Zouk, R&B, Coupé-Décalé, Soca or Reggae. Tap one to hear it.
2. **Pick your theme**: Beat vibe, Rap battle, Love, Party, Nature, Food or Hustle.
3. **Pick your level**: Chill, Normal or Wild.
4. Hit **Pull up, DJ!**

Perfect rhymes score full, slant rhymes half. Enter right on the beat for up to 1.5x, and keep a streak going to stack the multiplier. Earn up to three stars on every beat.

## Tech
One `index.html`, no build step and no dependencies. Every beat is synthesized live with the Web Audio API, the rhyme book is built in, and the sleeve art is drawn from each beat's own drum pattern. Best scores stay in your browser (localStorage).

## How a round works

Pick a beat, a word theme, a level (Chill, Normal, Wild) and a length (8, 16 or 32 bars). Words drop on beat 4 of each bar in rhyming colour pairs, and a bouncing mic hops tile to tile on every beat. Nothing to type: rap or sing out loud and land each bar on the word. Turn on REC to record your voice over the beat and download the take.

Studio beats: see `beats/README.md`.
