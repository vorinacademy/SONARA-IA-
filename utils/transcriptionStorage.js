import fs from 'fs';
import path from 'path';

const DATA_DIR = './data';
const BACKUPS_DIR = path.join(DATA_DIR, 'backups');
const PRIMARY_FILE = path.join(DATA_DIR, 'transcriptions.json');

// Garantir que as pastas existem
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(BACKUPS_DIR)) {
  fs.mkdirSync(BACKUPS_DIR, { recursive: true });
}

// Inicializar o arquivo se não existir
if (!fs.existsSync(PRIMARY_FILE)) {
  try {
    fs.writeFileSync(PRIMARY_FILE, JSON.stringify({ transcriptions: [] }, null, 2), 'utf8');
  } catch (err) {
    console.warn('[Storage Warning] Erro ao criar arquivo inicial de transcrições:', err.message);
  }
}

/**
 * Encontra e lê o backup mais recente disponível na pasta de backups.
 */
function restoreFromBackup() {
  try {
    if (!fs.existsSync(BACKUPS_DIR)) return { transcriptions: [] };
    
    const files = fs.readdirSync(BACKUPS_DIR)
      .filter(f => f.startsWith('backup-transcriptions-') && f.endsWith('.json'))
      .map(f => {
        const filePath = path.join(BACKUPS_DIR, f);
        return {
          name: f,
          path: filePath,
          time: fs.statSync(filePath).mtime.getTime()
        };
      });

    if (files.length === 0) {
      return { transcriptions: [] };
    }

    // Ordenar do mais novo para o mais antigo
    files.sort((a, b) => b.time - a.time);
    
    for (const backupFile of files) {
      try {
        console.log(`[Storage Recovery] Tentando recuperar do backup: ${backupFile.name}`);
        const data = fs.readFileSync(backupFile.path, 'utf8');
        const parsed = JSON.parse(data);
        if (parsed && Array.isArray(parsed.transcriptions)) {
          // Gravar de volta no arquivo principal
          fs.writeFileSync(PRIMARY_FILE, JSON.stringify(parsed, null, 2), 'utf8');
          console.log(`[Storage Recovery] Recuperação bem-sucedida a partir de: ${backupFile.name}`);
          return parsed;
        }
      } catch (e) {
        console.warn(`[Storage Recovery] Falha ao ler backup ${backupFile.name}:`, e.message);
      }
    }
  } catch (err) {
    console.error('[Storage Recovery] Erro crítico ao listar ou ler backups:', err.message);
  }
  return { transcriptions: [] };
}

/**
 * Lê as transcrições do arquivo primário.
 * Em caso de corrupção ou ausência, tenta recuperar do backup mais recente.
 */
export function readTranscriptions() {
  try {
    if (!fs.existsSync(PRIMARY_FILE)) {
      return restoreFromBackup();
    }
    const content = fs.readFileSync(PRIMARY_FILE, 'utf8');
    if (!content.trim()) {
      return restoreFromBackup();
    }
    const parsed = JSON.parse(content);
    if (!parsed || !Array.isArray(parsed.transcriptions)) {
      return restoreFromBackup();
    }
    return parsed;
  } catch (err) {
    console.warn('[Storage Warning] Arquivo de transcrições corrompido ou inacessível. Tentando backup:', err.message);
    return restoreFromBackup();
  }
}

/**
 * Escreve as transcrições de forma atômica e segura no arquivo principal.
 */
export function writeTranscriptions(data) {
  const tempFile = PRIMARY_FILE + '.tmp';
  let success = false;
  let retries = 5;

  while (retries > 0 && !success) {
    try {
      fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf8');
      fs.renameSync(tempFile, PRIMARY_FILE);
      success = true;
    } catch (e) {
      retries--;
      if (retries === 0) {
        console.error('[Storage Error] Erro crítico persistente ao salvar transcrições:', e);
        throw e;
      } else {
        console.warn(`[Storage Warning] Falha temporária ao salvar transcrições (tentando novamente): ${e.message}`);
        // Atraso síncrono pequeno de 50ms antes de tentar novamente (conflito no Windows)
        const start = Date.now();
        while (Date.now() - start < 50) {}
      }
    }
  }
  
  // Agendar ou disparar backup após escrita bem sucedida
  try {
    triggerBackup(data);
  } catch (backupErr) {
    console.warn('[Storage Warning] Falha ao gerar backup automático:', backupErr.message);
  }
}

/**
 * Dispara a geração de backups (a cada 6h e retendo os últimos 30).
 */
