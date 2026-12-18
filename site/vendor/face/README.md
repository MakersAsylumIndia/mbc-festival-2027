# Face finder files

Used by `site/face-crop.js` to find the face in a person's photo, so the crop
circle starts on it. Loaded only when someone picks a photo of a person (the host,
co-host and speaker forms) or opens Photos on the team pages. Nothing leaves the browser.

- `tf-core.min.js`, `tf-backend-cpu.min.js`, `tf-converter.min.js`: TensorFlow.js 4.22.0
  (npm `@tensorflow/tfjs-core`, `@tensorflow/tfjs-backend-cpu`, `@tensorflow/tfjs-converter`)
- `blazeface.min.js`: npm `@tensorflow-models/blazeface` 0.1.0 (`dist/blazeface.min.umd.js`)
- `model.json`, `group1-shard1of1.bin`: the BlazeFace model
  (tfhub.dev/tensorflow/tfjs-model/blazeface/1/default/1)

All Apache License 2.0, by Google. Kept here, not loaded from another site, so the
pages need no new outside address in the Content Security Policy.
