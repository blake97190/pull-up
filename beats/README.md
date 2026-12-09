# Studio beats

Drop licensed beat files here (mp3/m4a/wav), then list each one in `BEAT_FILES` in `index.html`:

```js
const BEAT_FILES={
  dancehall:{src:'beats/dancehall.mp3',bpm:96,offset:0.12},
};
```

- `bpm`: the track's tempo, so the mic hops on the real beat.
- `offset`: seconds from the start of the file to the first downbeat.
- The keys are the beat ids: dancehall, reggae, soca, hiphop, afro, coupe, kompa, trap, bouyon, zouk, rnb.

Beats without a file keep playing the built-in live synth version. Only add tracks you have a license to publish (Envato Elements tracks need a project license for a public site).
