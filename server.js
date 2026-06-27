import express from 'express';
import multer from 'multer';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import { exec } from 'child_process';
import ffmpegPath from 'ffmpeg-static';
import { fileURLToPath } from 'url';
// import { router as briefingsRouter } from './server_briefings.js';
import * as transcriptionStorage from './utils/transcriptionStorage.js';

// Carregar variáveis de ambiente
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const port = process.env.PORT || 3001;

// Whitelist de CORS configurada de forma estrita
const allowedOrigins = [
  process.env.FRONTEND_URL,
  'http://localhost:5173',
  'http://localhost:3000'
];

app.use(cors({
  origin: function (origin, callback) {
    // Permitir requisições sem origem (ex: curl, mobile apps, postman)
    if (!origin) return callback(null, true);
    
    // Remover possíveis barras no final para garantir correspondência exata
    const cleanOrigin = origin.replace(/\/$/, '');
    const isAllowed = allowedOrigins.some(allowed => {
      if (!allowed) return false;
      return allowed.replace(/\/$/, '') === cleanOrigin;
    });

    if (isAllowed) {
      callback(null, true);
    } else {
      console.warn(`[CORS] Origem bloqueada por política: ${origin}`);
      callback(new Error('Bloqueado por política CORS'));
    }
  },
  credentials: true
}));
app.use(express.json());
// app.use(briefingsRouter);

// Endpoint de Healthcheck
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', transcription: true });
});

// Endpoints da Camada de Persistência Permanente de Transcrições
app.get('/api/transcriptions', (req, res) => {
  try {
    const list = transcriptionStorage.listarTranscriptions();
    res.json(list);
  } catch (err) {
    console.error('Erro ao listar transcrições:', err);
    res.status(500).json({ error: 'Erro interno ao listar transcrições.' });
  }
});

app.get('/api/transcriptions/:id', (req, res) => {
  try {
    const item = transcriptionStorage.getTranscription(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Transcrição não encontrada.' });
    }
    res.json(item);
  } catch (err) {
    console.error('Erro ao obter transcrição:', err);
    res.status(500).json({ error: 'Erro interno ao obter transcrição.' });
  }
});

app.post('/api/transcriptions', (req, res) => {
  try {
    const item = req.body;
    if (!item || !item.id) {
      return res.status(400).json({ error: 'Payload de transcrição inválido.' });
    }
    transcriptionStorage.saveTranscription(item);
    res.json({ success: true, item });
  } catch (err) {
    console.error('Erro ao salvar transcrição:', err);
    res.status(500).json({ error: 'Erro interno ao salvar transcrição.' });
  }
});

app.put('/api/transcriptions/:id', (req, res) => {
  try {
    const success = transcriptionStorage.updateTranscription(req.params.id, req.body);
    if (!success) {
      return res.status(404).json({ error: 'Transcrição não encontrada para atualização.' });
    }
    const item = transcriptionStorage.getTranscription(req.params.id);
    res.json({ success: true, item });
  } catch (err) {
    console.error('Erro ao atualizar transcrição:', err);
    res.status(500).json({ error: 'Erro interno ao atualizar transcrição.' });
  }
});

app.delete('/api/transcriptions/:id', (req, res) => {
  try {
    const success = transcriptionStorage.deleteTranscription(req.params.id);
    if (!success) {
      return res.status(404).json({ error: 'Transcrição não encontrada para exclusão.' });
    }
    res.json({ success: true });
  } catch (err) {
    console.error('Erro ao excluir transcrição:', err);
    res.status(500).json({ error: 'Erro interno ao excluir transcrição.' });
  }
});

app.post('/api/transcriptions/:id/favorite', (req, res) => {
  try {
    const item = transcriptionStorage.getTranscription(req.params.id);
    if (!item) {
      return res.status(404).json({ error: 'Transcrição não encontrada.' });
    }
    const favorite = req.body.favorite !== undefined ? req.body.favorite : !item.favorite;
    transcriptionStorage.updateTranscription(req.params.id, { favorite });
    res.json({ success: true, favorite });
  } catch (err) {
    console.error('Erro ao favoritar transcrição:', err);
    res.status(500).json({ error: 'Erro interno ao favoritar transcrição.' });
  }
});

// Garantir que as pastas locais existem
if (!fs.existsSync('./uploads')) {
  fs.mkdirSync('./uploads');
}
if (!fs.existsSync('./data')) {
  fs.mkdirSync('./data');
}

// Configurar multer para salvar uploads direto no disco
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, './uploads/');
  },
  filename: function (req, file, cb) {
    cb(null, 'upload-' + Date.now() + path.extname(file.originalname));
  }
});
const upload = multer({
  storage: storage,
  limits: {
    fileSize: 300 * 1024 * 1024 // Limite de 300MB
  }
});

const GROQ_API_KEY = process.env.GROQ_API_KEY;

