import { argv } from 'process';

const backendUrl = argv[2];

if (!backendUrl) {
  console.error('Erro: Você deve fornecer a URL base do backend como argumento.');
  console.error('Exemplo: node scratch/validate_backend.js https://seu-backend.onrender.com');
  process.exit(1);
}

const healthUrl = `${backendUrl.replace(/\/$/, '')}/api/health`;
console.log(`[Validating] Iniciando teste automático no endpoint: ${healthUrl}`);

try {
  const response = await fetch(healthUrl);
  
  if (!response.ok) {
    console.error(`[FALHA] O servidor respondeu com status HTTP ${response.status}`);
    process.exit(1);
  }
  
  const data = await response.json();
  console.log('[Info] Resposta recebida:', JSON.stringify(data));
  
  if (data.status === 'ok' && data.transcription === true) {
    console.log('[SUCESSO] O healthcheck retornou HTTP 200 e a resposta mínima é válida!');
    process.exit(0);
  } else {
    console.error('[FALHA] Os campos retornados pelo healthcheck estão incorretos ou incompletos.');
    process.exit(1);
  }
} catch (error) {
  console.error(`[FALHA] Não foi possível conectar ao servidor backend em ${healthUrl}:`, error.message || error);
  process.exit(1);
}
