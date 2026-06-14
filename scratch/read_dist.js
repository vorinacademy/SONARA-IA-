import fs from 'fs';
import path from 'path';

const distDir = 'dist/assets';

try {
  const files = fs.readdirSync(distDir);
  const jsFile = files.find(f => f.endsWith('.js'));
  if (!jsFile) {
    console.log('No compiled JS file found.');
    process.exit(1);
  }
  
  const jsPath = path.join(distDir, jsFile);
  const content = fs.readFileSync(jsPath, 'utf8');
  
  console.log('Reading compiled bundle:', jsPath);
  
  const index = content.indexOf('Atualizando painel');
  if (index === -1) {
    console.log('Could not find "Atualizando painel" in bundle.');
  } else {
    // Find the enclosing useEffect. In React, useEffect is compiled as something like e.useEffect or just t(()=>..., [])
    // Let's print a larger context before "Atualizando painel" to see the useEffect call.
    const start = Math.max(0, index - 2500);
    const end = index + 1000;
    console.log('Larger code chunk before "Atualizando painel":');
    console.log(content.substring(start, end));
  }
} catch (e) {
  console.error(e);
}