app.post('/api/transcribe', upload.single('file'), async (req, res) => {
  try {
    if (!GROQ_API_KEY) {
      console.error('Erro: GROQ_API_KEY não configurada no servidor.');
      return res.status(500).json({ error: 'Chave da API Groq não configurada no servidor (.env).' });
    }

    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo de áudio foi enviado.' });
    }

    // Corrigir ou adicionar extensão ao arquivo se gravado via navegador (blob sem extensão)
    let filename = req.file.originalname;
    if (!filename.includes('.')) {
      const mime = req.file.mimetype.toLowerCase();
      if (mime.includes('ogg')) {
        filename += '.ogg';
      } else if (mime.includes('wav')) {
        filename += '.wav';
      } else if (mime.includes('webm')) {
        filename += '.webm';
      } else if (mime.includes('mp4') || mime.includes('m4a')) {
        filename += '.m4a';
      } else if (mime.includes('mpeg') || mime.includes('mp3')) {
        filename += '.mp3';
      } else if (mime.includes('aac')) {
        filename += '.aac';
      } else {
        filename += '.wav'; // fallback seguro
      }
    }

    // Validar extensões de arquivos permitidos
    const originalName = filename.toLowerCase();
    const allowedExtensions = ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.webm', '.mp4'];
    const hasAllowedExtension = allowedExtensions.some(ext => originalName.endsWith(ext));

    if (!hasAllowedExtension) {
      return res.status(400).json({ 
        error: `Formato de arquivo não suportado pelo Whisper. Formatos aceitos: MP3, WAV, M4A, AAC, OGG. Recebido: ${req.file.originalname}` 
      });
    }

    console.log(`[Groq Backend] Arquivo recebido: ${filename} (${req.file.size} bytes, mimetype: ${req.file.mimetype})`);

    // Preparar FormData para enviar à API do Groq
    const formData = new FormData();
    const audioBlob = new Blob([req.file.buffer], { type: req.file.mimetype });
    
    formData.append('file', audioBlob, filename);
    formData.append('model', 'whisper-large-v3');
    formData.append('language', 'pt'); // Forçar português
    formData.append('response_format', 'verbose_json'); // verbose_json para receber os segmentos e tempos

    console.log('[Groq Backend] Enviando áudio para Groq Whisper API (whisper-large-v3)...');
    const groqResponse = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: formData
    });

    if (!groqResponse.ok) {
      const errorText = await groqResponse.text();
      console.error('[Groq Backend] Erro retornado pela API do Groq:', errorText);
      return res.status(groqResponse.status).json({ 
        error: 'Erro retornado pela API do Groq Whisper.', 
        details: errorText 
      });
    }

    const groqData = await groqResponse.json();
    console.log('[Groq Backend] Transcrição realizada com sucesso pelo Groq!');

    // Formatar os segmentos retornados para o formato do Frontend
    const segments = groqData.segments || [];
    const formattedTranscript = segments.map((seg, index) => {
      const mins = Math.floor(seg.start / 60);
      const secs = Math.floor(seg.start % 60);
      const timestampStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
      
      // Rotacionar falantes apenas para simulação visual de diálogos
      const speaker = `Participante ${index % 2 === 0 ? 'A' : 'B'}`;
      
      return {
        speaker,
        text: seg.text.trim(),
        timestamp: timestampStr
      };
    });

    // Fallback caso não venha segmentos estruturados
    if (formattedTranscript.length === 0 && groqData.text) {
      formattedTranscript.push({
        speaker: 'Participante',
        text: groqData.text.trim(),
        timestamp: '00:00'
      });
    }

    // Utilizar Llama-3.3-70b-versatile do Groq para gerar resumos e decisões estruturadas
    let summary = 'Resumo da reunião indisponível.';
    let keyPoints = ['Transcrição concluída com sucesso.'];
    let actionItems = ['Sem ações pendentes identificadas.'];
    let cliente = 'Interno';
    let participantes = [];
    let objetivo = 'Alinhamento corporativo.';
    let decisoes = [];
    let pendencias = [];
    let responsaveis = [];
    let prazos = [];
    let riscos = [];
    let conclusao = 'Reunião concluída.';

    const skipSummary = req.body.skipSummary === 'true';

    if (!skipSummary) {
      try {
        console.log('[Groq Backend] Solicitando resumo e insights ao Groq Chat (llama-3.3-70b-versatile)...');
        const transcriptText = groqData.text || '';
        
        const chatResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${GROQ_API_KEY}`
          },
          body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            messages: [
              {
                role: 'system',
                content: 'Você é um assistente de IA especialista em atas de reunião corporativa. Analise a transcrição fornecida e responda com um JSON contendo exatamente as propriedades: "summary" (um resumo executivo corporativo detalhado em até 6 sentenças), "keyPoints" (tópicos cruciais, mínimo 3), "actionItems" (planos de ação ou decisões, mínimo 2), "cliente" (cliente principal ou "Interno"), "participantes" (lista de participantes), "objetivo" (objetivo principal), "decisoes" (principais decisões), "pendencias" (pendências em aberto), "responsaveis" (responsáveis pelas ações), "prazos" (prazos acordados), "riscos" (riscos ou pontos de atenção) e "conclusao" (considerações finais, até 3 sentenças). Escreva tudo em português do Brasil com linguagem corporativa formal.'
              },
              {
                role: 'user',
                content: `Transcrição da reunião:\n\n${transcriptText}`
              }
            ],
            response_format: { type: 'json_object' }
          })
        });

        if (chatResponse.ok) {
          const chatData = await chatResponse.json();
          let rawContent = chatData.choices[0].message.content.trim();
          
          // Tratar possíveis blocos de código markdown que a IA possa ter retornado por engano
          if (rawContent.startsWith('```json')) {
            rawContent = rawContent.substring(7, rawContent.length - 3).trim();
          } else if (rawContent.startsWith('```')) {
            rawContent = rawContent.substring(3, rawContent.length - 3).trim();
          }
          
          const jsonContent = JSON.parse(rawContent);
          summary = jsonContent.summary || summary;
          keyPoints = jsonContent.keyPoints || keyPoints;
          actionItems = jsonContent.actionItems || actionItems;
          cliente = jsonContent.cliente || cliente;
          participantes = jsonContent.participantes || participantes;
          objetivo = jsonContent.objetivo || objetivo;
          decisoes = jsonContent.decisoes || decisoes;
          pendencias = jsonContent.pendencias || pendencias;
          responsaveis = jsonContent.responsaveis || responsaveis;
          prazos = jsonContent.prazos || prazos;
          riscos = jsonContent.riscos || riscos;
          conclusao = jsonContent.conclusao || conclusao;
          console.log('[Groq Backend] Resumo estruturado criado com sucesso!');
        } else {
          console.warn('[Groq Backend] Falha na chamada do Groq Chat para resumo. Usando fallbacks.');
        }
      } catch (chatErr) {
        console.error('[Groq Backend] Erro ao obter resumo da reunião:', chatErr);
      }
    } else {
      console.log('[Groq Backend] skipSummary=true. Pulando chamada do Llama no endpoint de transcrição.');
    }

    // Retornar os dados consolidados no formato esperado pelo React
    return res.json({
      text: groqData.text,
      transcript: formattedTranscript,
      summary,
      keyPoints,
      actionItems,
      cliente,
      participantes,
      objetivo,
      decisoes,
      pendencias,
      responsaveis,
      prazos,
      riscos,
      conclusao
    });

  } catch (error) {
    console.error('[Groq Backend] Erro ao transcrever áudio:', error);
    res.status(500).json({ error: 'Erro interno do servidor ao processar o áudio com Groq.' });
  }
});

// Helper para quebrar texto em chunks por frases ou parágrafos
function splitTextIntoChunks(text, maxChars = 12000) {
  const chunks = [];
  let currentChunk = '';
  // Tentar quebrar por sentenças para manter coerência semântica
  const sentences = text.match(/[^.!?]+[.!?]+(\s|$)/g) || [text];

  for (const sentence of sentences) {
    if ((currentChunk + sentence).length > maxChars) {
      if (currentChunk.trim()) {
        chunks.push(currentChunk.trim());
      }
      currentChunk = sentence;
    } else {
      currentChunk += sentence;
    }
  }
  if (currentChunk.trim()) {
    chunks.push(currentChunk.trim());
  }
  return chunks;
}

// Nova rota para sumarizar texto completo de transcrição (usada após processar chunks)
app.post('/api/summarize', async (req, res) => {
  try {
    if (!GROQ_API_KEY) {
      console.error('Erro: GROQ_API_KEY não configurada no servidor.');
      return res.status(500).json({ error: 'Chave da API Groq não configurada no servidor (.env).' });
    }

    const { text } = req.body;
    if (!text || text.trim().length === 0) {
      return res.status(400).json({ error: 'Nenhum texto fornecido para sumarização.' });
    }

    console.log(`[Groq Backend] Gerando resumo consolidado para texto de ${text.length} caracteres...`);

    // 1. Quebrar texto em chunks de tamanho seguro (Map stage)
    const textChunks = splitTextIntoChunks(text, 12000); 
    console.log(`[Groq Backend] Dividido em ${textChunks.length} chunks para processamento MapReduce.`);

    const chunkSummaries = [];

    // 2. Map: Sumarizar cada trecho individualmente
    for (let i = 0; i < textChunks.length; i++) {
      console.log(`[Groq Backend] Processando chunk ${i + 1} de ${textChunks.length}...`);
      
      const chunkResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          messages: [
            {
              role: 'system',
              content: 'Você é um assistente de IA especialista em atas de reunião. Escreva um resumo conciso com os tópicos cruciais discutidos neste trecho da reunião. Use até 5 bullet points. Escreva tudo em português do Brasil.'
            },
            {
              role: 'user',
              content: `Trecho da transcrição:\n\n${textChunks[i]}`
            }
          ]
        })
      });

      if (!chunkResponse.ok) {
        let errorDetails = '';
        try {
          errorDetails = await chunkResponse.text();
        } catch (e) {}

        const status = chunkResponse.status;
        console.error(`[Groq Backend] Falha na sumarização do chunk ${i + 1}: ${status} - ${errorDetails}`);
        
        let customError = `Erro na API da Groq ao resumir o trecho ${i + 1} (Código ${status}).`;
        if (status === 429) {
          customError = `Limite de requisições excedido na API da Groq (Rate Limit - Código 429). Por favor, aguarde alguns instantes antes de tentar novamente.`;
        } else if (status === 401 || status === 403) {
          customError = `Chave de API da Groq inválida ou não autorizada (Código ${status}). Verifique a chave no arquivo .env.`;
        }

        return res.status(status).json({
          error: customError,
          details: errorDetails
        });
      }

      const chunkData = await chunkResponse.json();
      const chunkSummary = chunkData.choices[0].message.content.trim();
      chunkSummaries.push(`--- Resumo da Parte ${i + 1} ---\n${chunkSummary}`);
    }

    // 3. Reduce: Consolidar todos os sub-resumos na Ata Executiva final
    console.log('[Groq Backend] Todos os chunks foram processados. Consolidando Ata Executiva final...');
    const combinedSummaries = chunkSummaries.join('\n\n');

    const consolidateResponse = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${GROQ_API_KEY}`
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: 'Você é um assistente de IA especialista em atas de reunião corporativa. Analise os resumos de cada trecho fornecidos e consolide-os em uma Ata Executiva final em JSON contendo exatamente as seguintes propriedades: "summary" (um resumo executivo corporativo detalhado em até 6 sentenças), "keyPoints" (tópicos cruciais, mínimo 3), "actionItems" (planos de ação ou decisões, mínimo 2), "cliente" (cliente principal ou "Interno"), "participantes" (lista de participantes), "objetivo" (objetivo principal), "decisoes" (principais decisões), "pendencias" (pendências em aberto), "responsaveis" (responsáveis pelas ações), "prazos" (prazos acordados), "riscos" (riscos ou pontos de atenção) e "conclusao" (considerações finais, até 3 sentenças). Escreva tudo em português do Brasil com linguagem corporativa formal.'
          },
          {
            role: 'user',
            content: `Resumos parciais dos trechos da reunião:\n\n${combinedSummaries}`
          }
        ],
        response_format: { type: 'json_object' }
      })
    });

    if (!consolidateResponse.ok) {
      let errorDetails = '';
      try {
        errorDetails = await consolidateResponse.text();
      } catch (e) {}

      const status = consolidateResponse.status;
      console.error(`[Groq Backend] Falha na consolidação final da ata: ${status} - ${errorDetails}`);
      
      let customError = `Erro na API da Groq ao consolidar a ata (Código ${status}).`;
      if (status === 429) {
        customError = `Limite de requisições excedido na API da Groq (Rate Limit - Código 429) durante a consolidação final. Por favor, tente novamente em instantes.`;
      }

      return res.status(status).json({
        error: customError,
        details: errorDetails
      });
    }

    const consolidateData = await consolidateResponse.json();
    let rawContent = consolidateData.choices[0].message.content.trim();
    
    if (rawContent.startsWith('```json')) {
      rawContent = rawContent.substring(7, rawContent.length - 3).trim();
    } else if (rawContent.startsWith('```')) {
      rawContent = rawContent.substring(3, rawContent.length - 3).trim();
    }
    
    const jsonContent = JSON.parse(rawContent);
    return res.json({
      summary: jsonContent.summary || 'Resumo da reunião indisponível.',
      keyPoints: jsonContent.keyPoints || ['Transcrição concluída com sucesso.'],
      actionItems: jsonContent.actionItems || ['Sem ações pendentes identificadas.'],
      cliente: jsonContent.cliente || 'Interno',
      participantes: jsonContent.participantes || [],
      objetivo: jsonContent.objetivo || 'Alinhamento corporativo.',
      decisoes: jsonContent.decisoes || [],
      pendencias: jsonContent.pendencias || [],
      responsaveis: jsonContent.responsaveis || [],
      prazos: jsonContent.prazos || [],
      riscos: jsonContent.riscos || [],
      conclusao: jsonContent.conclusao || 'Reunião concluída.'
    });

  } catch (error) {
    console.error('[Groq Backend] Erro crítico ao obter resumo da reunião:', error);
    res.status(500).json({ 
      error: 'Erro crítico interno do servidor ao processar o resumo com Groq.',
      details: error.message || String(error)
    });
  }
});

