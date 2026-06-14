import fs from 'fs';

const transcriptPath = 'C:\\Users\\eumar\\.gemini\\antigravity-ide\\brain\\624db3b0-09e7-420d-bd43-d2a3ae003c6c\\.system_generated\\logs\\transcript.jsonl';

try {
  const content = fs.readFileSync(transcriptPath, 'utf8');
  const lines = content.split('\n');
  
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.content && obj.content.includes('[Frontend]')) {
        console.log(`Found content containing logs in step ${obj.step_index}!`);
        // Find all lines that look like logs
        const logLines = obj.content.split('\n').filter(l => l.includes('[Frontend]') || l.includes('Atualizando'));
        console.log('Total log lines found:', logLines.length);
        const counts = {};
        logLines.forEach(l => {
          counts[l] = (counts[l] || 0) + 1;
        });
        console.log('Counts:', counts);
        console.log('First 20 logs:');
        logLines.slice(0, 20).forEach((l, idx) => console.log(`${idx}: ${l}`));
      }
    } catch (e) {
      console.error(e);
    }
  }
} catch (err) {
  console.error(err);
}
