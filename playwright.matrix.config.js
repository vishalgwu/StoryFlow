import config from './playwright.config.js';
export default { ...config, testMatch: ['release.spec.js', 'study.spec.js'], projects: [
  { name: 'chrome', use: { browserName: 'chromium', channel: 'chrome' } },
  { name: 'edge', use: { browserName: 'chromium', channel: 'msedge' } },
  { name: 'firefox', use: { browserName: 'firefox', channel: undefined } },
  { name: 'webkit', use: { browserName: 'webkit', channel: undefined } }
] };
