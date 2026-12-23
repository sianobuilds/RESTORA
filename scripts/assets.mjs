import fs from 'node:fs';
import path from 'node:path';
const root='public/runtime';
fs.mkdirSync(root,{recursive:true});
const sources={
 'ocr-worker.js':'tesseract.js/dist/worker.min.js',
 'tesseract-core-lstm.wasm.js':'tesseract.js-core/tesseract-core-lstm.wasm.js',
 'tesseract-core-lstm.wasm':'tesseract.js-core/tesseract-core-lstm.wasm',
 'kor.traineddata.gz':'@tesseract.js-data/kor/4.0.0_best_int/kor.traineddata.gz',
 'eng.traineddata.gz':'@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
};
for(const [target,source] of Object.entries(sources))fs.copyFileSync(path.join('node_modules',source),path.join(root,target));
