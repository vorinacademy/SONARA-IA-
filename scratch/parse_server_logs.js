import fs from 'fs';

const logPath = 'C:\\Users\\eumar\\.gemini\\antigravity-ide\\brain\\624db3b0-09e7-420d-bd43-d2a3ae003c6c\\.system_generated\\tasks\\task-89.log';

try {
  const content = fs.readFileSync(logPath, 'utf8');
  const lines = content.split('\n');
  
  // Get last 100 lines containing GET /api/briefings
  const filtered = lines.filter(l => l.includes('GET /api/briefings'));
  console.log('Total GET /api/briefings logs:', filtered.length);
  console.log('Last 20 entries:');
  filtered.slice(-20).forEach(l => console.log(l));
} catch (e) {
  console.error(e);
}
