import fs from 'fs';
import path from 'path';

async function runTest() {
  console.log('=== Iniciando Teste E2E da Central de Briefings ===');

  const doc1Path = 'c:/Users/eumar/OneDrive/Desktop/VORIN Transcribe/scratch/doc1.txt';
  const doc2Path = 'c:/Users/eumar/OneDrive/Desktop/VORIN Transcribe/scratch/doc2.txt';

  if (!fs.existsSync(doc1Path) || !fs.existsSync(doc2Path)) {
    console.error('Arquivos de teste doc1.txt ou doc2.txt não encontrados.');
    process.exit(1);
  }

  // 1. Upload de Múltiplos Arquivos
  console.log('1. Fazendo upload de doc1.txt e doc2.txt...');
  const formData = new FormData();
  
  const doc1Content = fs.readFileSync(doc1Path);
  const doc2Content = fs.readFileSync(doc2Path);

  formData.append('file', new Blob([doc1Content]), 'doc1.txt');
  formData.append('file', new Blob([doc2Content]), 'doc2.txt');

  const uploadRes = await fetch('http://localhost:3001/api/briefings/upload', {
    method: 'POST',
    body: formData
  });

  if (!uploadRes.ok) {
    console.error('Falha no upload:', uploadRes.status, await uploadRes.text());
    process.exit(1);
  }

  const uploadData = await uploadRes.json();
  console.log('Upload concluído com sucesso!', uploadData);

  const { uploadId } = uploadData;
  if (!uploadId) {
    console.error('uploadId ausente na resposta.');
    process.exit(1);
  }

  // 2. Criar Job de Processamento
  console.log('\n2. Criando Job de Briefing Comercial para Vorin Tech...');
  const jobPayload = {
    uploadId,
    modelType: 'comercial',
    name: 'Briefing Vorin Tech E2E',
    client: 'Vorin Tech',
    originalFilename: 'doc1.txt, doc2.txt',
    files: uploadData.files
  };

  const jobRes = await fetch('http://localhost:3001/api/briefings/jobs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(jobPayload)
  });

  if (!jobRes.ok) {
    console.error('Falha ao criar o job:', jobRes.status, await jobRes.text());
    process.exit(1);
  }

  const { jobId } = await jobRes.json();
  console.log(`Job criado com ID: ${jobId}`);

  // 3. Monitoramento do Job
  console.log('\n3. Monitorando o progresso do job...');
  let completed = false;
  let attempts = 0;
  const maxAttempts = 120; // 2 minutos máximo

  while (!completed && attempts < maxAttempts) {
    attempts++;
    await new Promise(resolve => setTimeout(resolve, 3000));

    const pollRes = await fetch(`http://localhost:3001/api/briefings/jobs/${jobId}`);
    if (!pollRes.ok) {
      console.error(`Erro ao consultar job ${jobId}:`, pollRes.status);
      continue;
    }

    const job = await pollRes.json();
    console.log(`[Progresso: ${job.progress}%] Status: ${job.status} | Worker: ${job.workerStatus}`);
    
    // Imprimir novos logs
    if (job.logs && job.logs.length > 0) {
      console.log('Logs recentes:');
      job.logs.slice(-3).forEach(log => {
        console.log(`  [${log.timestamp}] [${log.status}] ${log.message}`);
      });
    }

    if (job.status === 'completed') {
      console.log('\n=== SUCESSO: O job foi concluído com êxito! ===');
      completed = true;
      
      // Consultar os briefings gerados
      console.log('\nConsultando briefings gerados...');
      const briefingsRes = await fetch('http://localhost:3001/api/briefings');
      const briefings = await briefingsRes.json();
      const jobBriefings = briefings.filter(b => job.resultIds.includes(b.id));
      
      console.log(`Total de briefings encontrados: ${jobBriefings.length}`);
      jobBriefings.forEach(b => {
        console.log(`- ID: ${b.id}`);
        console.log(`  Nome: ${b.name}`);
        console.log(`  Cliente: ${b.client}`);
        console.log(`  Conteúdo (primeiros 200 caracteres):\n${b.content.substring(0, 200)}...\n`);
      });

      break;
    }

    if (job.status === 'failed') {
      console.error('\n=== FALHA: O job falhou! ===');
      console.error('Erro:', job.error);
      console.error('Detalhes:', job.errorDetails);
      process.exit(1);
    }
  }

  if (!completed) {
    console.error('O teste excedeu o limite de tempo.');
    process.exit(1);
  }
}

runTest().catch(console.error);
