# Local Greek sign reading

Tiny first tries the browser's TextDetector. On a device without suitable
native Greek text recognition, it lazily opens a short-lived, same-origin
OCR frame using a pinned Tesseract.js Greek language model. It scales the
photo to a maximum of 1600 pixels on the long side before recognising text.
The image is never uploaded to Tiny, Cloudflare or an AI API, never added to
the sync/backup records, and never stored in localStorage. Removing the
photo or leaving Greek cancels the job; results are discarded if the photo
was replaced or the user has typed different text meanwhile. A 30-second
fallback and manual typing are available.

The OCR returns recognised Greek text, not a translation. Tiny looks it up
in the existing offline vocabulary, shows only known meanings, and asks the
user to check against the photographed sign. Unknown phrases still need a
translation. The added vocabulary is everyday standard Greek appropriate for
shops and property work, rather than a claim to teach the Cypriot dialect.

## Build and test

The Wrangler custom build hook runs the following reproducible steps:
```sh
npm ci --prefix greek-ocr-build --ignore-scripts --no-audit --no-fund
node greek-ocr-build/build.mjs
```
The generated approximately 5.2 MB static assets are not committed. Only
public OCR libraries and Greek language data are packaged. They are loaded
on demand, not on the home screen. The asset worker and frame have their
own restrictive CSP; all code, model data and images stay on the same origin.

```sh
node --test tests/*.test.mjs tests/preview-server.test.cjs
node tests/greek-ocr-browser-check.cjs
node tests/home-browser-check.cjs
npx wrangler deploy --dry-run
```

The OCR browser test uses a synthetic sign, disables native recognition,
checks the actual recognised Greek and vocabulary match, and intercepts
network requests. It is not a test on an actual iPhone or Mac, or a
guarantee of recognition quality for every photo. The ordinary preview
keeps its frame/worker restrictions unless explicitly started with OCR.