// ── BANCO DE DADOS DE TRABALHOS (JOBS) EM JSON LOCAL ──
const JOBS_FILE = './data/jobs.json';

function readJobs() {
  try {
    if (!fs.existsSync(JOBS_FILE)) {
      return {};
    }
    const data = fs.readFileSync(JOBS_FILE, 'utf8');
    if (!data.trim()) {
      return {};
    }
    return JSON.parse(data);
  } catch (e) {
    console.error('[Jobs DB] ERRO CRÍTICO ao ler ou interpretar jobs.json. Abortando para evitar perda de registros:', e);
    throw e;
  }
}

function writeJobs(jobs) {
  const tempFile = JOBS_FILE + '.tmp';
  let success = false;
  let retries = 5;

  while (retries > 0 && !success) {
    try {
      fs.writeFileSync(tempFile, JSON.stringify(jobs, null, 2), 'utf8');
      fs.renameSync(tempFile, JOBS_FILE);
      success = true;
    } catch (e) {
      retries--;
      if (retries === 0) {
        console.error('[Jobs DB] Erro crítico persistente ao salvar jobs.json:', e);
      } else {
        console.warn(`[Jobs DB] Falha temporária ao salvar jobs.json (restam ${retries} tentativas). Erro: ${e.message}`);
        // Pequeno atraso síncrono de 50ms antes de tentar novamente (evita conflitos no Windows)
        const start = Date.now();
        while (Date.now() - start < 50) {}
      }
    }
  }
}

function updateJob(id, updates) {
  try {
    const jobs = readJobs();
    if (jobs[id]) {
      const oldStatus = jobs[id].status;
      const newStatus = updates.status || oldStatus;
      jobs[id] = { ...jobs[id], ...updates };
      writeJobs(jobs);
      if (oldStatus !== newStatus) {
        console.log(`[Jobs DB] [${id}] Transição de status: ${oldStatus} -> ${newStatus}`);
      } else if (updates.currentChunkIndex !== undefined) {
        console.log(`[Jobs DB] [${id}] Progresso do chunk: ${updates.currentChunkIndex}/${jobs[id].totalChunks}`);
      }
    }
  } catch (err) {
    console.error(`[Jobs DB] Falha ao atualizar job ${id}:`, err);
    throw err;
  }
}

function addJobLog(id, message) {
  try {
    const jobs = readJobs();
    if (jobs[id]) {
      const timeStr = new Date().toLocaleTimeString('pt-BR');
      const logEntry = `[${timeStr}] ${message}`;
      const logs = jobs[id].logs || [];
      logs.push(logEntry);
      // Manter apenas os últimos 6 logs
      if (logs.length > 6) {
        logs.shift();
      }
      jobs[id].logs = logs;
      writeJobs(jobs);
      console.log(`[Job Log] [${id}] ${logEntry}`);
    }
  } catch (err) {
    console.error(`[Jobs DB] Falha ao adicionar log ao job ${id}:`, err);
  }
}


// ── UTILITÁRIOS FFMPEG (PROCESSAMENTO EM SEGUNDO PLANO) ──

// Obter duração do arquivo de áudio usando ffprobe / ffmpeg
function getAudioDuration(filePath) {
  return new Promise((resolve, reject) => {
    exec(`"${ffmpegPath}" -i "${filePath}"`, (error, stdout, stderr) => {
      const output = stderr || stdout || '';
      const durationMatch = output.match(/Duration: (\d{2}):(\d{2}):(\d{2})/);
      if (durationMatch) {
        const hours = parseInt(durationMatch[1], 10);
        const minutes = parseInt(durationMatch[2], 10);
        const seconds = parseInt(durationMatch[3], 10);
        resolve(hours * 3600 + minutes * 60 + seconds);
      } else {
        reject(new Error('Duração do áudio não identificada. Verifique se o arquivo está corrompido.'));
      }
    });
  });
}

// Converter e Comprimir para MP3 Mono 16kHz 64kbps
function compressAudio(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    console.log(`[ffmpeg] Convertendo/Comprimindo ${inputPath} -> ${outputPath}`);
    const cmd = `"${ffmpegPath}" -y -i "${inputPath}" -acodec libmp3lame -ab 64k -ac 1 -ar 16000 "${outputPath}"`;
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        console.error('[ffmpeg] Erro ao comprimir:', stderr);
        reject(new Error('Falha na conversão de áudio para MP3 otimizado.'));
      } else {
        resolve(outputPath);
      }
    });
  });
}

// Recortar trecho sem re-codificar (Rápido: stream copy)
function sliceAudio(inputPath, outputPath, startTime, duration) {
  return new Promise((resolve, reject) => {
    const cmd = `"${ffmpegPath}" -y -ss ${startTime} -t ${duration} -i "${inputPath}" -acodec copy "${outputPath}"`;
    exec(cmd, (error, stdout, stderr) => {
      if (error) {
        console.error('[ffmpeg] Erro ao fatiar:', stderr);
        reject(new Error('Falha ao segmentar arquivo de áudio.'));
      } else {
        resolve(outputPath);
      }
    });
  });
}

// Auxiliares de timestamp
function parseTimestamp(ts) {
  const parts = ts.split(':').map(Number);
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  return parts[0] * 60 + parts[1];
}

