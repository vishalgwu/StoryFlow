import config from './playwright.matrix.config.js';
export default {...config,testMatch:['canvas.spec.js','continuation.spec.js'],outputDir:'test-results/cursor-matrix',reporter:[['list']]};
