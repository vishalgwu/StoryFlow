import { validateReceipt, validateConfiguration } from './ai-history.js';
export async function* streamStory(body, accessCode, signal) {
  const response = await fetch('/api/story', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessCode}` }, body: JSON.stringify(body), signal });
  if (!response.ok) {
    const failure = await response.json().catch(() => ({}));
    throw new Error(failure.error || `AI request failed (${response.status}).`);
  }
  if (!response.body) throw new Error('AI streaming is unavailable in this browser.');
  const reader = response.body.getReader(), decoder = new TextDecoder();
  let buffer = '', completed = false, started = false, receipted = false, count = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      buffer += decoder.decode(value, { stream: !done });
      if (buffer.length > 64000) throw new Error('AI returned an invalid stream.');
      let index;
      while ((index = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, index); buffer = buffer.slice(index + 1);
        if (!line.trim()) continue;
        const event = JSON.parse(line);
        if (event.type === 'error') throw new Error(event.error || 'AI request failed.');
        if (event.type === 'start' && typeof event.model === 'string' && event.model.length <= 120 && !completed && !started) { if (event.configuration !== undefined) validateConfiguration(event.configuration); started = true; yield event; }
        else if (event.type === 'text' && typeof event.text === 'string' && started && !receipted && !completed) {
          count += event.text.length;
          if (count > 20000) throw new Error('AI output exceeds the passage limit.');
          yield event;
        } else if (event.type === 'receipt' && started && !receipted && !completed) { validateReceipt(event.receipt); receipted = true; yield event; }
        else if (event.type === 'done' && count && !completed) completed = true;
        else throw new Error('AI returned an invalid stream.');
      }
      if (done) break;
    }
    if (!completed || buffer.trim()) throw new Error('AI stream ended early. Partial output was not applied.');
  } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
}
