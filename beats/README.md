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
- The keys are the genre ids: dancehall, reggae, hiphop, rap, trap, drill, rnb, kids. A genre with no beats is hidden.
- Pixabay beats (`px-<id>.mp3`) are cut to start on the first full bar (no slow intro) and to a whole number of bars so they loop cleanly; `user` and `page` are the Pixabay profile and track slugs shown as credits. `sub:'oldschool'` puts a Hip Hop beat in the Old school tab.

Only add tracks you have a license to publish (Envato Elements tracks need a project license for a public site).