function formatTimestamp(secs) {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function adjustTranscriptTimestamps(transcript, offsetSeconds) {
  return transcript.map(item => {
    const currentSecs = parseTimestamp(item.timestamp);
    const adjustedSecs = currentSecs + offsetSeconds;
    return {
      ...item,
      timestamp: formatTimestamp(adjustedSecs)
    };
  });
}

// Transcrever um chunk individual no Groq Whisper
async function transcribeChunkFile(filePath, filename) {
  if (!GROQ_API_KEY) {
    throw new Error('Chave da API Groq não configurada no servidor.');
  }

  const formData = new FormData();
  const fileBuffer = fs.readFileSync(filePath);
  const audioBlob = new Blob([fileBuffer], { type: 'audio/mp3' });
  
  formData.append('file', audioBlob, filename);
  formData.append('model', 'whisper-large-v3');
  formData.append('language', 'pt');
  formData.append('response_format', 'verbose_json');

  const response = await fetch('https://api.groq.com/openai/v1/audio/transcriptions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${GROQ_API_KEY}`
    },
    body: formData
  });

  if (!response.ok) {
    let errText = '';
    try { errText = await response.text(); } catch (e) {}
    const errObj = new Error(`Groq Whisper retornou status HTTP ${response.status}`);
    errObj.status = response.status;
    errObj.details = errText;
    
    // Capturar headers de rate limit do Groq
    errObj.retryAfter = response.headers.get('retry-after');
    errObj.resetRequests = response.headers.get('x-ratelimit-reset-requests');
    errObj.resetTokens = response.headers.get('x-ratelimit-reset-tokens');
    
    throw errObj;
  }

  const data = await response.json();
  const segments = data.segments || [];
  const formattedTranscript = segments.map((seg, index) => {
    const mins = Math.floor(seg.start / 60);
    const secs = Math.floor(seg.start % 60);
    const timestampStr = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    const speaker = `Participante ${index % 2 === 0 ? 'A' : 'B'}`;
    
    return {
      speaker,
      text: seg.text.trim(),
      timestamp: timestampStr
    };
  });

  if (formattedTranscript.length === 0 && data.text) {
    formattedTranscript.push({
      speaker: 'Participante',
      text: data.text.trim(),
      timestamp: '00:00'
    });
  }

  return {
    text: data.text || '',
    transcript: formattedTranscript
  };
}

