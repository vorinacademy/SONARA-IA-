import fs from 'fs';

const transcriptPath = 'C:\\Users\\eumar\\.gemini\\antigravity-ide\\brain\\624db3b0-09e7-420d-bd43-d2a3ae003c6c\\.system_generated\\logs\\transcript.jsonl';

try {
  const content = fs.readFileSync(transcriptPath, 'utf8');
  const lines = content.split('\n');
  
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line);
      if (obj.step_index === 450) {
        console.log('Step 450 object:', JSON.stringify(obj, null, 2));
      }
    } catch (e) {}
  }
} catch (err) {
  console.error(err);
}
