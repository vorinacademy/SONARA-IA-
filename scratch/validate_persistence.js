import fs from 'fs';
import path from 'path';
import { 
  readTranscriptions, 
  writeTranscriptions, 
  saveTranscription, 
  updateTranscription, 
  deleteTranscription, 
  getTranscription, 
  listarTranscriptions 
} from '../utils/transcriptionStorage.js';

async function testPersistence() {
  console.log('=== INICIANDO TESTE DE PERSISTÊNCIA HYBRIDA ===');
  
  // Limpar dados de teste anteriores se houver
  const testId = 'test-id-12345';
  
  // 1. Listar inicialmente
  const initialList = listarTranscriptions();
  console.log(`Lista inicial contém ${initialList.length} itens.`);
  
  // 2. Salvar uma nova transcrição
  const mockItem = {
    id: testId,
    title: 'Minha Transcrição de Teste',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    audioName: 'audio_test.mp3',
    duration: '10:00',
    transcription: 'Este é o conteúdo de texto da transcrição de teste.',
    summary: 'Este é o resumo de teste.',
    status: 'completed',
    tags: ['teste', 'dev'],
    favorite: false,
    metadata: { browser: 'NodeTest' }
  };
  
  console.log('Salvando item...');
  const saveResult = saveTranscription(mockItem);
  console.log('Resultado do salvamento:', saveResult);
  
  // 3. Obter item
  const fetched = getTranscription(testId);
  if (fetched && fetched.title === 'Minha Transcrição de Teste') {
    console.log('✓ Item obtido com sucesso!');
  } else {
    throw new Error('Falha ao obter o item salvo.');
  }
  
  // 4. Atualizar item (Favoritar)
  console.log('Favoritando item...');
  const favResult = updateTranscription(testId, { favorite: true });
  console.log('Resultado do update:', favResult);
  
  const updatedFetched = getTranscription(testId);
  if (updatedFetched && updatedFetched.favorite === true) {
    console.log('✓ Item favoritado com sucesso no arquivo!');
  } else {
    throw new Error('Falha ao favoritar item.');
  }

  // 5. Simular Corrupção / Ausência de transcriptions.json e testar a recuperação automática
  console.log('=== TESTANDO RECUPERAÇÃO AUTOMÁTICA DE BACKUP ===');
  
  // Verificar se gerou backup
  const backupsDir = './data/backups';
  const backupFiles = fs.readdirSync(backupsDir).filter(f => f.startsWith('backup-transcriptions-'));
  console.log(`Backups encontrados na pasta: ${backupFiles.length}`, backupFiles);
  
  if (backupFiles.length === 0) {
    throw new Error('Nenhum backup automático foi criado!');
  }
  
  // Apagar o arquivo primário para forçar a recuperação automática
  console.log('Removendo arquivo primário data/transcriptions.json para testar recuperação...');
  fs.unlinkSync('./data/transcriptions.json');
  
  // Chamar readTranscriptions para ver se ele lê do backup e restaura
  const restoredData = readTranscriptions();
  const testItemExists = restoredData.transcriptions.some(t => t.id === testId);
  
  if (testItemExists) {
    console.log('✓ Recuperação bem-sucedida! O item de teste foi restaurado a partir do backup automático.');
  } else {
    throw new Error('Falha na recuperação automática a partir do backup.');
  }
  
  // 6. Testar Exclusão Segura
  console.log('=== TESTANDO EXCLUSÃO SEGURA ===');
  const deleteResult = deleteTranscription(testId);
  console.log('Resultado da exclusão:', deleteResult);
  
  const postDeleteFetched = getTranscription(testId);
  if (!postDeleteFetched) {
    console.log('✓ Item deletado do banco com sucesso!');
  } else {
    throw new Error('Falha ao deletar item.');
  }
  
  console.log('=== TODOS OS TESTES PASSARAM COM SUCESSO! ===');
}

testPersistence().catch(err => {
  console.error('❌ Teste falhou:', err);
  process.exit(1);
});
