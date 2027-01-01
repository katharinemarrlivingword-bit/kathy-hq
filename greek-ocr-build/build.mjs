// Build only public, pinned OCR dependencies. Never reads user content.
import {mkdir,copyFile,writeFile} from 'node:fs/promises';
const root=new URL('./',import.meta.url), deps=new URL('node_modules/',root);
const dest=new URL('../public/greek-ocr-assets/',root);
await mkdir(dest,{recursive:true});
const files=[
 ['tesseract.js/dist/tesseract.min.js','tesseract.min.js'],
 ['tesseract.js/dist/worker.min.js','worker.min.js'],
 ['tesseract.js/dist/tesseract.min.js.LICENSE.txt','tesseract.min.js.LICENSE.txt'],
 ['tesseract.js/dist/worker.min.js.LICENSE.txt','worker.min.js.LICENSE.txt'],
 ['tesseract.js-core/tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm.js'],
 ['@tesseract.js-data/ell/4.0.0_best_int/ell.traineddata.gz','ell.traineddata.gz'],
 ['tesseract.js/LICENSE.md','TESSERACT-JS-LICENSE.md'],
 ['tesseract.js-core/LICENSE','TESSERACT-CORE-LICENSE.txt'],
 ['@tesseract.js-data/ell/README.md','GREEK-DATA-README.md']
];
for(const [source,target] of files)await copyFile(new URL(source,deps),new URL(target,dest));
await writeFile(new URL('NOTICE.txt',dest),'OCR: Tesseract.js 7.0.0 and its locked Tesseract core (Apache 2.0); Greek training data from @tesseract.js-data/ell 1.0.0. See included licences and upstream https://github.com/tesseract-ocr/tessdata_best. No personal data is included.\n');
console.log('Built Greek OCR assets (local recognition only).');
