# Studio beats

Drop licensed beat files here (mp3/m4a/wav), then list them under their genre in `BEAT_FILES` in `index.html`. Each genre takes as many tracks as you like; they appear in that genre's tab next to the 3 built-in beats:

```js
const BEAT_FILES={
  dancehall:[
    {name:'Night Shift',src:'beats/dancehall-night-shift.mp3',bpm:96,offset:0.12},
    {name:'Gully Bounce',src:'beats/dancehall-gully-bounce.mp3',bpm:100,offset:0},
  ],
};
```

- `bpm`: the track's tempo, so the mic hops on the real beat.
- `offset`: seconds from the start of the file to the first downbeat.
- The keys are the genre ids: dancehall, reggae, soca, hiphop, afro, coupe, kompa, trap, bouyon, zouk, rnb.

Genres without files still have their 3 built-in synth beats. Only add tracks you have a license to publish (Envato Elements tracks need a project license for a public site).
