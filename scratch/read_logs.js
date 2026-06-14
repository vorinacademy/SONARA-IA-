import fs from 'fs';

const transcriptPath = 'C:\\Users\\eumar\\.gemini\\antigravity-ide\\brain\\624db3b0-09e7-420d-bd43-d2a3ae003c6c\\.system_generated\\logs\\transcript.jsonl';

try {
  const content = fs.readFileSync(transcriptPath, 'utf8');
  const lines = content.split('\n');
  
  for (const line of lines) {
    if (!line.trim()) continue;
    try {
      const obj = JSON.parse(line);
      // Let's search for "browser_subagent" in tool_calls
      if (obj.tool_calls) {
        for (const tc of obj.tool_calls) {
          if (tc.name === 'browser_subagent') {
            console.log('Found browser_subagent tool call!');
            console.log('Arguments:', JSON.stringify(tc.args, null, 2));
          }
        }
      }
      
      // Let's check if this is the step response or result of browser_subagent
      // If we see browser subagent output, print a snippet
      if (obj.content && obj.content.includes('Browser subagent result:')) {
        console.log('Found subagent result!');
        // Print the first 2000 chars of content
        console.log(obj.content.substring(0, 2000));
      }
      
      // Also look for browser console log files or console log messages in outputs
      if (obj.type === 'TOOL_RESPONSE' || obj.type === 'view_file' || obj.type === 'run_command') {
        // Just print type
      }
    } catch (e) {}
  }
} catch (err) {
  console.error('Error:', err);
}