// Pacing delay e retry helper para chamadas da API do Groq
async function groqChatFetch(body, maxRetries = 5, initialDelay = 3000) {
  // Aplicar delay automático de 1.5s entre chamadas para respeitar o TPM/RPM da Groq
  await new Promise(resolve => setTimeout(resolve, 1500));

  let delay = initialDelay;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${GROQ_API_KEY}`
        },
        body: JSON.stringify(body)
      });

      if (response.ok) {
        return await response.json();
      }

      const status = response.status;
      let errText = '';
      try { errText = await response.text(); } catch (e) {}

      console.warn(`[Groq API Call] Falha na chamada (Tentativa ${attempt}/${maxRetries}). Status: ${status}. Detalhes: ${errText}`);

      // Se for Rate Limit (429) ou erro temporário do servidor (500/503), aplicar backoff exponencial
      if (status === 429 || status === 500 || status === 503) {
        console.warn(`[Groq API Call] Código ${status} detectado. Aguardando ${delay}ms para tentar novamente...`);
        await new Promise(resolve => setTimeout(resolve, delay));
        delay *= 2; // Backoff exponencial
        continue;
      }

      // Erros do tipo 400 ou 401 não se beneficiam de retentativas
      const errObj = new Error(`Groq API retornou erro HTTP ${status}`);
      errObj.details = errText;
      throw errObj;

    } catch (err) {
      if (attempt === maxRetries) {
        throw err;
      }
      console.warn(`[Groq API Call] Erro na tentativa ${attempt}: ${err.message}. Aguardando ${delay}ms...`);
      await new Promise(resolve => setTimeout(resolve, delay));
      delay *= 2;
    }
  }
  throw new Error(`Excedeu o número máximo de tentativas de chamada na API do Groq.`);
}

// Sumarização Hierárquica Multi-Stage para evitar Rate Limit (TPM) em áudios longos
async function hierarchicalReduce(summaries, jobId) {
  let currentSummaries = [...summaries];
  let depth = 1;
  const maxBlocks = 3; // Limite rígido de blocos por lote de consolidação
  
  while (currentSummaries.length > 1) {
    console.log(`[Groq Reduce] Nível ${depth}: Reduzindo ${currentSummaries.length} sub-resumos em lotes de ${maxBlocks}...`);
    const nextSummaries = [];
    
    for (let i = 0; i < currentSummaries.length; i += maxBlocks) {
      const batch = currentSummaries.slice(i, i + maxBlocks);
      
      if (batch.length === 1 && currentSummaries.length === batch.length) {
        nextSummaries.push(batch[0]);
        break;
      }
      
      const combinedText = batch.map((s, idx) => `[Sub-bloco ${idx + 1}]:\n${s}`).join('\n\n');
      console.log(`[Groq Reduce] Nível ${depth} | Reduzindo lote de ${batch.length} resumos (Tamanho: ${combinedText.length} caracteres)...`);
      
      const body = {
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: 'Você é um assistente especialista em resumos executivos de reuniões. Consolide os sub-resumos parciais fornecidos em um único resumo unificado e coeso. Use no máximo 5 bullet points curtos, objetivos e sem rodeios, em português.'
          },
          {
            role: 'user',
            content: `Sub-resumos a serem consolidados:\n\n${combinedText}`
          }
        ]
      };
      
      const chatData = await groqChatFetch(body);
      const batchSummary = chatData.choices[0].message.content.trim();
      nextSummaries.push(batchSummary);
    }
    
    currentSummaries = nextSummaries;
    // Persistir o progresso intermediário no jobs.json
    updateJob(jobId, { intermediateSummaries: currentSummaries });
    depth++;
  }
  
  return currentSummaries[0];
}

// ── FILA DE CONCORRÊNCIA E CONTROLE DE EXECUÇÃO ──
const CONCURRENCY_LIMIT = parseInt(process.env.CONCURRENCY_LIMIT || '1', 10);

if (!global.jobQueue) {
  global.jobQueue = [];
}
if (!global.activeJobsCount) {
  global.activeJobsCount = 0;
}
if (!global.runningJobs) {
  global.runningJobs = new Map();
}

function enqueueJob(jobId) {
  const jobs = readJobs();
  const job = jobs[jobId];
  if (job && job.status === 'idle') {
    updateJob(jobId, { status: 'idle' });
  }
  
  if (!global.jobQueue.includes(jobId)) {
    global.jobQueue.push(jobId);
    console.log(`[Queue] Job ${jobId} enfileirado. Posição: ${global.jobQueue.length}`);
  }
  processQueue();
}

function processQueue() {
  console.log(`[Queue] Status da Fila: ${global.jobQueue.length} aguardando, ${global.activeJobsCount} ativos (Limite: ${CONCURRENCY_LIMIT})`);
  
  while (global.activeJobsCount < CONCURRENCY_LIMIT && global.jobQueue.length > 0) {
    const nextJobId = global.jobQueue.shift();
    global.activeJobsCount++;
    console.log(`[Queue] Iniciando processamento do Job: ${nextJobId}. Total ativos: ${global.activeJobsCount}`);
    
    runJob(nextJobId)
      .catch(err => {
        console.error(`[Queue] Erro crítico no job ${nextJobId}:`, err);
      })
      .finally(() => {
        global.activeJobsCount = Math.max(0, global.activeJobsCount - 1);
        processQueue();
      });
  }
}

// Retomar jobs não finalizados na inicialização do servidor
function resumeJobsOnStartup() {
  try {
    const jobs = readJobs();
    let resumedCount = 0;
    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      if (job.status !== 'completed' && job.status !== 'failed') {
        console.log(`[Queue Startup] Job inacabado detectado: ${jobId}. Re-enfileirando...`);
        enqueueJob(jobId);
        resumedCount++;
      }
    });
    if (resumedCount > 0) {
      console.log(`[Queue Startup] ${resumedCount} jobs foram re-enfileirados com sucesso.`);
    }
  } catch (e) {
    console.error('[Queue Startup] Erro ao retomar jobs inacabados:', e);
  }
}

function watchdogRateLimitJobs() {
  try {
    const jobs = readJobs();
    const now = Date.now();
    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      if (job.status === 'waiting_rate_limit') {
        const isRunning = global.runningJobs.get(jobId);
        const resumeTime = job.rateLimitResumeTime || 0;
        
        // Timeout de segurança: 15 segundos após o horário agendado de retomada
        const hasTimedOut = resumeTime > 0 && now > (resumeTime + 15000);
        
        // Se o tempo agendado de retomada for absurdamente alto (> 5 minutos)
        const isAbsurd = resumeTime > 0 && (resumeTime - now) > 300000;
        
        if (!isRunning || hasTimedOut || isAbsurd) {
          console.warn(`[Watchdog] Detectado job ${jobId} travado, expirado ou com tempo de espera absurdo. Rodando: ${!!isRunning}, Expirado: ${hasTimedOut}, Absurdo: ${isAbsurd}`);
          
          const lastAttemptStr = job.nextAttemptTime || 'desconhecido';
          
          if (isAbsurd) {
            addJobLog(jobId, `Watchdog: Detectado tempo de espera absurdo (${Math.ceil((resumeTime - now) / 1000)}s). Forçando retomada de segurança...`);
          } else {
            addJobLog(jobId, `Watchdog: Tentativa de retomada falhou ou expirou (agendada para às ${lastAttemptStr}). Agendando nova tentativa automaticamente...`);
          }
          
          // Limpar status de execução anterior
          global.runningJobs.delete(jobId);
          
          // Resetar para um status que force o runJob a reprocessar
          updateJob(jobId, {
            status: 'idle',
            rateLimitResumeTime: null,
            nextAttemptTime: null
          });
          
          console.log(`[Watchdog] Forçando retomada de job ${jobId} enfileirando novamente.`);
          enqueueJob(jobId);
        }
      }
    });
  } catch (err) {
    console.error('[Watchdog] Erro crítico no loop de verificação de Rate Limit:', err);
  }
}


// ── COLETOR DE LIXO DE ARQUIVOS ÓRFÃOS E UPLOADS VELHOS ──
function performGarbageCollection() {
  console.log('[Garbage Collector] Rodando rotina de limpeza de armazenamento...');
  try {
    const jobs = readJobs();
    const activeFilePaths = new Set();
    let activeJobsCount = 0;

    // Registrar caminhos físicos que estão sendo usados (jobs ativos ou concluídos)
    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      if (job.filePath) {
        activeFilePaths.add(path.resolve(job.filePath));
      }
      if (job.convertedPath) {
        activeFilePaths.add(path.resolve(job.convertedPath));
      }
      
      const isJobActive = ['idle', 'decoding', 'compressing', 'uploading', 'transcribing', 'generating_summary', 'generating_ata', 'waiting_rate_limit'].includes(job.status);
      if (isJobActive) {
        activeJobsCount++;
        // Proteger preventivamente o arquivo convertido/comprimido que pode estar sendo gerado pelo ffmpeg
        const expectedCompressedPath = path.join('./uploads', `${jobId}_compressed.mp3`);
        activeFilePaths.add(path.resolve(expectedCompressedPath));

        // Proteger chunks do job
        for (let i = 0; i < (job.totalChunks || 0); i++) {
          const chunkPath = path.join('./uploads', `${jobId}_chunk_${i}.mp3`);
          activeFilePaths.add(path.resolve(chunkPath));
        }
      }
    });

    console.log(`[Garbage Collector] Encontrados ${activeJobsCount} jobs ativos. Protegendo ${activeFilePaths.size} arquivos de áudio temporários.`);

    // Ler a pasta uploads e deletar qualquer arquivo físico que não pertença a um job ativo
    const uploadsDir = './uploads';
    if (fs.existsSync(uploadsDir)) {
      const files = fs.readdirSync(uploadsDir);
      let deletedFilesCount = 0;
      files.forEach(file => {
        const fullPath = path.resolve(path.join(uploadsDir, file));
        if (!activeFilePaths.has(fullPath)) {
          try {
            const stats = fs.statSync(fullPath);
            if (stats.isFile()) {
              fs.unlinkSync(fullPath);
              deletedFilesCount++;
              console.log(`[Garbage Collector] Arquivo físico órfão deletado: ${file}`);
            }
          } catch (e) {
            console.warn(`[Garbage Collector] Não foi possível deletar o arquivo ${file}:`, e.message);
          }
        }
      });
      if (deletedFilesCount > 0) {
        console.log(`[Garbage Collector] Total de ${deletedFilesCount} arquivos físicos órfãos removidos.`);
      }
    }

    // Limpar metadados de jobs com mais de 24 horas de idade que já estejam concluídos ou falhos
    const oneDayAgo = Date.now() - 24 * 60 * 60 * 1000;
    let dbChanged = false;
    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      const timestamp = parseInt(jobId.replace('job-', ''), 10);
      if (isNaN(timestamp)) return;

      const isCompletedOrFailed = job.status === 'completed' || job.status === 'failed';
      if (isCompletedOrFailed && timestamp < oneDayAgo) {
        delete jobs[jobId];
        dbChanged = true;
        console.log(`[Garbage Collector] Registro de metadados antigo removido do jobs.json: ${jobId} (Status: ${job.status}, Idade: >24h)`);
      }
    });

    if (dbChanged) {
      writeJobs(jobs);
    }
  } catch (err) {
    console.error('[Garbage Collector] Erro ao executar limpeza:', err);
  }
}

function parseRateLimitWaitTime(errObj) {
  const errDetails = errObj.details || '';
  
  console.log(`[Rate Limit Debug] Valor bruto headers: retry-after=${errObj.retryAfter}, reset-requests=${errObj.resetRequests}, reset-tokens=${errObj.resetTokens}`);
  console.log(`[Rate Limit Debug] Valor bruto body: ${errDetails}`);
  
  // 1. Tentar retry-after (geralmente segundos)
  if (errObj.retryAfter) {
    const val = parseFloat(errObj.retryAfter);
    if (!isNaN(val) && val > 0) {
      console.log(`[Rate Limit Debug] Detectado retry-after em segundos: ${val}`);
      return val * 1000;
    }
  }
  
  // 2. Tentar reset-tokens ou reset-requests
  const parseHeaderTime = (headerVal) => {
    if (!headerVal) return null;
    const match = headerVal.match(/(\d+(\.\d+)?)\s*(ms|s|m|h)/i);
    if (match) {
      const val = parseFloat(match[1]);
      const unit = match[3].toLowerCase();
      if (unit === 'ms') return val;
      if (unit === 's') return val * 1000;
      if (unit === 'm') return val * 60 * 1000;
      if (unit === 'h') return val * 3600 * 1000;
    }
    const rawVal = parseFloat(headerVal);
    if (!isNaN(rawVal) && rawVal > 0) {
      return rawVal > 1000 ? rawVal : rawVal * 1000;
    }
    return null;
  };
  
  const tokenResetMs = parseHeaderTime(errObj.resetTokens);
  if (tokenResetMs !== null) {
    console.log(`[Rate Limit Debug] Detectado reset-tokens: ${tokenResetMs} ms`);
    return tokenResetMs;
  }
  
  const requestResetMs = parseHeaderTime(errObj.resetRequests);
  if (requestResetMs !== null) {
    console.log(`[Rate Limit Debug] Detectado reset-requests: ${requestResetMs} ms`);
    return requestResetMs;
  }
  
  // 3. Tentar parsear do body
  const msMatch = errDetails.match(/try again in (\d+)\s*ms/i);
  if (msMatch) {
    return parseInt(msMatch[1], 10);
  }
  
  const minSecMatch = errDetails.match(/try again in (\d+)\s*m\s*(\d+(\.\d+)?)\s*s/i);
  if (minSecMatch) {
    const minutes = parseInt(minSecMatch[1], 10);
    const seconds = parseFloat(minSecMatch[2]);
    return (minutes * 60 + seconds) * 1000;
  }
  
  const secMatch = errDetails.match(/try again in (\d+(\.\d+)?)\s*s/i);
  if (secMatch) {
    return parseFloat(secMatch[1]) * 1000;
  }
  
  const minOnlyMatch = errDetails.match(/try again in (\d+)\s*m/i);
  if (minOnlyMatch) {
    return parseInt(minOnlyMatch[1], 10) * 60 * 1000;
  }
  
  return 0;
}

// Execução assíncrona da fila sequencial no Backend
async function runJob(jobId) {
  if (global.runningJobs.get(jobId)) {
    return;
  }
  global.runningJobs.set(jobId, true);

  console.log(`[Backend Queue] Iniciando Job ${jobId}...`);
  const startTime = Date.now();
  addJobLog(jobId, 'Iniciando processamento na fila...');

  try {
    let jobs = readJobs();
    let job = jobs[jobId];
    if (!job) {
      throw new Error(`Trabalho ${jobId} não encontrado no sistema.`);
    }

    // 1. Decodificação (Leitura dos metadados)
    if (job.status === 'idle') {
      updateJob(jobId, { status: 'decoding', error: null, errorStage: 'decoding', errorDetails: null });
      addJobLog(jobId, 'Obtendo metadados e duração do áudio...');
      console.log(`[Backend Queue] [${jobId}] Obtendo duração do arquivo...`);
      const durationSecs = await getAudioDuration(job.filePath);
      
      const hours = Math.floor(durationSecs / 3600);
      const minutes = Math.floor((durationSecs % 3600) / 60);
      const seconds = Math.floor(durationSecs % 60);
      const durationStr = [
        hours > 0 ? String(hours).padStart(2, '0') : null,
        String(minutes).padStart(2, '0'),
        String(seconds).padStart(2, '0')
      ].filter(Boolean).join(':');

      updateJob(jobId, { 
        status: 'compressing', 
        duration: durationStr, 
        durationSeconds: durationSecs,
        errorStage: 'compressing'
      });
      addJobLog(jobId, `Áudio decodificado: ${durationStr}. Iniciando compressão...`);
      job = readJobs()[jobId];
    }

    // 2. Compressão de Áudio
    if (job.status === 'decoding' || job.status === 'compressing') {
      const compressedPath = path.join('./uploads', `${jobId}_compressed.mp3`);
      await compressAudio(job.filePath, compressedPath);
      updateJob(jobId, { 
        status: 'uploading',
        convertedPath: compressedPath,
        errorStage: 'uploading'
      });
      addJobLog(jobId, 'Áudio comprimido com sucesso para MP3.');
      job = readJobs()[jobId];
    }

    // 3. Fatiamento em chunks de 5 minutos (300 segundos)
    const chunkDuration = 300; 
    const totalChunks = Math.ceil(job.durationSeconds / chunkDuration);
    
    if (job.chunks.length === 0) {
      const initialChunks = [];
      for (let i = 0; i < totalChunks; i++) {
        initialChunks.push({
          index: i,
          status: 'pending',
          progress: 0
        });
      }
      updateJob(jobId, { 
        totalChunks: totalChunks,
        chunks: initialChunks
      });
      addJobLog(jobId, `Áudio dividido em ${totalChunks} partes para processamento.`);
      job = readJobs()[jobId];
    }

    // 4. Transcrição Sequencial
    for (let i = job.currentChunkIndex; i < job.chunks.length; i++) {
      // Recarregar status para confirmar se não foi deletado
      job = readJobs()[jobId];
      if (!job || job.status === 'failed') {
        console.log(`[Backend Queue] [${jobId}] Job foi interrompido ou cancelado.`);
        global.runningJobs.delete(jobId);
        return;
      }

      // Se o job estava aguardando rate limit (por exemplo, após reinício do servidor),
      // verificar se ainda precisamos esperar
      if (job.status === 'waiting_rate_limit' && job.rateLimitResumeTime) {
        let remainingTime = job.rateLimitResumeTime - Date.now();
        if (remainingTime > 0) {
          const maxAllowedWaitMs = 300000; // 5 minutos
          if (remainingTime > maxAllowedWaitMs) {
            const backoffSeconds = [30, 60, 120, 300];
            const currentAttempts = job.rateLimitAttempts || 0;
            const waitSec = backoffSeconds[Math.min(currentAttempts, backoffSeconds.length - 1)];
            remainingTime = waitSec * 1000;
            
            console.log(`[Backend Queue] [${jobId}] Tempo de espera salvo muito alto. Reduzindo para backoff: ${waitSec}s`);
            addJobLog(jobId, `Tempo de espera salvo muito alto. Reduzindo para backoff de ${waitSec}s.`);
            
            updateJob(jobId, {
              rateLimitResumeTime: Date.now() + remainingTime,
              nextAttemptTime: new Date(Date.now() + remainingTime).toLocaleTimeString('pt-BR'),
              rateLimitAttempts: currentAttempts + 1
            });
          }
          
          console.log(`[Backend Queue] [${jobId}] Retomando após reinício. Ainda aguardando ${Math.ceil(remainingTime / 1000)}s de Rate Limit...`);
          addJobLog(jobId, `Retomando após reinício. Aguardando ${Math.ceil(remainingTime / 1000)}s de Rate Limit...`);
          await new Promise(resolve => setTimeout(resolve, remainingTime + 3000));
        }
        // Restaurar status para transcrevendo
        updateJob(jobId, { status: 'transcribing', error: null, errorDetails: null, rateLimitResumeTime: null, nextAttemptTime: null });
        addJobLog(jobId, 'Fim do bloqueio por Rate Limit. Retomando processamento...');
        job = readJobs()[jobId];
      }

      console.log(`[Backend Queue] [${jobId}] Processando chunk ${i + 1} de ${job.chunks.length}...`);
      
      job.chunks[i].status = 'uploading';
      updateJob(jobId, { 
        status: 'uploading',
        errorStage: 'uploading',
        chunks: [...job.chunks],
        currentChunkIndex: i
      });
      addJobLog(jobId, `Preparando parte ${i + 1} de ${job.chunks.length}...`);

      const chunkPath = path.join('./uploads', `${jobId}_chunk_${i}.mp3`);
      const startOffset = i * chunkDuration;
      const sliceLen = Math.min(chunkDuration, job.durationSeconds - startOffset);
      
      // Slicing
      await sliceAudio(job.convertedPath, chunkPath, startOffset, sliceLen);

      // Atualizar status para transcrevendo
      job.chunks[i].status = 'transcribing';
      updateJob(jobId, { 
        status: 'transcribing', 
        errorStage: 'transcribing',
        chunks: [...job.chunks] 
      });
      addJobLog(jobId, `Transcrevendo parte ${i + 1} de ${job.chunks.length} com Groq Whisper...`);

      // API Whisper
      let chunkResult;
      try {
        chunkResult = await transcribeChunkFile(chunkPath, `chunk-${i}.mp3`);
      } catch (whisperErr) {
        // Garantir remoção do chunk físico mesmo em erro
        try {
          fs.unlinkSync(chunkPath);
        } catch (err) {}

        if (whisperErr.status === 429) {
          console.warn(`[Backend Queue] [${jobId}] Rate limit atingido no chunk ${i + 1}.`);
          
          const errDetails = whisperErr.details || '';
          let waitMs = parseRateLimitWaitTime(whisperErr);
          
          const maxAllowedWaitSeconds = 300; // 5 minutos
          const isValidWait = waitMs > 0 && waitMs <= (maxAllowedWaitSeconds * 1000);
          
          const currentAttempts = job.rateLimitAttempts || 0;
          
          if (!isValidWait) {
            // Implementar backoff automático: 30s, 60s, 120s, 300s
            const backoffSeconds = [30, 60, 120, 300];
            const waitSec = backoffSeconds[Math.min(currentAttempts, backoffSeconds.length - 1)];
            waitMs = waitSec * 1000;
            
            console.log(`[Rate Limit] Tempo de espera da API inválido ou muito alto. Usando backoff automático: ${waitSec}s (tentativa ${currentAttempts + 1})`);
            addJobLog(jobId, `Espera da API inválida ou muito alta. Usando backoff de ${waitSec}s.`);
            
            updateJob(jobId, { rateLimitAttempts: currentAttempts + 1 });
          } else {
            // Se for válido, resetar as tentativas de backoff
            updateJob(jobId, { rateLimitAttempts: 0 });
            
            // Adicionar margem de segurança
            waitMs += 3000;
          }
          
          const resumeTime = Date.now() + waitMs;
          const resumeDate = new Date(resumeTime);
          const resumeTimeStr = resumeDate.toLocaleTimeString('pt-BR');
          
          // Registrar em log conforme solicitado
          console.log(`[Rate Limit Log] Bruto API: retry-after=${whisperErr.retryAfter || 'N/A'}, reset-requests=${whisperErr.resetRequests || 'N/A'}, reset-tokens=${whisperErr.resetTokens || 'N/A'}`);
          console.log(`[Rate Limit Log] Calculado interno: ${waitMs}ms (${(waitMs/1000).toFixed(1)}s)`);
          console.log(`[Rate Limit Log] Horário previsto para retomada: ${resumeTimeStr}`);
          
          addJobLog(jobId, `Rate Limit no chunk ${i + 1}. Espera: ${(waitMs/1000).toFixed(1)}s (Retomada às ${resumeTimeStr}).`);
          
          updateJob(jobId, {
            status: 'waiting_rate_limit',
            error: `Limite temporário da API atingido. Retomando automaticamente...`,
            errorDetails: `Aguardando liberação do Groq Whisper (Rate Limit 429)...\n${errDetails}`,
            rateLimitResumeTime: resumeTime,
            nextAttemptTime: resumeTimeStr
          });
          
          await new Promise(resolve => setTimeout(resolve, waitMs));
          
          addJobLog(jobId, `Retomando processamento do chunk ${i + 1} após Rate Limit.`);

          // Decrementar índice para reprocessar o mesmo chunk e continuar loop
          i--;
          continue;
        } else {
          throw whisperErr;
        }
      }

      // Deletar arquivo temporário do chunk
      try {
        fs.unlinkSync(chunkPath);
      } catch (err) {}

      // Concluir chunk
      job.chunks[i].status = 'completed';
      job.chunks[i].text = chunkResult.text;
      job.chunks[i].transcript = chunkResult.transcript;
      job.chunks[i].progress = 100;

      updateJob(jobId, {
        chunks: [...job.chunks],
        currentChunkIndex: i + 1
      });
      addJobLog(jobId, `Parte ${i + 1} de ${job.chunks.length} concluída.`);
    }

    // 5. Geração de Resumos Intermediários (Map stage)
    job = readJobs()[jobId];
    updateJob(jobId, { status: 'generating_summary', errorStage: 'summarizing', totalSummaries: job.chunks.length });
    addJobLog(jobId, `Iniciando geração de ${job.chunks.length} resumos parciais...`);
    
    let fullTranscript = [];
    job.chunks.forEach(c => {
      if (c.transcript) {
        const adjusted = adjustTranscriptTimestamps(c.transcript, c.index * chunkDuration);
        fullTranscript = [...fullTranscript, ...adjusted];
      }
    });

    if (!job.miniSummaries) {
      updateJob(jobId, { miniSummaries: [] });
      job = readJobs()[jobId];
    }

    const miniSummaries = [...(job.miniSummaries || [])];
    for (let i = 0; i < job.chunks.length; i++) {
      if (miniSummaries[i]) {
        continue;
      }
      
      const chunkText = job.chunks[i].text || '';
      if (!chunkText.trim()) {
        miniSummaries[i] = 'Trecho vazio ou sem falas.';
        updateJob(jobId, { miniSummaries, currentSummaryIndex: i + 1 });
        continue;
      }

      console.log(`[Groq Summarize] Gerando mini-resumo para o chunk ${i + 1} de ${job.chunks.length}...`);
      addJobLog(jobId, `Gerando resumo parcial ${i + 1} de ${job.chunks.length}...`);
      updateJob(jobId, { currentSummaryIndex: i + 1 });

      const body = {
        model: 'llama-3.3-70b-versatile',
        messages: [
          {
            role: 'system',
            content: 'Você é um assistente especialista em atas de reunião. Escreva um mini resumo conciso e objetivo com os pontos chaves discutidos neste trecho. Use no máximo 4 bullet points curtos em português.'
          },
          {
            role: 'user',
            content: `Trecho da reunião:\n\n${chunkText}`
          }
        ]
      };
      
      const chatData = await groqChatFetch(body);
      const chunkSummary = chatData.choices[0].message.content.trim();
      
      miniSummaries[i] = chunkSummary;
      updateJob(jobId, { miniSummaries });
      job = readJobs()[jobId];
    }

    // 6. Consolidação de Ata Executiva (Reduce stage)
    updateJob(jobId, { status: 'generating_ata', errorStage: 'consolidating' });
    addJobLog(jobId, 'Consolidando Ata Executiva final...');
    
    console.log(`[Groq Summarize] Iniciando redução hierárquica para o job ${jobId}...`);
    const consolidatedText = await hierarchicalReduce(miniSummaries, jobId);
    
    console.log(`[Groq Summarize] Gerando Ata Executiva JSON final...`);
    const finalBody = {
      model: 'llama-3.3-70b-versatile',
      messages: [
        {
          role: 'system',
          content: 'Você é um assistente especialista em atas de reunião corporativa. Com base no resumo consolidado fornecido, gere uma Ata Executiva estruturada de alta qualidade no formato JSON contendo exatamente as seguintes propriedades escritas em português do Brasil:\n' +
            '- "summary": string (um resumo executivo corporativo detalhado da reunião em até 6 sentenças)\n' +
            '- "keyPoints": array de strings (principais tópicos discutidos, mínimo 3)\n' +
            '- "actionItems": array de strings (próximas ações, tarefas ou planos de ação, mínimo 2)\n' +
            '- "cliente": string (nome do cliente ou parceiro principal mencionado na reunião. Caso interno, retorne "Interno")\n' +
            '- "participantes": array de strings (nome dos participantes ou falantes identificados na reunião)\n' +
            '- "objetivo": string (objetivo principal da reunião de acordo com as discussões)\n' +
            '- "decisoes": array de strings (principais decisões tomadas ao longo da reunião)\n' +
            '- "pendencias": array de strings (pendências ou assuntos que ficaram em aberto ou para discussão futura)\n' +
            '- "responsaveis": array de strings (responsáveis identificados para cada ação ou atividade discutida)\n' +
            '- "prazos": array de strings (prazos acordados para as atividades ou entregáveis da reunião)\n' +
            '- "riscos": array de strings (riscos identificados, preocupações ou pontos de atenção listados)\n' +
            '- "conclusao": string (conclusão ou considerações finais da reunião em até 3 sentenças)\n' +
            'Utilize linguagem corporativa formal e profissional.'
        },
        {
          role: 'user',
          content: `Resumo Consolidado da Reunião:\n\n${consolidatedText}`
        }
      ],
      response_format: { type: 'json_object' }
    };
    
    const finalChatData = await groqChatFetch(finalBody);
    let rawContent = finalChatData.choices[0].message.content.trim();
    if (rawContent.startsWith('```json')) {
      rawContent = rawContent.substring(7, rawContent.length - 3).trim();
    } else if (rawContent.startsWith('```')) {
      rawContent = rawContent.substring(3, rawContent.length - 3).trim();
    }
    
    const jsonContent = JSON.parse(rawContent);
    const summaryResult = {
      summary: jsonContent.summary || 'Resumo da reunião indisponível.',
      keyPoints: jsonContent.keyPoints || ['Transcrição concluída com sucesso.'],
      actionItems: jsonContent.actionItems || ['Sem ações pendentes identificadas.'],
      cliente: jsonContent.cliente || 'Interno',
      participantes: jsonContent.participantes || [],
      objetivo: jsonContent.objetivo || 'Alinhamento corporativo.',
      decisoes: jsonContent.decisoes || [],
      pendencias: jsonContent.pendencias || [],
      responsaveis: jsonContent.responsaveis || [],
      prazos: jsonContent.prazos || [],
      riscos: jsonContent.riscos || [],
      conclusao: jsonContent.conclusao || 'Reunião concluída.'
    };

    // Conclusão com Sucesso
    const audioUrl = `/api/jobs/${jobId}/audio`;
    
    const finalMeeting = {
      id: `meet-${Date.now()}`,
      title: job.title,
      date: job.date,
      duration: job.duration,
      type: job.type,
      status: 'completed',
      fileSize: job.fileSize,
      audioUrl: audioUrl,
      summary: summaryResult.summary,
      keyPoints: summaryResult.keyPoints,
      actionItems: summaryResult.actionItems,
      cliente: summaryResult.cliente,
      participantes: summaryResult.participantes,
      objetivo: summaryResult.objetivo,
      decisoes: summaryResult.decisoes,
      pendencias: summaryResult.pendencias,
      responsaveis: summaryResult.responsaveis,
      prazos: summaryResult.prazos,
      riscos: summaryResult.riscos,
      conclusao: summaryResult.conclusao,
      transcript: fullTranscript
    };

    // Persistência definitiva da transcrição concluída no backend
    transcriptionStorage.saveTranscription({
      id: finalMeeting.id,
      title: finalMeeting.title,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      audioName: job.title,
      duration: finalMeeting.duration,
      transcription: job.chunks ? job.chunks.map(c => c.text || '').join(' ') : '',
      summary: finalMeeting.summary,
      status: 'completed',
      tags: [],
      favorite: false,
      metadata: {},
      // Manter também as outras propriedades do MeetingDetail para compatibilidade com o frontend
      transcript: finalMeeting.transcript,
      keyPoints: finalMeeting.keyPoints,
      actionItems: finalMeeting.actionItems,
      cliente: finalMeeting.cliente,
      participantes: finalMeeting.participantes,
      objetivo: finalMeeting.objetivo,
      decisoes: finalMeeting.decisoes,
      pendencias: finalMeeting.pendencias,
      responsaveis: finalMeeting.responsaveis,
      prazos: finalMeeting.prazos,
      riscos: finalMeeting.riscos,
      conclusao: finalMeeting.conclusao,
      audioUrl: finalMeeting.audioUrl,
      fileSize: finalMeeting.fileSize,
      type: finalMeeting.type
    });

    updateJob(jobId, {
      status: 'completed',
      result: finalMeeting,
      rateLimitResumeTime: null,
      nextAttemptTime: null
    });
    addJobLog(jobId, 'Processamento concluído com sucesso!');

    // Limpeza automática de arquivos de áudio temporários pós-sucesso
    try {
      const freshJob = readJobs()[jobId];
      if (freshJob) {
        if (freshJob.filePath && fs.existsSync(freshJob.filePath)) {
          fs.unlinkSync(freshJob.filePath);
          console.log(`[Backend Cleanup] Arquivo original bruto deletado: ${freshJob.filePath}`);
        }
        // Manter o arquivo de áudio convertido (freshJob.convertedPath) no servidor para reprodução no player
        console.log(`[Backend Cleanup] Mantendo arquivo convertido para o player: ${freshJob.convertedPath}`);
        // Limpar chunks órfãos just in case
        for (let i = 0; i < (freshJob.totalChunks || 0); i++) {
          const chunkPath = path.join('./uploads', `${jobId}_chunk_${i}.mp3`);
          if (fs.existsSync(chunkPath)) {
            fs.unlinkSync(chunkPath);
          }
        }
      }
    } catch (cleanupErr) {
      console.error(`[Backend Cleanup] Erro ao limpar arquivos temporários do job ${jobId}:`, cleanupErr);
    }

    console.log(`[Backend Queue] [${jobId}] Processamento concluído com sucesso em ${((Date.now() - startTime) / 1000).toFixed(1)} segundos.`);

  } catch (err) {
    console.error(`[Backend Queue] [${jobId}] Falha crítica:`, err);
    updateJob(jobId, {
      status: 'failed',
      error: err.message || 'Falha inesperada no processamento.',
      errorDetails: err.details || err.stack || err.message || String(err)
    });
    addJobLog(jobId, `Erro crítico: ${err.message || String(err)}`);
  } finally {
    global.runningJobs.delete(jobId);
  }
}

