import fs from 'fs';

const filePath = 'src/components/BriefingsModule.tsx';

try {
  const code = fs.readFileSync(filePath, 'utf8');
  const regex = /useEffect\s*\(\s*\(\s*\)\s*=>\s*\{([\s\S]*?)\},\s*\[([\s\S]*?)\]\s*\)/g;
  
  let match;
  let count = 0;
  while ((match = regex.exec(code)) !== null) {
    count++;
    console.log(`--- Effect #${count} ---`);
    console.log(`Dependencies: [${match[2].trim()}]`);
    console.log(`Content snippet:\n${match[1].trim().substring(0, 500)}...`);
  }
} catch (e) {
  console.error(e);
}
