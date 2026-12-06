export const PUBLIC_ASSETS = [
  'index.html', 'styles.css', 'study.html', 'study.css', 'walkthrough.html', 'demo/storyflow-demo.json',
  ...['ai-history', 'ai-historyui', 'ai-prompt', 'app', 'canvas', 'cursor', 'domain', 'explorer', 'generation', 'history', 'live-ai', 'memory', 'memoryui', 'navigation', 'review', 'reviewui', 'retrieval', 'summaries', 'summaryui', 'session', 'steering', 'steeringui', 'storage', 'story-cleanup', 'study', 'studyui'].map(name => `src/${name}.js`)
];
export const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
};