// ── ROTAS DA API DE JOBS ──

// Upload inicial do áudio bruto
// Upload inicial do áudio bruto
app.post('/api/jobs/upload', upload.single('file'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo de áudio enviado.' });
    }

    const jobId = 'job-' + Date.now();
    const title = req.body.title || req.file.originalname.replace(/\.[^/.]+$/, "");
    const type = req.body.type || 'upload';

    const formatBytes = (bytes, decimals = 1) => {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const dm = decimals < 0 ? 0 : decimals;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    };

    const jobs = readJobs();
    jobs[jobId] = {
      id: jobId,
      title: title,
      date: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
      duration: 'Calculando...',
      durationSeconds: 0,
      fileSize: formatBytes(req.file.size),
      filePath: req.file.path,
      convertedPath: null,
      type: type,
      status: 'idle',
      currentChunkIndex: 0,
      totalChunks: 0,
      chunks: [],
      error: null,
      errorStage: null,
      errorDetails: null,
      logs: [`[${new Date().toLocaleTimeString('pt-BR')}] Áudio recebido no servidor.`],
      rateLimitAttempts: 0
    };
    writeJobs(jobs);
    console.log(`[Jobs DB] Novo job registrado com sucesso: ${jobId} - Título: "${title}"`);

    // Iniciar processamento via Fila de Concorrência
    enqueueJob(jobId);

    res.json({ jobId });

  } catch (e) {
    console.error('[Jobs Route] Erro no upload:', e);
    res.status(500).json({ error: 'Erro interno ao iniciar processamento do áudio.' });
  }
});

