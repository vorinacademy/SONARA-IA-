import fs from 'fs';

const filePath = 'src/components/BriefingsModule.tsx';

try {
  const code = fs.readFileSync(filePath, 'utf8');
  const lines = code.split('\n');
  
  // Find lines around the useEffect
  console.log('Lines 130 to 135:');
  for (let i = 129; i < 135; i++) {
    console.log(`${i+1}: ${lines[i]}`);
  }
  
  console.log('Lines 220 to 230:');
  for (let i = 219; i < 230; i++) {
    console.log(`${i+1}: ${lines[i]}`);
  }
} catch (e) {
  console.error(e);
}