function triggerBackup(data) {
  try {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = now.getHours();
    
    // Agrupar em blocos de 6 horas: 00, 06, 12, 18
    const hh = String(Math.floor(hours / 6) * 6).padStart(2, '0');
    const backupName = `backup-transcriptions-${year}-${month}-${day}-${hh}.json`;
    const backupPath = path.join(BACKUPS_DIR, backupName);

    // Se o backup desse bloco de 6h já existe, não precisamos rescrever a menos que queiramos manter o mais atualizado.
    // Reescrever garante que o backup das últimas 6h tenha as últimas alterações.
    fs.writeFileSync(backupPath, JSON.stringify(data, null, 2), 'utf8');

    // Executar limpeza dos backups antigos (reter apenas os 30 mais recentes)
    const files = fs.readdirSync(BACKUPS_DIR)
      .filter(f => f.startsWith('backup-transcriptions-') && f.endsWith('.json'))
      .map(f => {
        const filePath = path.join(BACKUPS_DIR, f);
        return {
          name: f,
          path: filePath,
          time: fs.statSync(filePath).mtime.getTime()
        };
      });

    files.sort((a, b) => b.time - a.time);

    if (files.length > 30) {
      for (let i = 30; i < files.length; i++) {
        fs.unlinkSync(files[i].path);
        console.log(`[Storage Backup GC] Backup antigo removido: ${files[i].name}`);
      }
    }
  } catch (err) {
    console.warn('[Storage Warning] Erro ao criar ou gerenciar backups rotativos:', err.message);
  }
}

/**
 * Salva (cria ou atualiza) uma transcrição.
 * Essa função nunca joga erro para fora (non-blocking) - se falhar, loga um warning.
 */
export function saveTranscription(item) {
  try {
    if (!item || !item.id) {
      console.warn('[Storage Warning] Item inválido para saveTranscription');
      return false;
    }
    const data = readTranscriptions();
    const index = data.transcriptions.findIndex(t => t.id === item.id);
    
    const nowIso = new Date().toISOString();
    const cleanItem = {
      ...item,
      createdAt: item.createdAt || nowIso,
      updatedAt: nowIso,
      status: item.status || 'completed',
      favorite: item.favorite !== undefined ? item.favorite : false,
      tags: item.tags || []
    };

    if (index >= 0) {
      data.transcriptions[index] = cleanItem;
    } else {
      data.transcriptions.unshift(cleanItem); // Inserir no topo (mais recentes primeiro)
    }

    writeTranscriptions(data);
    console.log(`[Storage] Transcrição salva com sucesso: ${item.id}`);
    return true;
  } catch (err) {
    console.error('[Storage Warning] Falha na persistência da transcrição (continuando em memória):', err.message);
    return false;
  }
}

/**
 * Atualiza campos parciais de uma transcrição existente.
 */
export function updateTranscription(id, updates) {
  try {
    const data = readTranscriptions();
    const index = data.transcriptions.findIndex(t => t.id === id);
    if (index >= 0) {
      data.transcriptions[index] = {
        ...data.transcriptions[index],
        ...updates,
        updatedAt: new Date().toISOString()
      };
      writeTranscriptions(data);
      console.log(`[Storage] Transcrição atualizada com sucesso: ${id}`);
      return true;
    }
    console.warn(`[Storage Warning] Transcrição não encontrada para atualização: ${id}`);
    return false;
  } catch (err) {
    console.error('[Storage Warning] Falha ao atualizar a transcrição:', err.message);
    return false;
  }
}

/**
 * Deleta uma transcrição específica.
 */
export function deleteTranscription(id) {
  try {
    const data = readTranscriptions();
    const initialLength = data.transcriptions.length;
    data.transcriptions = data.transcriptions.filter(t => t.id !== id);
    
    if (data.transcriptions.length !== initialLength) {
      writeTranscriptions(data);
      console.log(`[Storage] Transcrição deletada do banco: ${id}`);
      return true;
    }
    return false;
  } catch (err) {
    console.error('[Storage Warning] Falha ao deletar a transcrição:', err.message);
    return false;
  }
}

/**
 * Obtém uma única transcrição pelo ID.
 */
export function getTranscription(id) {
  try {
    const data = readTranscriptions();
    return data.transcriptions.find(t => t.id === id) || null;
  } catch (err) {
    console.error('[Storage Warning] Falha ao ler transcrição única:', err.message);
    return null;
  }
}

/**
 * Lista todas as transcrições ordenadas pela data (mais recentes primeiro).
 */
export function listarTranscriptions() {
  try {
    const data = readTranscriptions();
    // Garantir ordenação padrão: mais recentes primeiro baseando-se em createdAt ou updatedAt
    return data.transcriptions.sort((a, b) => {
      const dateA = new Date(a.createdAt || a.updatedAt || 0);
      const dateB = new Date(b.createdAt || b.updatedAt || 0);
      return dateB.getTime() - dateA.getTime();
    });
  } catch (err) {
    console.error('[Storage Warning] Falha ao listar transcrições:', err.message);
    return [];
  }
}