// Polling de status do Job
app.get('/api/jobs/:id', (req, res) => {
  try {
    const jobId = req.params.id;
    const jobs = readJobs();
    const job = jobs[jobId];
    if (!job) {
      console.log(`[Jobs Route] GET /api/jobs/${jobId} -> Tarefa não encontrada no banco de dados.`);
      return res.status(404).json({ error: 'Tarefa de áudio não encontrada.' });
    }
    res.json(job);
  } catch (err) {
    console.error(`[Jobs Route] Erro ao buscar status do job ${req.params.id}:`, err);
    res.status(500).json({ error: 'Erro temporário ao ler banco de dados no servidor. Tentando recuperar...' });
  }
});

// Obter todos os jobs registrados (sincronização no startup do frontend)
app.get('/api/jobs', (req, res) => {
  try {
    const jobs = readJobs();
    res.json(jobs);
  } catch (err) {
    console.error('[Jobs Route] Erro ao obter todos os jobs:', err);
    res.status(500).json({ error: 'Erro temporário ao ler banco de dados no servidor.' });
  }
});

// Retomar processamento falho do último chunk
app.post('/api/jobs/:id/retry', (req, res) => {
  try {
    const jobId = req.params.id;
    const jobs = readJobs();
    const job = jobs[jobId];
    if (!job) {
      console.log(`[Jobs Route] POST /api/jobs/${jobId}/retry -> Tarefa não encontrada.`);
      return res.status(404).json({ error: 'Tarefa não encontrada.' });
    }

    if (job.status === 'failed') {
      console.log(`[Jobs Route] Retomando processamento do job ${jobId} (Status anterior: failed)`);
      // Resetar status de falha
      if (job.errorStage === 'summarizing' || job.errorStage === 'consolidating') {
        updateJob(jobId, { status: 'generating_summary', error: null, errorStage: null, errorDetails: null });
      } else {
        updateJob(jobId, { status: 'idle', error: null, errorStage: null, errorDetails: null });
      }
      
      enqueueJob(jobId);
      res.json({ success: true, message: 'Processamento retomado.' });
    } else {
      res.status(400).json({ error: 'A tarefa não está falhada.' });
    }
  } catch (err) {
    console.error(`[Jobs Route] Erro ao retomar job ${req.params.id}:`, err);
    res.status(500).json({ error: 'Erro ao processar retentativa no servidor.' });
  }
});

