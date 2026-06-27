import fs from 'fs';

async function runE2E() {
  console.log('=== Iniciando Teste E2E de Upload e Transcrição ===');
  
  const wavPath = 'c:/Users/eumar/OneDrive/Desktop/SONARA IA/scratch/test.wav';
  if (!fs.existsSync(wavPath)) {
    console.error(`Erro: Arquivo de áudio não encontrado em ${wavPath}`);
    process.exit(1);
  }

  // 1. Enviar arquivo para /api/jobs/upload
  console.log('1. Enviando arquivo de áudio para o backend...');
  const formData = new FormData();
  const fileBuffer = fs.readFileSync(wavPath);
  const fileBlob = new Blob([fileBuffer], { type: 'audio/wav' });
  formData.append('file', fileBlob, 'test.wav');
  formData.append('title', 'Teste E2E Audio');
  formData.append('type', 'upload');

  const uploadRes = await fetch('http://localhost:3001/api/jobs/upload', {
    method: 'POST',
    body: formData
  });

  if (!uploadRes.ok) {
    console.error('Falha no upload:', uploadRes.status, await uploadRes.text());
    process.exit(1);
  }

  const { jobId } = await uploadRes.json();
  console.log(`Upload bem sucedido! Job registrado: ${jobId}`);

  // 2. Monitorar progresso e logs
  console.log('\n2. Monitorando o progresso do processamento no backend...');
  let completed = false;
  let attempts = 0;
  const maxAttempts = 120; // 4 minutos de limite

  while (!completed && attempts < maxAttempts) {
    attempts++;
    await new Promise(resolve => setTimeout(resolve, 3000));

    const pollRes = await fetch(`http://localhost:3001/api/jobs/${jobId}`);
    if (!pollRes.ok) {
      console.error(`Erro ao consultar status do job ${jobId}:`, pollRes.status);
      continue;
    }

    const job = await pollRes.json();
    console.log(`[Progresso] Status: ${job.status} | Chunks: ${job.currentChunkIndex}/${job.totalChunks} | Erro: ${job.error || 'Nenhum'}`);

    if (job.logs && job.logs.length > 0) {
      console.log('Logs recentes do job:');
      job.logs.slice(-5).forEach(l => console.log(`  - ${l}`));
    }

    if (job.status === 'completed') {
      console.log('\n=== TESTE CONCLUÍDO COM SUCESSO! ===');
      console.log('Job completed successfully.');
      completed = true;
      break;
    }

    if (job.status === 'failed') {
      console.error('\n=== FALHA NO PROCESSAMENTO DO JOB! ===');
      console.error('Mensagem de erro:', job.error);
      console.error('Etapa do erro:', job.errorStage);
      console.error('Detalhes do erro:', job.errorDetails);
      process.exit(1);
    }
  }

  if (!completed) {
    console.error('Tempo limite de monitoramento excedido.');
    process.exit(1);
  }
}

runE2E().catch(err => {
  console.error('Erro durante o teste E2E:', err);
  process.exit(1);
});