// Limpar arquivos e deletar job
app.delete('/api/jobs/:id', (req, res) => {
  try {
    const jobId = req.params.id;
    const jobs = readJobs();
    const job = jobs[jobId];
    if (!job) {
      console.log(`[Jobs Route] DELETE /api/jobs/${jobId} -> Tarefa não encontrada para exclusão.`);
      return res.status(404).json({ error: 'Tarefa não encontrada.' });
    }

    console.log(`[Jobs Route] Deletando job ${jobId} e limpando arquivos físicos.`);
    // Excluir arquivos no disco
    try {
      if (job.filePath && fs.existsSync(job.filePath)) {
        fs.unlinkSync(job.filePath);
        console.log(`[Jobs Route] [${jobId}] Arquivo original excluído: ${job.filePath}`);
      }
      if (job.convertedPath && fs.existsSync(job.convertedPath)) {
        fs.unlinkSync(job.convertedPath);
        console.log(`[Jobs Route] [${jobId}] Arquivo convertido excluído: ${job.convertedPath}`);
      }
    } catch (err) {
      console.error(`[Jobs DB] Erro ao deletar arquivos físicos do job ${jobId}:`, err);
    }

    delete jobs[jobId];
    writeJobs(jobs);
    res.json({ success: true, message: 'Job removido e arquivos físicos deletados.' });
  } catch (err) {
    console.error(`[Jobs Route] Erro ao remover job ${req.params.id}:`, err);
    res.status(500).json({ error: 'Erro ao remover tarefa do servidor.' });
  }
});

// Servir o arquivo de áudio físico diretamente para reprodução do cliente
app.get('/api/jobs/:id/audio', (req, res) => {
  try {
    const jobId = req.params.id;
    const jobs = readJobs();
    const job = jobs[jobId];
    if (!job) {
      return res.status(404).send('Áudio não encontrado.');
    }

    const filePath = job.convertedPath || job.filePath;
    if (filePath && fs.existsSync(filePath)) {
      res.sendFile(path.resolve(filePath));
    } else {
      res.status(404).send('Arquivo físico de áudio indisponível.');
    }
  } catch (err) {
    console.error(`[Jobs Route] Erro ao servir áudio do job ${req.params.id}:`, err);
    res.status(500).send('Erro interno ao carregar arquivo de áudio.');
  }
});

// Servir os arquivos estáticos compilados em produção
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, 'dist')));
  
  // Middleware de fallback para SPA (compatível com Express 5/path-to-regexp v8+)
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    } else {
      next();
    }
  });
}

app.listen(port, () => {
  console.log(`[Groq Backend] Servidor de transcrição seguro rodando na porta ${port}`);

  // Executar Garbage Collection na inicialização
  performGarbageCollection();

  // Agendar Garbage Collection periódica a cada 30 minutos
  setInterval(performGarbageCollection, 30 * 60 * 1000);

  // Agendar verificação periódica do watchdog de Rate Limit a cada 10 segundos
  setInterval(watchdogRateLimitJobs, 10 * 1000);

  // Retomar jobs pendentes/incompletos
  resumeJobsOnStartup();
});
