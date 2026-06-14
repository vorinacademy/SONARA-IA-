import express from 'express';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const pdfParse = require('pdf-parse');
const mammoth = require('mammoth');
import dotenv from 'dotenv';

dotenv.config();

export const router = express.Router();

const BRIEFINGS_FILE = './data/briefings.json';
const BRIEFING_JOBS_FILE = './data/briefing_jobs.json';
const DOCUMENTS_DIR = './uploads/documents';
const TEXTS_DIR = './uploads/texts';
const GEMINI_MODEL = 'gemini-2.5-flash';
const MAX_CHUNK_SIZE = parseInt(process.env.MAX_CHUNK_SIZE || '12000', 10);
const MAX_GEMINI_CONCURRENCY = parseInt(process.env.MAX_GEMINI_CONCURRENCY || '2', 10);
const LOCK_TIMEOUT_MINUTES = parseInt(process.env.LOCK_TIMEOUT_MINUTES || '30', 10);

// Controle de concorrência global e semáforo
const MAX_CONCURRENT_GEMINI_REQUESTS = parseInt(process.env.MAX_CONCURRENT_GEMINI_REQUESTS || '1', 10);
global.activeBriefingJobs = global.activeBriefingJobs || new Set();

class Semaphore {
  constructor(max) {
    this.max = max;
    this.current = 0;
    this.queue = [];
  }

  async acquire() {
    if (this.current < this.max) {
      this.current++;
      return;
    }
    return new Promise(resolve => {
      this.queue.push(resolve);
    });
  }

  release() {
    this.current--;
    if (this.queue.length > 0) {
      this.current++;
      const next = this.queue.shift();
      next();
    }
  }
}

const geminiSemaphore = new Semaphore(MAX_CONCURRENT_GEMINI_REQUESTS);

// Registro Modular de Modelos de Briefing
const BRIEFING_MODELS = [
  {
    id: 'comercial',
    nome: 'Briefing Comercial',
    titlePrefix: '01 - Briefing Comercial',
    key: 'Briefing Comercial',
    stepId: 'briefing_commercial',
    desc: 'Mapeamento de vendas, modelo atual, gargalos, objeções e plano de ação',
    structure: `* Diagnóstico
* Processo comercial
* Gargalos
* Objeções
* Oportunidades
* Plano de ação`,
    ordem: 1,
    ativo: true,
    version: '1.0',
    promptFile: 'comercial.prompt.md',
    dependencies: [],
    exportador: {
      filename: '01-Briefing-Comercial',
      subTitle: 'Briefing Estratégico \u2022 Briefing Comercial'
    }
  },
  {
    id: 'marketing',
    nome: 'Briefing Marketing',
    titlePrefix: '02 - Briefing Marketing',
    key: 'Briefing Marketing',
    stepId: 'briefing_marketing',
    desc: 'Posicionamento, ICP, objetivos de marketing, canais e plano de crescimento',
    structure: `* Posicionamento
* Público
* Canais
* Estratégias
* Recomendações`,
    ordem: 2,
    ativo: true,
    version: '1.0',
    promptFile: 'marketing.prompt.md',
    dependencies: [],
    exportador: {
      filename: '02-Briefing-Marketing',
      subTitle: 'Briefing Estratégico \u2022 Briefing Marketing'
    }
  },
  {
    id: 'infoproduto',
    nome: 'Briefing Estratégico para Infoprodutos',
    titlePrefix: '06 - Briefing Estratégico para Infoprodutos',
    key: 'Briefing Estratégico para Infoprodutos',
    stepId: 'briefing_infoproduct',
    desc: 'Análise de expertise, avatar, esteira de ofertas, funis e lançamentos para infoprodutos',
    structure: `* Resumo Executivo
* Diagnóstico do Especialista
* Diagnóstico de Mercado
* Avatar Estratégico
* Mapa de Problemas e Soluções
* Oportunidades de Infoprodutos
* Estrutura de Oferta
* Estratégia de Conteúdo
* Estratégia de Funil
* Estratégia de Tráfego
* Estratégia de Lançamento
* Roadmap de Implementação
* Matriz de Prioridade
* Conclusão Estratégica`,
    ordem: 3,
    ativo: true,
    version: '1.0',
    promptFile: 'infoproduto.prompt.md',
    dependencies: [],
    exportador: {
      filename: '06-Briefing-Infoprodutos',
      subTitle: 'Briefing Estratégico \u2022 Briefing Estratégico para Infoprodutos'
    }
  },
  {
    id: 'branding',
    nome: 'Briefing Branding',
    titlePrefix: '03 - Briefing Branding',
    key: 'Briefing Branding',
    stepId: 'briefing_branding',
    desc: 'Resumo da marca, missão, valores, tom de voz e fortalecimento',
    structure: `* Marca
* Valores
* Diferenciais
* Tom de voz
* Posicionamento`,
    ordem: 4,
    ativo: true,
    version: '1.0',
    promptFile: 'branding.prompt.md',
    dependencies: [],
    exportador: {
      filename: '03-Briefing-Branding',
      subTitle: 'Briefing Estratégico \u2022 Briefing Branding'
    }
  },
  {
    id: 'trafego',
    nome: 'Briefing Tráfego Pago',
    titlePrefix: '04 - Briefing Tráfego Pago',
    key: 'Briefing Tráfego Pago',
    stepId: 'briefing_traffic',
    desc: 'Objetivos de tráfego, públicos, ofertas, funil e campanhas',
    structure: `* Funil
* Públicos
* Campanhas
* Conversões
* Plano inicial`,
    ordem: 5,
    ativo: true,
    version: '1.0',
    promptFile: 'trafego.prompt.md',
    dependencies: [],
    exportador: {
      filename: '04-Briefing-Trafego',
      subTitle: 'Briefing Estratégico \u2022 Briefing Tráfego Pago'
    }
  },
  {
    id: 'website',
    nome: 'Briefing Website',
    titlePrefix: '05 - Briefing Website',
    key: 'Briefing Website',
    stepId: 'briefing_website',
    desc: 'Objetivos do site, páginas, funcionalidades, SEO e conversão',
    structure: `* Estrutura
* SEO
* Conversão
* Páginas
* Funcionalidades`,
    ordem: 6,
    ativo: true,
    version: '1.0',
    promptFile: 'website.prompt.md',
    dependencies: [],
    exportador: {
      filename: '05-Briefing-Website',
      subTitle: 'Briefing Estratégico \u2022 Briefing Website'
    }
  },
  {
    id: 'dossier',
    nome: 'Dossiê Completo',
    titlePrefix: 'Dossiê Consultivo Completo',
    key: 'Dossiê Completo',
    stepId: 'dossier',
    desc: 'Gera um diagnóstico de 10 seções estratégicas corporativas',
    structure: `1. ## Resumo Executivo
2. ## Diagnóstico Geral
3. ## Briefing Comercial
4. ## Briefing Marketing
5. ## Briefing Branding
6. ## Briefing Tráfego Pago
7. ## Briefing Website
8. ## Plano de Ação Integrado
9. ## Próximos Passos
10. ## Cronograma Inicial de Execução`,
    ordem: 7,
    ativo: true,
    version: '1.0',
    promptFile: 'dossier.prompt.md',
    dependencies: [],
    tipo: 'dossier',
    exportador: {
      filename: 'Dossie-Completo',
      subTitle: 'Dossiê Consultivo Completo'
    }
  }
];

// Helper para encontrar os modelos selecionados
function getSelectedModels(modelType) {
  const activeModels = BRIEFING_MODELS.filter(m => m.ativo);
  
  if (modelType === 'Gerar Todos') {
    return activeModels.filter(m => m.id !== 'dossier');
  }
  if (modelType === 'Gerar Dossiê Completo') {
    return activeModels.filter(m => m.id === 'dossier');
  }
  
  const selectedTypes = Array.isArray(modelType) 
    ? modelType 
    : String(modelType).split(',').map(s => s.trim());
    
  const selected = [];
  for (const t of selectedTypes) {
    if (!t) continue;
    const found = activeModels.find(m => 
      m.id === t || 
      m.nome === t || 
      m.key === t || 
      m.titlePrefix === t ||
      t.includes(m.nome) ||
      m.nome.includes(t) ||
      t.toLowerCase().includes(m.id)
    );
    if (found && !selected.includes(found)) {
      selected.push(found);
    }
  }
  
  return selected.sort((a, b) => a.ordem - b.ordem);
}

// Carregar prompts externos
function loadPromptForModel(model, masterAnalysis) {
  const promptPath = path.join('./prompts/briefings', model.promptFile);
  if (!fs.existsSync(promptPath)) {
    throw new Error(`Arquivo de prompt externo não encontrado: ${promptPath}`);
  }
  const template = fs.readFileSync(promptPath, 'utf8');
  return template.replace('{{masterAnalysis}}', JSON.stringify(masterAnalysis, null, 2));
}

// Abstração LLM genérica
async function callLLM(prompt, operationType, jobId, systemInstruction = null, responseMimeType = null) {
  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  
  const body = {
    contents: [{ parts: [{ text: prompt }] }]
  };
  
  if (systemInstruction) {
    body.systemInstruction = {
      parts: [{ text: systemInstruction }]
    };
  }
  
  if (responseMimeType) {
    body.generationConfig = {
      responseMimeType
    };
  }
  
  const result = await geminiFetch(geminiUrl, body, operationType, jobId, 4, [5000, 15000, 30000, 60000, 120000]);
  
  if (!result || !result.candidates || !result.candidates[0] || !result.candidates[0].content || !result.candidates[0].content.parts || !result.candidates[0].content.parts[0]) {
    throw new Error('Resposta inválida do Gemini (Formato JSON inesperado ou vazio).');
  }
  
  return result.candidates[0].content.parts[0].text;
}

// Garantir que as pastas locais existem
if (!fs.existsSync('./data')) {
  fs.mkdirSync('./data');
}
if (!fs.existsSync(DOCUMENTS_DIR)) {
  fs.mkdirSync(DOCUMENTS_DIR, { recursive: true });
}
if (!fs.existsSync(TEXTS_DIR)) {
  fs.mkdirSync(TEXTS_DIR, { recursive: true });
}

// Configurar multer para upload de documentos de briefings
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, DOCUMENTS_DIR);
  },
  filename: function (req, file, cb) {
    cb(null, 'doc-' + Date.now() + path.extname(file.originalname));
  }
});

const fileFilter = (req, file, cb) => {
  const allowedExts = ['.pdf', '.docx', '.txt', '.md'];
  const ext = path.extname(file.originalname).toLowerCase();
  if (allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Formato de arquivo não suportado. Formatos aceitos: PDF, DOCX, TXT, MD.'));
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 50 * 1024 * 1024
  }
});

// Endpoint para upload de documento e extração de texto
router.post('/api/briefings/upload', (req, res, next) => {
  upload.any()(req, res, async function (err) {
    if (err) {
      console.error('[UPLOAD] Erro no upload de arquivos:', err);
      return res.status(400).json({
        success: false,
        stage: "upload de arquivo",
        error: `Upload interrompido ou falhou: ${err.message || String(err)}`
      });
    }

    const files = req.files || [];
    if (files.length === 0 && req.file) {
      files.push(req.file);
    }

    console.log('1. Quantidade de arquivos recebidos:', files.length);

    try {
      if (files.length === 0) {
        return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
      }

      let concatenatedText = '';
      const processedFiles = [];

      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        console.log(`2. Processando arquivo ${i + 1}/${files.length}:`);
        console.log('   nome do arquivo:', file.originalname);
        console.log('   tamanho do arquivo:', file.size);
        console.log('   extensão do arquivo:', path.extname(file.originalname).toLowerCase());
        console.log('   caminho temporário:', file.path);
        console.log('   arquivo existe fisicamente no disco?', fs.existsSync(file.path) ? 'Sim' : 'Não');

        const filePath = file.path;
        const fileExt = path.extname(file.originalname).toLowerCase();
        let extractedText = '';

        // Validação individual de formato
        const allowedExts = ['.pdf', '.docx', '.txt', '.md'];
        if (!allowedExts.includes(fileExt)) {
          return res.status(400).json({
            success: false,
            stage: "validação de arquivo",
            error: `Formato de arquivo não suportado (${file.originalname}). Formatos aceitos: PDF, DOCX, TXT, MD.`
          });
        }

        console.log('   leitura do arquivo iniciada? Sim');
        if (fileExt === '.pdf') {
          console.log('   pdf-parse iniciado? Sim');
          const dataBuffer = fs.readFileSync(filePath);
          const uint8Array = new Uint8Array(dataBuffer);
          const parser = new pdfParse.PDFParse({ data: uint8Array });
          await parser.load();
          const pdfData = await parser.getText();
          extractedText = pdfData.text || '';
          await parser.destroy();

          const charCount = extractedText ? extractedText.length : 0;
          console.log('   quantidade de caracteres extraídos do PDF:', charCount);
        } else if (fileExt === '.docx') {
          const dataBuffer = fs.readFileSync(filePath);
          const docxData = await mammoth.extractRawText({ buffer: dataBuffer });
          extractedText = docxData.value;
        } else if (fileExt === '.txt' || fileExt === '.md') {
          extractedText = fs.readFileSync(filePath, 'utf8');
        }

        // Validação de texto vazio por documento
        const cleanText = (extractedText || '').trim();
        if (cleanText.length === 0) {
          console.log(`[UPLOAD] Falha: Texto extraído do arquivo ${file.originalname} está vazio ou tem 0 caracteres.`);
          return res.status(400).json({
            success: false,
            stage: "extração de texto",
            fileName: file.originalname,
            fileType: fileExt,
            error: `Texto extraído do documento ${file.originalname} está vazio ou tem 0 caracteres.`
          });
        }

        concatenatedText += `=== DOCUMENTO ${i + 1}: ${file.originalname} ===\n${cleanText}\n\n`;

        processedFiles.push({
          filename: file.originalname,
          filepath: file.path,
          size: file.size
        });
      }

      // Salvar texto extraído consolidado
      const uploadId = 'upload-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
      const textPath = path.join(TEXTS_DIR, `${uploadId}.txt`);
      fs.writeFileSync(textPath, concatenatedText, 'utf8');

      console.log(`[UPLOAD] Texto de ${concatenatedText.length} caracteres no total salvo no backend com uploadId: ${uploadId}`);

      res.json({
        success: true,
        uploadId,
        filenames: processedFiles.map(f => f.filename),
        files: processedFiles,
        // Mantendo compatibilidade com propriedade de arquivo único
        filename: processedFiles[0].filename,
        filepath: processedFiles[0].filepath,
        size: processedFiles[0].size
      });
    } catch (error) {
      console.log('[UPLOAD] Erro encontrado');
      console.error('Stack completa:\n', error.stack || error);

      const stack = error.stack || '';
      const lineMatch = stack.match(/server_briefings\.js:(\d+):/);
      const line = lineMatch ? lineMatch[1] : 'Desconhecida';
      const functionMatch = stack.match(/at\s+([^\s]+)\s+/);
      const funcName = functionMatch ? functionMatch[1] : 'anonymous';

      console.error('Arquivo:\nserver_briefings.js');
      console.error(`Linha:\n${line}`);
      console.error(`Função:\n${funcName}`);
      console.error(`Erro:\n${error.message || String(error)}`);
      console.error(`Stack:\n${stack}`);

      res.status(500).json({
        success: false,
        stage: "extração de texto",
        error: error.message || String(error),
        stack: stack
      });
    }
  });
});

// Endpoint temporário de teste
router.post('/api/briefings/test-pdf', upload.single('file'), async (req, res) => {
  console.log('[TEST-PDF] Requisição de teste recebida');
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'Nenhum arquivo enviado.' });
    }
    const filePath = req.file.path;
    const dataBuffer = fs.readFileSync(filePath);
    
    const uint8Array = new Uint8Array(dataBuffer);
    const parser = new pdfParse.PDFParse({ data: uint8Array });
    await parser.load();
    const pdfData = await parser.getText();
    await parser.destroy();
    
    res.json({
      success: true,
      pages: pdfData.total || 1,
      chars: pdfData.text ? pdfData.text.length : 0
    });
  } catch (error) {
    const stack = error.stack || '';
    res.status(500).json({
      success: false,
      error: error.message || String(error),
      stack: stack
    });
  }
});

// Helper de leitura/escrita do banco de dados de briefings
function readBriefings() {
  try {
    if (!fs.existsSync(BRIEFINGS_FILE)) {
      return {};
    }
    const data = fs.readFileSync(BRIEFINGS_FILE, 'utf8');
    if (!data.trim()) {
      return {};
    }
    return JSON.parse(data);
  } catch (e) {
    console.error('[Briefings DB] Erro ao ler briefings.json:', e);
    return {};
  }
}

function writeBriefings(briefings) {
  try {
    fs.writeFileSync(BRIEFINGS_FILE, JSON.stringify(briefings, null, 2), 'utf8');
  } catch (e) {
    console.error('[Briefings DB] Erro ao salvar briefings.json:', e);
  }
}

// Helper de leitura/escrita do banco de dados de jobs dos briefings
function readBriefingJobs() {
  let retries = 5;
  while (retries > 0) {
    try {
      if (!fs.existsSync(BRIEFING_JOBS_FILE)) {
        return {};
      }
      const data = fs.readFileSync(BRIEFING_JOBS_FILE, 'utf8');
      if (!data.trim()) {
        return {};
      }
      const parsed = JSON.parse(data);
      console.log('[Jobs] Banco carregado');
      return parsed;
    } catch (e) {
      retries--;
      if (retries === 0) {
        console.error('[Briefing Jobs DB] Erro crítico persistente ao ler briefing_jobs.json:', e);
        throw e;
      }
      console.warn(`[Briefing Jobs DB] Falha temporária ao ler briefing_jobs.json (restam ${retries} tentativas). Erro: ${e.message}`);
      // Pequeno atraso síncrono de 50ms antes de tentar novamente
      const start = Date.now();
      while (Date.now() - start < 50) {}
    }
  }
  return {};
}

function writeBriefingJobs(jobs) {
  try {
    if (jobs && typeof jobs === 'object' && !Array.isArray(jobs)) {
      // Se for um job individual (possui id e status no primeiro nível)
      if (jobs.hasOwnProperty('id') && jobs.hasOwnProperty('status')) {
        console.error('[Jobs] Tentativa bloqueada de sobrescrever briefing_jobs.json com um job individual');
        return;
      }
    }
  } catch (err) {
    console.error('[Briefing Jobs DB] Erro de validação antes de salvar:', err);
    return;
  }

  const tempFile = BRIEFING_JOBS_FILE + '.tmp';
  let success = false;
  let retries = 5;

  while (retries > 0 && !success) {
    try {
      fs.writeFileSync(tempFile, JSON.stringify(jobs, null, 2), 'utf8');
      fs.renameSync(tempFile, BRIEFING_JOBS_FILE);
      success = true;
    } catch (e) {
      retries--;
      if (retries === 0) {
        console.error('[Briefing Jobs DB] Erro crítico persistente ao salvar briefing_jobs.json:', e);
      } else {
        console.warn(`[Briefing Jobs DB] Falha temporária ao salvar briefing_jobs.json (restam ${retries} tentativas). Erro: ${e.message}`);
        // Pequeno atraso síncrono de 50ms antes de tentar novamente
        const start = Date.now();
        while (Date.now() - start < 50) {}
      }
    }
  }
}

// Helper para obter a estrutura em Markdown de cada briefing (Stage 10)
function getStructureForModel(modelType) {
  switch (modelType) {
    case 'Briefing Comercial':
      return `* Diagnóstico
* Processo comercial
* Gargalos
* Objeções
* Oportunidades
* Plano de ação`;
    case 'Briefing Marketing':
      return `* Posicionamento
* Público
* Canais
* Estratégias
* Recomendações`;
    case 'Briefing Branding':
      return `* Marca
* Valores
* Diferenciais
* Tom de voz
* Posicionamento`;
    case 'Briefing Tráfego Pago':
    case 'Briefing Tráfego':
      return `* Funil
* Públicos
* Campanhas
* Conversões
* Plano inicial`;
    case 'Briefing Website':
      return `* Estrutura
* SEO
* Conversão
* Páginas
* Funcionalidades`;
    case 'Briefing Estratégico para Infoprodutos':
    case 'Briefing Estratégico para Infoprodutos \u2022 Infoproduto':
    case 'infoproduto':
      return `* Resumo Executivo
* Diagnóstico do Especialista
* Diagnóstico de Mercado
* Avatar Estratégico
* Mapa de Problemas e Soluções
* Oportunidades de Infoprodutos
* Estrutura de Oferta
* Estratégia de Conteúdo
* Estratégia de Funil
* Estratégia de Tráfego
* Estratégia de Lançamento
* Roadmap de Implementação
* Matriz de Prioridade
* Conclusão Estratégica`;
    default:
      return `* Resumo Executivo
* Recomendações`;
  }
}

// Helper de log detalhado
const addDetailedLog = (jobId, message, status = 'info', duration = null) => {
  const jobs = readBriefingJobs();
  if (jobs[jobId]) {
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    const newLog = {
      timestamp,
      message,
      status,
      duration: duration ? `${duration}s` : undefined
    };
    jobs[jobId].logs = jobs[jobId].logs || [];
    jobs[jobId].logs.push(newLog);
    writeBriefingJobs(jobs);
    console.log(`[Briefing Job ${jobId}] ${timestamp} [${status}] ${message} ${duration ? `(${duration}s)` : ''}`);
  }
};

const updateJobField = (jobId, updates) => {
  const jobs = readBriefingJobs();
  if (jobs[jobId]) {
    jobs[jobId] = { ...jobs[jobId], ...updates };
    writeBriefingJobs(jobs);
  }
};

function getStageFlags(stepId) {
  if (stepId === 'briefing_infoproduct') {
    return {
      running: 'briefingStrategicRunning',
      completed: 'briefingStrategicCompleted'
    };
  }
  if (stepId === 'briefing_traffic') {
    return {
      running: 'briefingTrafficRunning',
      completed: 'briefingTrafficCompleted'
    };
  }
  const camel = stepId.replace(/_([a-z])/g, (g) => g[1].toUpperCase());
  return {
    running: `${camel}Running`,
    completed: `${camel}Completed`
  };
}

function categorizeError(error) {
  if (!error) return 'other';
  const msg = String(error.message || error.details || error.stack || error).toLowerCase();
  const code = String(error.code || '').toLowerCase();
  const status = error.status;

  const isProvider = status === 503 ||
                     msg.includes('503') ||
                     msg.includes('unavailable') ||
                     msg.includes('high demand') ||
                     msg.includes('high_demand') ||
                     msg.includes('model_overloaded') ||
                     msg.includes('service_unavailable') ||
                     msg.includes('model is currently experiencing high demand') ||
                     code.includes('unavailable');

  if (isProvider) {
    return 'provider';
  }

  const isQuota = status === 429 ||
                  msg.includes('429') ||
                  msg.includes('resource_exhausted') ||
                  msg.includes('rate_limit') ||
                  msg.includes('quota_exceeded') ||
                  msg.includes('daily_quota_exceeded') ||
                  msg.includes('generate_content_free_tier_requests') ||
                  msg.includes('perday') ||
                  msg.includes('per_day');

  if (isQuota) {
    return 'quota';
  }

  const isConnection = msg.includes('fetch failed') ||
                       msg.includes('network timeout') ||
                       msg.includes('socket hang up') ||
                       msg.includes('econnreset') ||
                       msg.includes('enotfound') ||
                       msg.includes('etimedout') ||
                       msg.includes('econnrefused') ||
                       msg.includes('network error') ||
                       msg.includes('connection reset') ||
                       msg.includes('dns lookup') ||
                       msg.includes('tls') ||
                       msg.includes('abort') ||
                       code.includes('econnreset') ||
                       code.includes('econnrefused') ||
                       code.includes('etimedout') ||
                       code.includes('enotfound');

  if (isConnection) {
    return 'connection';
  }

  return 'other';
}

function recoverOrphanLocks(job) {
  let changed = false;
  const now = Date.now();
  const timeoutMs = 30 * 60 * 1000; // 30 minutes

  if (job.processingLock === true) {
    const lockTime = job.processingLockTimestamp ? new Date(job.processingLockTimestamp).getTime() : 0;
    const lastUpdate = job.lastUpdated ? new Date(job.lastUpdated).getTime() : 0;
    const timeSinceLock = now - lockTime;
    const timeSinceUpdate = now - lastUpdate;
    if ((lockTime > 0 && timeSinceLock > timeoutMs) || (lastUpdate > 0 && timeSinceUpdate > timeoutMs)) {
      job.processingLock = false;
      changed = true;
    }
  }

  if (job.stageLocks) {
    Object.keys(job.stageLocks).forEach(stage => {
      const lock = job.stageLocks[stage];
      if (lock && lock.running === true) {
        const startTime = lock.startedAt ? new Date(lock.startedAt).getTime() : 0;
        if (startTime > 0 && now - startTime > timeoutMs) {
          lock.running = false;
          changed = true;
        }
      }
    });
  }

  const briefingRunningFlags = [
    'briefingCommercialRunning',
    'briefingTrafficRunning',
    'briefingStrategicRunning',
    'briefingCRMRunning',
    'briefingCopyRunning',
    'briefingMarketingRunning',
    'briefingBrandingRunning',
    'briefingWebsiteRunning',
    'briefingDossierRunning'
  ];
  briefingRunningFlags.forEach(flag => {
    if (job[flag] === true) {
      const lastUpdate = job.lastUpdated ? new Date(job.lastUpdated).getTime() : 0;
      if (lastUpdate > 0 && now - lastUpdate > timeoutMs) {
        job[flag] = false;
        changed = true;
      }
    }
  });

  return changed;
}

function checkAndReleaseOrphanLocks(jobId) {
  try {
    const jobs = readBriefingJobs();
    const job = jobs[jobId];
    if (!job) return;

    const changed = recoverOrphanLocks(job);
    if (changed) {
      const msg = '[Lock Recovery] Lock órfão detectado e liberado.';
      console.log(`[Briefing Job ${jobId}] ${msg}`);
      job.logs = job.logs || [];
      job.logs.push({
        timestamp: new Date().toLocaleTimeString('pt-BR'),
        message: msg,
        status: 'info'
      });
      writeBriefingJobs(jobs);
    }
  } catch (err) {
    console.error(`[Lock Recovery] Erro ao verificar locks órfãos para o job ${jobId}:`, err);
  }
}

function checkAndReleaseOrphanLocksForAll() {
  try {
    const jobs = readBriefingJobs();
    let changed = false;

    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      if (job !== null && typeof job === 'object' && job.hasOwnProperty('id') && job.hasOwnProperty('status')) {
        const didRecover = recoverOrphanLocks(job);
        if (didRecover) {
          changed = true;
          const msg = '[Lock Recovery] Lock órfão detectado e liberado.';
          console.log(`[Briefing Job ${jobId}] ${msg}`);
          job.logs = job.logs || [];
          job.logs.push({
            timestamp: new Date().toLocaleTimeString('pt-BR'),
            message: msg,
            status: 'info'
          });
        }
      }
    });

    if (changed) {
      writeBriefingJobs(jobs);
    }
  } catch (err) {
    console.error('[Lock Recovery] Erro ao verificar locks órfãos para todos os jobs:', err);
  }
}

function isDailyQuotaErrorContent(str) {
  if (!str) return false;
  const s = String(str);
  return s.includes('DAILY_QUOTA_EXCEEDED') ||
         s.includes('GenerateRequestsPerDayPerProjectPerModel-FreeTier') ||
         s.includes('generate_content_free_tier_requests') ||
         s.toUpperCase().includes('DAILY_QUOTA') ||
         s.toUpperCase().includes('PERDAY') ||
         s.toUpperCase().includes('PER_DAY');
}

function parseRetryDelay(errJson) {
  let retrySeconds = 60;
  let foundRetry = false;
  try {
    if (errJson && errJson.error && errJson.error.details) {
      const retryInfo = errJson.error.details.find(d => d.retryDelay || (d['@type'] && d['@type'].includes('RetryInfo')));
      if (retryInfo) {
        let delayStr = '';
        if (typeof retryInfo.retryDelay === 'string') {
          delayStr = retryInfo.retryDelay;
        } else if (retryInfo.retryDelay && typeof retryInfo.retryDelay.seconds === 'string') {
          delayStr = retryInfo.retryDelay.seconds + 's';
        } else if (retryInfo.retryDelay && typeof retryInfo.retryDelay.seconds === 'number') {
          delayStr = retryInfo.retryDelay.seconds + 's';
        }
        
        if (delayStr) {
          const secondsMatch = delayStr.match(/([\d.]+)\s*s/);
          if (secondsMatch) {
            const parsedSecs = Math.ceil(parseFloat(secondsMatch[1]));
            if (parsedSecs > 0) {
              retrySeconds = parsedSecs;
              foundRetry = true;
            }
          }
        }
      }
    }
  } catch (e) {
    console.error('[Gemini Parser] Erro ao extrair retrySeconds:', e);
  }

  if (foundRetry) {
    console.log(`[Gemini] RetryInfo encontrado: ${retrySeconds} segundos`);
  } else {
    console.log('[Gemini] RetryInfo ausente. Utilizando fallback de 60 segundos.');
    retrySeconds = 60;
  }
  return { retrySeconds, foundRetry };
}

function getDailyQuotaCooldown(error) {
  if (error && typeof error.cooldownMs === 'number' && error.cooldownMs > 0) {
    console.log('[Gemini] Horário de reset informado pela API');
    return error.cooldownMs;
  }
  
  let parsedSecs = 0;
  let found = false;
  try {
    const errText = error.message || String(error);
    const detailText = error.stack || String(error);
    
    const match = errText.match(/"retryDelay"\s*:\s*"([\d.]+)s"/) || detailText.match(/"retryDelay"\s*:\s*"([\d.]+)s"/);
    if (match) {
      parsedSecs = Math.ceil(parseFloat(match[1]));
      if (parsedSecs > 0) {
        found = true;
      }
    }
  } catch (e) {}

  if (found) {
    console.log('[Gemini] Horário de reset informado pela API');
    return parsedSecs * 1000;
  } else {
    console.log('[Gemini] Horário de reset não informado. Utilizando cooldown padrão.');
    const cooldownEnv = parseInt(process.env.DAILY_QUOTA_COOLDOWN_MS || String(24 * 60 * 60 * 1000), 10);
    return cooldownEnv;
  }
}

function isNetworkError(err) {
  if (!err) return false;
  const msg = String(err.message || err.details || err.stack || err).toLowerCase();
  const code = String(err.code || '').toLowerCase();
  return msg.includes('fetch failed') ||
         msg.includes('econnreset') ||
         msg.includes('econnrefused') ||
         msg.includes('etimedout') ||
         msg.includes('socket hang up') ||
         msg.includes('network error') ||
         msg.includes('connection reset') ||
         msg.includes('dns lookup') ||
         msg.includes('tls') ||
         msg.includes('unavailable') ||
         code.includes('econnreset') ||
         code.includes('econnrefused') ||
         code.includes('etimedout') ||
         code.includes('enotfound');
}

async function geminiFetch(url, body, operationType = 'Operação Geral', jobId = null, maxRetries = 4, delays = [5000, 15000, 30000, 60000, 120000]) {
  const promptText = (body.contents && body.contents[0] && body.contents[0].parts && body.contents[0].parts[0] && body.contents[0].parts[0].text) || '';
  const chars = promptText.length;
  const estimatedTokens = Math.ceil(chars / 4);
  console.log(`\n[Gemini] Chars enviados: ${chars}`);
  console.log(`[Gemini] Tokens estimados: ${estimatedTokens}`);
  console.log(`[Gemini] Tipo de operation: ${operationType}\n`);

  if (jobId) {
    try {
      const jobs = readBriefingJobs();
      if (jobs[jobId]) {
        jobs[jobId].estimatedTokens = (jobs[jobId].estimatedTokens || 0) + estimatedTokens;
        jobs[jobId].geminiCalls = (jobs[jobId].geminiCalls || 0) + 1;
        writeBriefingJobs(jobs);
      }
    } catch (e) {
      console.error('[Gemini Metrics] Erro ao salvar métricas de chamada:', e);
    }
  }

  // Acquire Semaphore before executing request
  await geminiSemaphore.acquire();

  try {
    for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 180000); // 180s timeout
      
      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller.signal
        });
        
        clearTimeout(timeoutId);
        
        if (response.ok) {
          return await response.json();
        }
        
        const status = response.status;
        let errText = '';
        try { errText = await response.text(); } catch (e) {}
        
        console.warn(`[Gemini API Call] Falha (Tentativa ${attempt}/${maxRetries + 1}). Status: ${status}. Detalhes: ${errText}`);
        
        const isRateLimit = status === 429 || errText.includes('RESOURCE_EXHAUSTED') || errText.includes('RATE_LIMIT') || errText.includes('QUOTA_EXCEEDED') || isDailyQuotaErrorContent(errText);
        
        if (isRateLimit) {
          const rateLimitMode = process.env.GEMINI_RATE_LIMIT_MODE === 'true';
          if (rateLimitMode) {
            let quotaMetric = 'N/A';
            let quotaId = 'N/A';
            let retryDelayText = 'N/A';
            let retrySeconds = 60; // Fallback default
            let foundRetry = false;
            let errJson = null;

            try {
              errJson = JSON.parse(errText);
              if (errJson.error && errJson.error.details) {
                const quotaFailure = errJson.error.details.find(d => d['@type'] && d['@type'].includes('QuotaFailure'));
                if (quotaFailure && quotaFailure.violations && quotaFailure.violations[0]) {
                  quotaMetric = quotaFailure.violations[0].quotaMetric || 'N/A';
                  quotaId = quotaFailure.violations[0].quotaId || 'N/A';
                } else {
                  const errorInfo = errJson.error.details.find(d => d['@type'] && d['@type'].includes('ErrorInfo'));
                  if (errorInfo && errorInfo.metadata) {
                    quotaMetric = errorInfo.metadata.quota_metric || errorInfo.metadata.quota_limit || 'N/A';
                    quotaId = errorInfo.metadata.quota_limit || 'N/A';
                  }
                }
              }
            } catch (e) {}

            const parsed = parseRetryDelay(errJson);
            retrySeconds = parsed.retrySeconds;
            foundRetry = parsed.foundRetry;
            retryDelayText = foundRetry ? `${retrySeconds}s` : 'N/A';

            const isDailyQuota = isDailyQuotaErrorContent(errText) || isDailyQuotaErrorContent(quotaMetric) || isDailyQuotaErrorContent(quotaId);
            const blockType = isDailyQuota ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

            console.log('[Gemini] Quota atingida');
            if (foundRetry) {
              console.log(`[Gemini] Tempo informado pela API: ${retrySeconds}s`);
            } else {
              console.log('[Gemini] Tempo informado pela API: N/A');
            }

            if (isDailyQuota) {
              const errObj = new Error(`Gemini Daily Quota Exceeded (DAILY_QUOTA_EXCEEDED). Metric: ${quotaMetric}`);
              errObj.status = 429;
              errObj.blockType = 'DAILY_QUOTA_EXCEEDED';
              errObj.quotaMetric = quotaMetric;
              errObj.quotaId = quotaId;
              errObj.retryDelayText = retryDelayText;
              errObj.cooldownMs = foundRetry ? (retrySeconds * 1000) : null;
              throw errObj;
            }

            let waitTime = retrySeconds;
            if (attempt === 2) {
              waitTime = retrySeconds + 30;
            } else if (attempt === 3) {
              waitTime = retrySeconds + 60;
            }

            console.log('[Gemini] Aguardando nova tentativa');
            console.log(`[Gemini] Retentativa ${attempt}/${maxRetries}`);

            if (attempt <= maxRetries) {
              if (jobId) {
                // Increment retry counter
                try {
                  const jobs = readBriefingJobs();
                  if (jobs[jobId]) {
                    jobs[jobId].retriesCount = (jobs[jobId].retriesCount || 0) + 1;
                    writeBriefingJobs(jobs);
                  }
                } catch (e) {}

                addDetailedLog(jobId, `[Gemini] Quota atingida. Tempo informado pela API: ${retrySeconds}s. Aguardando ${waitTime}s para retentativa ${attempt}/${maxRetries}...`, 'warning');
                
                for (let s = waitTime; s > 0; s--) {
                  const jobs = readBriefingJobs();
                  if (!jobs[jobId]) break;
                  
                  const minutes = Math.floor(s / 60);
                  const seconds = s % 60;
                  const formatTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
                  
                  jobs[jobId].quotaWait = {
                    waiting: true,
                    secondsRemaining: s,
                    nextAttemptTime: formatTime,
                    attempt: attempt
                  };
                  writeBriefingJobs(jobs);
                  await new Promise(resolve => setTimeout(resolve, 1000));
                }
                
                const jobs = readBriefingJobs();
                if (jobs[jobId]) {
                  delete jobs[jobId].quotaWait;
                  // Track recovered failure under retry
                  jobs[jobId].recoveredFailuresCount = (jobs[jobId].recoveredFailuresCount || 0) + 1;
                  writeBriefingJobs(jobs);
                }
              } else {
                await new Promise(resolve => setTimeout(resolve, waitTime * 1000));
              }
              continue;
            } else {
              const errObj = new Error(`Erro na API do Gemini (${status}): ${errText}`);
              errObj.status = status;
              errObj.blockType = 'RATE_LIMIT';
              errObj.quotaMetric = quotaMetric;
              errObj.quotaId = quotaId;
              throw errObj;
            }
          } else {
            const errObj = new Error(`Erro na API do Gemini (429 - Rate Limit Exceeded).`);
            errObj.status = 429;
            throw errObj;
          }
        }
        
        const errObj = new Error(`Erro na API do Gemini (${status}): ${errText}`);
        errObj.status = status;
        throw errObj;
        
      } catch (err) {
        clearTimeout(timeoutId);
        if (err.blockType) {
          throw err;
        }
        
        // Handle Abort / Timeout errors as retryable network issues
        const isAbort = err.name === 'AbortError';
        const isNetErr = isNetworkError(err) || isAbort || (err.status && [408, 500, 502, 503, 504].includes(err.status));
        
        if (isNetErr) {
          if (attempt === maxRetries + 1) {
            const errObj = new Error(isAbort ? `Timeout da API do Gemini (Limite de 180 segundos excedido).` : `Erro de rede/servidor na API do Gemini: ${err.message || String(err)}`);
            errObj.status = err.status || 500;
            throw errObj;
          }
          
          if (jobId) {
            try {
              const jobs = readBriefingJobs();
              if (jobs[jobId]) {
                jobs[jobId].retriesCount = (jobs[jobId].retriesCount || 0) + 1;
                writeBriefingJobs(jobs);
              }
            } catch (e) {}
          }
          
          const backoffDelay = delays[attempt - 1] || 5000;
          console.warn(`[Gemini] Erro temporário/rede detectado (Tentativa ${attempt}/${maxRetries + 1}). Retentando em ${backoffDelay/1000}s... Erro: ${err.message || String(err)}`);
          if (jobId) {
            addDetailedLog(jobId, `[Gemini] Erro temporário/rede detectado (Tentativa ${attempt}/${maxRetries + 1}). Retentando em ${backoffDelay/1000}s... Erro: ${err.message || String(err)}`, 'warning');
          }
          
          await new Promise(resolve => setTimeout(resolve, backoffDelay));
          
          if (jobId) {
            try {
              const jobs = readBriefingJobs();
              if (jobs[jobId]) {
                jobs[jobId].recoveredFailuresCount = (jobs[jobId].recoveredFailuresCount || 0) + 1;
                writeBriefingJobs(jobs);
              }
            } catch (e) {}
          }
          continue;
        }
        
        const isRateLimitErr = err.status === 429 || err.message.includes('RESOURCE_EXHAUSTED') || err.message.includes('RATE_LIMIT') || err.message.includes('QUOTA_EXCEEDED') || err.message.includes('429') || isDailyQuotaErrorContent(err.message);
        if (isRateLimitErr) {
          const rateLimitMode = process.env.GEMINI_RATE_LIMIT_MODE === 'true';
          if (rateLimitMode) {
            let quotaMetric = 'N/A';
            let quotaId = 'N/A';
            let retryDelayText = 'N/A';
            let retrySeconds = 60;
            let foundRetry = false;
            
            const errMsgText = err.message || String(err);
            const isDailyQuota = isDailyQuotaErrorContent(errMsgText);
            const blockType = isDailyQuota ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

            const parsed = parseRetryDelay(null);
            retrySeconds = parsed.retrySeconds;
            foundRetry = parsed.foundRetry;

            console.log('[Gemini] Quota atingida');
            if (foundRetry) {
              console.log(`[Gemini] Tempo informado pela API: ${retrySeconds}s`);
            } else {
              console.log('[Gemini] Tempo informado pela API: N/A');
            }

            if (isDailyQuota) {
              const errObj = new Error(`Gemini Daily Quota Exceeded (DAILY_QUOTA_EXCEEDED).`);
              errObj.status = 429;
              errObj.blockType = 'DAILY_QUOTA_EXCEEDED';
              errObj.quotaMetric = quotaMetric;
              errObj.quotaId = quotaId;
              errObj.retryDelayText = 'N/A';
              errObj.cooldownMs = foundRetry ? (retrySeconds * 1000) : null;
              throw errObj;
            }

            let waitTime = retrySeconds;
            if (attempt === 2) {
              waitTime = retrySeconds + 30;
            } else if (attempt === 3) {
              waitTime = retrySeconds + 60;
            }
            
            console.log('[Gemini] Aguardando nova tentativa');
            console.log(`[Gemini] Retentativa ${attempt}/${maxRetries}`);
            
            if (attempt <= maxRetries) {
              if (jobId) {
                try {
                  const jobs = readBriefingJobs();
                  if (jobs[jobId]) {
                    jobs[jobId].retriesCount = (jobs[jobId].retriesCount || 0) + 1;
                    writeBriefingJobs(jobs);
                  }
                } catch (e) {}

                addDetailedLog(jobId, `[Gemini] Quota atingida. Aguardando ${waitTime}s para retentativa ${attempt}/${maxRetries}...`, 'warning');
                
                for (let s = waitTime; s > 0; s--) {
                  const jobs = readBriefingJobs();
                  if (!jobs[jobId]) break;
                  
                  const minutes = Math.floor(s / 60);
                  const seconds = s % 60;
                  const formatTime = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
                  
                  jobs[jobId].quotaWait = {
                    waiting: true,
                    secondsRemaining: s,
                    nextAttemptTime: formatTime,
                    attempt: attempt
                  };
                  writeBriefingJobs(jobs);
                  await new Promise(resolve => setTimeout(resolve, 1000));
                }
                
                const jobs = readBriefingJobs();
                if (jobs[jobId]) {
                  delete jobs[jobId].quotaWait;
                  jobs[jobId].recoveredFailuresCount = (jobs[jobId].recoveredFailuresCount || 0) + 1;
                  writeBriefingJobs(jobs);
                }
              } else {
                await new Promise(resolve => setTimeout(resolve, waitTime * 1000));
              }
              continue;
            }
          }
        }
        
        throw err;
      }
    }
  } finally {
    // Release Semaphore after executing request
    geminiSemaphore.release();
  }
}

async function getCompressedMasterAnalysis(ma, apiKey, jobId = null) {
  const maString = JSON.stringify(ma, null, 2);
  if (maString.length <= 20000) {
    return ma;
  }
  
  console.log(`[Gemini] Ficha Técnica excede 20.000 caracteres (${maString.length} chars). Iniciando compressão automática...`);
  
  const promptText = `Você é um consultor estratégico especialista em compactação de inteligência de negócios.
A Ficha Técnica do Negócio a seguir excede o limite de tamanho. Compacte e resuma as informações de cada campo para que o JSON final seja menor que 18.000 caracteres, mantendo todos os pontos críticos (empresa, objetivos principais, principais desafios, produtos/serviços e público-alvo) e sintetizando descrições longas.

Ficha Técnica Original:
${maString}

Retorne um JSON válido contendo exatamente a mesma estrutura de chaves:
{
  "empresa": "...",
  "segmento": "...",
  "objetivos": "...",
  "produtos": [...],
  "servicos": [...],
  "publico_alvo": "...",
  "desafios": [...],
  "oportunidades": [...],
  "metas": [...],
  "concorrencia": [...],
  "canais": [...]
}`;
  
  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}?key=${apiKey}`;
  try {
    const result = await geminiFetch(geminiUrl, {
      contents: [{ parts: [{ text: promptText }] }],
      generationConfig: { responseMimeType: 'application/json' }
    }, 'Compressão Ficha Técnica', jobId);
    
    const rawContent = result.candidates[0].content.parts[0].text.trim();
    const compressedMa = JSON.parse(rawContent);
    const compressedString = JSON.stringify(compressedMa, null, 2);
    console.log(`[Gemini] Ficha Técnica compactada com sucesso para ${compressedString.length} caracteres.`);
    return compressedMa;
  } catch (err) {
    console.error('[Gemini] Falha ao comprimir Ficha Técnica via API. Aplicando truncamento local de segurança...', err);
    const fallbackMa = { ...ma };
    if (Array.isArray(fallbackMa.produtos)) fallbackMa.produtos = fallbackMa.produtos.slice(0, 10);
    if (Array.isArray(fallbackMa.servicos)) fallbackMa.servicos = fallbackMa.servicos.slice(0, 10);
    if (Array.isArray(fallbackMa.desafios)) fallbackMa.desafios = fallbackMa.desafios.slice(0, 10);
    if (Array.isArray(fallbackMa.oportunidades)) fallbackMa.oportunidades = fallbackMa.oportunidades.slice(0, 10);
    if (Array.isArray(fallbackMa.metas)) fallbackMa.metas = fallbackMa.metas.slice(0, 10);
    if (Array.isArray(fallbackMa.concorrencia)) fallbackMa.concorrencia = fallbackMa.concorrencia.slice(0, 5);
    if (Array.isArray(fallbackMa.canais)) fallbackMa.canais = fallbackMa.canais.slice(0, 5);
    
    if (typeof fallbackMa.objetivos === 'string' && fallbackMa.objetivos.length > 2000) {
      fallbackMa.objetivos = fallbackMa.objetivos.substring(0, 2000) + '... (truncado)';
    }
    if (typeof fallbackMa.publico_alvo === 'string' && fallbackMa.publico_alvo.length > 2000) {
      fallbackMa.publico_alvo = fallbackMa.publico_alvo.substring(0, 2000) + '... (truncado)';
    }
    return fallbackMa;
  }
}

// Dividir o texto extraído em blocos inteligentes
function splitTextIntoChunks(text, maxChars = 12000) {
  const paragraphs = text.split(/\r?\n/);
  const chunks = [];
  let currentChunk = '';

  for (const para of paragraphs) {
    if ((currentChunk + '\n' + para).length > maxChars) {
      if (currentChunk.trim().length > 0) {
        chunks.push(currentChunk.trim());
        currentChunk = '';
      }
      
      if (para.length > maxChars) {
        let remaining = para;
        while (remaining.length > maxChars) {
          let splitIndex = remaining.lastIndexOf('. ', maxChars);
          if (splitIndex === -1 || splitIndex < maxChars / 2) {
            splitIndex = remaining.lastIndexOf(' ', maxChars);
          }
          if (splitIndex === -1 || splitIndex < maxChars / 2) {
            splitIndex = maxChars;
          }
          chunks.push(remaining.substring(0, splitIndex).trim());
          remaining = remaining.substring(splitIndex).trim();
        }
        currentChunk = remaining;
      } else {
        currentChunk = para;
      }
    } else {
      currentChunk = currentChunk ? currentChunk + '\n' + para : para;
    }
  }
  
  if (currentChunk.trim().length > 0) {
    chunks.push(currentChunk.trim());
  }
  
  return chunks;
}

// Retry automático com backoff progressivo (5s, 15s, 30s)
async function retryWithBackoff(fn, jobId, chunkNum, maxRetries = 3, delays = [5000, 15000, 30000]) {
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      if (attempt === maxRetries) {
        throw err;
      }
      const delay = delays[attempt] || 5000;
      const warningMsg = `[Aviso] Falha no Chunk ${chunkNum} (Tentativa ${attempt + 1}/${maxRetries + 1}). Retentando em ${delay / 1000}s... Erro: ${err.message || String(err)}`;
      addDetailedLog(jobId, warningMsg, 'warning');
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

// Controle de concorrência para processamento paralelo limitado
async function mapLimit(items, limit, fn) {
  const results = [];
  const executing = new Set();
  for (const item of items) {
    const p = Promise.resolve().then(() => fn(item));
    results.push(p);
    executing.add(p);
    const clean = () => executing.delete(p);
    p.then(clean, clean);
    if (executing.size >= limit) {
      await Promise.race(executing);
    }
  }
  return Promise.all(results);
}

// Validar API do Gemini antes de iniciar briefings (Stage 8)
async function validateGeminiAPI(jobId, apiKey) {
  console.log('[Gemini] Conexão iniciada');
  addDetailedLog(jobId, '[Gemini] Conexão iniciada', 'info');

  if (!apiKey) {
    throw new Error('Chave GEMINI_API_KEY ausente ou vazia no arquivo .env.');
  }

  // Obter detalhes do modelo para verificar autenticação
  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}?key=${apiKey}`;
  
  const response = await fetch(geminiUrl, {
    method: 'GET',
    headers: { 'Content-Type': 'application/json' }
  });

  if (!response.ok) {
    const errText = await response.text();
    let friendlyError = errText;
    if (response.status === 400) friendlyError = 'Chave da API do Gemini inválida ou parâmetro incorreto.';
    if (response.status === 403) friendlyError = 'Chave da API do Gemini sem autorização (403 Forbidden).';
    if (response.status === 429) {
      friendlyError = 'Limite de requisições excedido (Rate Limit) no Gemini.';
      
      let quotaMetric = 'N/A';
      let quotaId = 'N/A';
      let retryDelayText = 'N/A';

      try {
        const errJson = JSON.parse(errText);
        if (errJson.error && errJson.error.details) {
          const quotaFailure = errJson.error.details.find(d => d['@type'] && d['@type'].includes('QuotaFailure'));
          if (quotaFailure && quotaFailure.violations && quotaFailure.violations[0]) {
            quotaMetric = quotaFailure.violations[0].quotaMetric || 'N/A';
            quotaId = quotaFailure.violations[0].quotaId || 'N/A';
          }
          const retryInfo = errJson.error.details.find(d => d.retryDelay || (d['@type'] && d['@type'].includes('RetryInfo')));
          if (retryInfo && retryInfo.retryDelay) {
            retryDelayText = retryInfo.retryDelay;
          }
        }
      } catch (e) {}

      const isDailyQuota = errText.includes('PerDay') || errText.includes('per_day') || quotaMetric.includes('per_day') || quotaMetric.includes('PerDay') || quotaId.includes('PerDay') || quotaId.includes('per_day');
      const blockType = isDailyQuota ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

      console.log('[Gemini]');
      console.log('Tipo de bloqueio detectado:');
      console.log(blockType);

      const errObj = new Error(`Erro na API do Gemini (429 - Rate Limit Exceeded).`);
      errObj.status = 429;
      errObj.blockType = blockType;
      errObj.quotaMetric = quotaMetric;
      errObj.quotaId = quotaId;
      errObj.retryDelayText = retryDelayText;
      throw errObj;
    }
    throw new Error(`[Gemini API Status ${response.status}] ${friendlyError}`);
  }

  const modelInfo = await response.json();
  if (!modelInfo.name) {
    throw new Error('Retorno inválido da API do Gemini ao obter modelo.');
  }

  console.log('[Gemini] Autenticação validada');
  addDetailedLog(jobId, '[Gemini] Autenticação validada', 'success');

  console.log('[Gemini] Modelo disponível');
  addDetailedLog(jobId, '[Gemini] Modelo disponível', 'success');
}

// Helper de requisição ao Gemini para gerar briefing único
async function generateSingleBriefingText(jobId, masterAnalysis, modelType, apiKey) {
  const structure = getStructureForModel(modelType);
  const promptText = `Você é um consultor estratégico de negócios de alto nível da alta gestão corporativa.
Escreva um briefing corporativo profissional extremamente detalhado, aprofundado e completo do tipo "${modelType}" baseado estritamente na seguinte Ficha Técnica estruturada da empresa.

Ficha Técnica do Negócio (JSON):
${JSON.stringify(masterAnalysis, null, 2)}

Seu texto deve possuir tom de voz de alta consultoria executiva. Evite clichês e respostas genéricas, aprofundando-se nos problemas reais, propostas de valor, objetivos, dores e oportunidades fornecidos na Ficha Técnica.

REGRAS DE QUALIDADE OBRIGATÓRIAS:
- PROFUNDIDADE ANALÍTICA: Cada seção deve ser rica em detalhes, com análises aprofundadas do cenário e explicações robustas. Evite respostas curtas, superficiais ou de apenas um parágrafo.
- PLANO DE AÇÃO PRÁTICO: Ações, recomendações e estratégias propostas devem ser concretas, viáveis de implementar e orientadas a resultados tangíveis.
- PERSONALIZAÇÃO TOTAL: Foque estritamente no segmento de atuação, ICP/público-alvo, produtos e desafios reais listados na Ficha Técnica. Não crie soluções genéricas aplicáveis a qualquer negócio.

Você DEVE estruturar o briefing rigorosamente seguindo as seguintes seções em Markdown (cabeçalhos de nível 2 "##" ou nível 3 "###"):

${structure}

Escreva tudo em português do Brasil com alto nível profissional.`;

  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  console.log('[Backend] Chamando Gemini');
  console.log('[Backend] Conexão iniciada');
  addDetailedLog(jobId, `Conectando ao Gemini para ${modelType}...`, 'info');
  console.log('[Backend] Requisição enviada');
  const reqStart = Date.now();

  const data = await geminiFetch(geminiUrl, { contents: [{ parts: [{ text: promptText }] }] }, modelType, jobId);

  const reqDuration = ((Date.now() - reqStart) / 1000).toFixed(1);

  if (!data || !data.candidates || !data.candidates[0] || !data.candidates[0].content || !data.candidates[0].content.parts || !data.candidates[0].content.parts[0]) {
    throw new Error('Resposta inválida do Gemini (Formato JSON inesperado ou vazio).');
  }

  console.log('[Backend] Resposta Gemini recebida');
  console.log('[Backend] Resposta recebida');
  addDetailedLog(jobId, `Resposta recebida do Gemini para ${modelType}`, 'success', reqDuration);

  return data.candidates[0].content.parts[0].text;
}

// Helper de requisição ao Gemini para gerar Dossiê Completo
async function generateDossierText(jobId, masterAnalysis, apiKey) {
  const promptText = `Você é um consultor estratégico e executivo de negócios associado à principal consultoria global.
Gere um Dossiê Consultivo Completo extremamente robusto, detalhado, completo e formal com base na seguinte Ficha Técnica da empresa:

Ficha Técnica do Negócio (JSON):
${JSON.stringify(masterAnalysis, null, 2)}

O documento deve ser longo, profundo, estruturado em linguagem corporativa avançada e conter exatamente as seguintes 10 seções estruturadas com cabeçalhos Markdown:

1. ## Resumo Executivo (Visão geral de alto nível sobre a empresa)
2. ## Diagnóstico Geral (Contexto atual da empresa e análise das dores principais)
3. ## Briefing Comercial (Detalhamento do Modelo Comercial Atual, Produtos e Serviços, Processo de Vendas, Principais Gargalos, Objeções Identificadas, Oportunidades Comerciais, Recomendações Estratégicas e Plano de Ação)
4. ## Briefing Marketing (Detalhamento do Posicionamento, Público-Alvo/ICP, Objetivos de Marketing, Canais Utilizados, Desafios, Oportunidades, Recomendações Estratégicas e Plano de Crescimento)
5. ## Briefing Branding (Detalhamento do Resumo da Marca, Missão, Valores, Posicionamento, Diferenciais, Tom de Voz, Percepção Atual, Pontos de Fortalecimento e Recomendações)
6. ## Briefing Tráfego Pago (Detalhamento de Objetivos, Públicos de Anúncio, Ofertas de Entrada, Funil Atual, Canais de Aquisição, Oportunidades de Escala, Riscos, Plano Inicial de Campanhas e Recomendações)
7. ## Briefing Website (Detalhamento de Objetivos do Site, Perfil do Público Visitante, Estrutura Recomendada, Páginas Necessárias, Funcionalidades Recomendadas, Estratégia SEO, Conversão, Captação de Leads e Recomendações)
8. ## Plano de Ação Integrado (Intersecção das áreas comercial, marketing e produto)
9. ## Próximos Passos (Ações imediatas a serem tomadas)
10. ## Cronograma Inicial de Execução (Fases recomendadas e metas)

REGRAS DE QUALIDADE OBRIGATÓRIAS:
- PROFUNDIDADE ANALÍTICA: Cada seção deve ser rica em detalhes, com análises aprofundadas do cenário e explicações robustas. Evite respostas curtas, superficiais ou de apenas um parágrafo.
- PLANO DE AÇÃO PRÁTICO: Ações, recomendações e estratégias propostas devem ser concretas, viáveis de implementar e orientadas a resultados tangíveis.
- PERSONALIZAÇÃO TOTAL: Foque estritamente no segmento de atuação, ICP/público-alvo, produtos e desafios reais listados na Ficha Técnica. Não crie soluções genéricas aplicáveis a qualquer negócio.

Escreva tudo em português do Brasil, utilizando uma structure altamente profissional e detalhada.`;

  const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${apiKey}`;

  console.log('[Backend] Chamando Gemini');
  console.log('[Backend] Conexão iniciada');
  addDetailedLog(jobId, 'Conectando ao Gemini para Dossiê Completo...', 'info');
  addDetailedLog(jobId, 'Requisição enviada ao Gemini para Dossiê...', 'info');
  console.log('[Backend] Requisição enviada');
  const reqStart = Date.now();

  const data = await geminiFetch(geminiUrl, { contents: [{ parts: [{ text: promptText }] }] }, 'Dossiê Completo', jobId);

  const reqDuration = ((Date.now() - reqStart) / 1000).toFixed(1);

  if (!data || !data.candidates || !data.candidates[0] || !data.candidates[0].content || !data.candidates[0].content.parts || !data.candidates[0].content.parts[0]) {
    throw new Error('Resposta inválida do Gemini (Formato JSON inesperado ou vazio).');
  }

  console.log('[Backend] Resposta Gemini recebida');
  console.log('[Backend] Resposta recebida');
  addDetailedLog(jobId, 'Resposta recebida do Gemini para Dossiê...', 'success', reqDuration);

  return data.candidates[0].content.parts[0].text;
}

function isRateLimitError(err) {
  if (!err) return false;
  const status = err.status;
  const msg = err.message || String(err);
  return status === 429 || 
         msg.toUpperCase().includes('429') || 
         msg.toUpperCase().includes('RESOURCE_EXHAUSTED') || 
         msg.toUpperCase().includes('RATE_LIMIT') || 
         msg.toUpperCase().includes('QUOTA_EXCEEDED') || 
         isDailyQuotaErrorContent(msg);
}

function isDailyQuotaError(err) {
  if (!err) return false;
  if (err.blockType === 'DAILY_QUOTA_EXCEEDED') return true;
  const msg = err.message || String(err);
  const detail = err.stack || String(err);
  const metric = err.quotaMetric || '';
  const qId = err.quotaId || '';
  return isDailyQuotaErrorContent(msg) ||
         isDailyQuotaErrorContent(detail) ||
         isDailyQuotaErrorContent(metric) ||
         isDailyQuotaErrorContent(qId);
}

function handleStageError(jobId, stageName, error, workerStart = Date.now()) {
  console.error(`[Briefing Worker] Erro no estágio '${stageName}' do job ${jobId}:`, error);

  const jobs = readBriefingJobs();
  const currentJob = jobs[jobId];
  if (!currentJob) return;

  // Release locks of current stage on error
  if (currentJob.stageLocks && currentJob.stageLocks[stageName]) {
    currentJob.stageLocks[stageName].running = false;
  }
  const flags = getStageFlags(stageName);
  if (flags && flags.running && currentJob[flags.running] === true) {
    currentJob[flags.running] = false;
  }

  let friendlyError = error.message || 'Falha inesperada no processamento.';
  let errorCode = 'HTTP 500';

  if (friendlyError.includes('401') || friendlyError.includes('403') || friendlyError.includes('Invalid API Key') || friendlyError.includes('Chave da API')) {
    errorCode = 'HTTP 401';
    friendlyError = 'Chave da API inválida ou sem autorização (401/403)';
  } else if (friendlyError.includes('429') || friendlyError.includes('Rate Limit') || friendlyError.includes('quota') || friendlyError.includes('RESOURCE_EXHAUSTED')) {
    errorCode = 'HTTP 429';
    friendlyError = 'Rate Limit Exceeded / Limite de quota atingido';
  } else if (friendlyError.includes('Timeout') || friendlyError.includes('408') || friendlyError.includes('AbortError')) {
    errorCode = 'HTTP 408';
    friendlyError = 'Timeout excedido (a API do Gemini demorou mais de 180 segundos para responder)';
  }

  const elapsedSecs = ((Date.now() - workerStart) / 1000).toFixed(1);
  const errType = categorizeError(error);

  // Check if it's a programming error
  const isProgrammingError = error instanceof ReferenceError || error instanceof TypeError || error instanceof SyntaxError;

  if (isProgrammingError) {
    console.error(`[CRITICAL PROGRAMMING ERROR] [${error.name}] no estágio '${stageName}':`);
    console.error(error.stack || error);
    
    currentJob.status = 'failed';
    currentJob.workerStatus = 'failed';
    currentJob.failureReason = 'programming_error';
    currentJob.errorMessage = error.message || String(error);
    currentJob.errorStack = error.stack || String(error);
    currentJob.failedStage = stageName;
    currentJob.error = `Erro de programação (${error.name}): ${friendlyError}`;
    currentJob.errorDetails = error.stack || String(error);
    currentJob.totalJobTime = `${elapsedSecs}s`;
    currentJob.updatedAt = new Date().toISOString();

    // Mark running steps as failed
    currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s);
    if (currentJob.briefingStatus) {
      Object.keys(currentJob.briefingStatus).forEach(k => {
        if (currentJob.briefingStatus[k] === 'Processando') {
          currentJob.briefingStatus[k] = 'Falhou';
        }
      });
    }
    
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    currentJob.logs = currentJob.logs || [];
    currentJob.logs.push({
      timestamp,
      message: `[Erro Crítico] Erro de programação (${error.name}): ${error.message}`,
      status: 'failed'
    });
  } else {
    // Check if it's a STAGE_RESUME_LOOP error
    const isStageResumeLoop = error.message === 'STAGE_RESUME_LOOP' || error.errorCode === 'STAGE_RESUME_LOOP' || error.errorCode === 'RESUME_LIMIT_EXCEEDED';
    
    if (isStageResumeLoop) {
      currentJob.status = 'failed';
      currentJob.workerStatus = 'failed';
      currentJob.failureReason = 'stage_resume_loop';
      currentJob.errorCode = 'STAGE_RESUME_LOOP';
      currentJob.errorMessage = 'Limite de retomadas atingido para este estágio (STAGE_RESUME_LOOP)';
      currentJob.errorStack = error.stack || String(error);
      currentJob.failedStage = stageName;
      currentJob.error = `STAGE_RESUME_LOOP: Limite de retomadas atingido no estágio '${stageName}'.`;
      currentJob.errorDetails = error.stack || String(error);
      currentJob.totalJobTime = `${elapsedSecs}s`;
      currentJob.updatedAt = new Date().toISOString();

      currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s);
      if (currentJob.briefingStatus) {
        Object.keys(currentJob.briefingStatus).forEach(k => {
          if (currentJob.briefingStatus[k] === 'Processando') {
            currentJob.briefingStatus[k] = 'Falhou';
          }
        });
      }
      
      const timestamp = new Date().toLocaleTimeString('pt-BR');
      currentJob.logs = currentJob.logs || [];
      currentJob.logs.push({
        timestamp,
        message: `[Erro Limite] Limite de retomadas atingido no estágio '${stageName}' (STAGE_RESUME_LOOP).`,
        status: 'failed'
      });
    } else {
      // Increment overall retry count for transient API errors
      currentJob.retryCount = (currentJob.retryCount || 0) + 1;
      const MAX_STAGE_RETRIES = 20;

      if (currentJob.retryCount > MAX_STAGE_RETRIES) {
        currentJob.status = 'failed';
        currentJob.workerStatus = 'failed';
        currentJob.failureReason = 'max_retries_exceeded';
        currentJob.errorMessage = error.message || String(error);
        currentJob.errorStack = error.stack || String(error);
        currentJob.failedStage = stageName;
        currentJob.error = `Excedeu limite de retentativas (${currentJob.retryCount}/${MAX_STAGE_RETRIES}). Último erro: ${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        currentJob.updatedAt = new Date().toISOString();

        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Falhou';
            }
          });
        }
        
        const timestamp = new Date().toLocaleTimeString('pt-BR');
        currentJob.logs = currentJob.logs || [];
        currentJob.logs.push({
          timestamp,
          message: `[Limites] Excedeu o limite máximo global de retentativas (${MAX_STAGE_RETRIES}).`,
          status: 'failed'
        });
      } else if (errType === 'provider') {
        currentJob.status = 'waiting_provider';
        currentJob.workerStatus = 'Aguardando Provedor';
        currentJob.failureReason = 'provider_unavailable';
        currentJob.errorMessage = error.message || String(error);
        currentJob.errorStack = error.stack || String(error);
        currentJob.failedStage = stageName;
        currentJob.error = `Erro do Provedor (Gemini 503 / Sobrecarga): ${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        currentJob.updatedAt = new Date().toISOString();

        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'warning' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Aguardando Provedor';
            }
          });
        }

        // Backoff: 1, 2, 5, 10, 20 minutes
        let delayMin = 1;
        const tries = currentJob.retryCount || 1;
        if (tries === 1) delayMin = 1;
        else if (tries === 2) delayMin = 2;
        else if (tries === 3) delayMin = 5;
        else if (tries === 4) delayMin = 10;
        else delayMin = 20;

        const delayMs = delayMin * 60 * 1000;
        currentJob.nextRetryAt = Date.now() + delayMs;

        const timestamp = new Date().toLocaleTimeString('pt-BR');
        currentJob.logs = currentJob.logs || [];
        currentJob.logs.push({
          timestamp,
          message: `[Provedor] Gemini indisponível/sobrecarregado. Aguardando ${delayMin} minutos para retentar.`,
          status: 'warning'
        });
      } else if (errType === 'quota') {
        const isDailyQuota = isDailyQuotaError(error) || error.blockType === 'DAILY_QUOTA_EXCEEDED';
        const blockType = isDailyQuota ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

        currentJob.status = 'waiting_quota';
        currentJob.workerStatus = 'Aguardando Quota';
        currentJob.blockType = blockType;
        currentJob.failureReason = isDailyQuota ? 'daily_quota_exceeded' : 'rate_limit_exceeded';
        currentJob.errorMessage = error.message || String(error);
        currentJob.errorStack = error.stack || String(error);
        currentJob.failedStage = stageName;
        currentJob.error = `${errorCode}\n${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        currentJob.updatedAt = new Date().toISOString();

        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'warning' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Aguardando Quota';
            }
          });
        }

        // Backoff: 5, 10, 15, 30, 60 minutes
        let delayMin = 5;
        const tries = currentJob.retryCount || 1;
        if (tries === 1) delayMin = 5;
        else if (tries === 2) delayMin = 10;
        else if (tries === 3) delayMin = 15;
        else if (tries === 4) delayMin = 30;
        else delayMin = 60;

        const delayMs = delayMin * 60 * 1000;
        currentJob.nextRetryAt = Date.now() + delayMs;

        const timestamp = new Date().toLocaleTimeString('pt-BR');
        currentJob.logs = currentJob.logs || [];
        if (isDailyQuota) {
          currentJob.quotaType = 'daily';
          currentJob.resumeAfter = currentJob.nextRetryAt;
          const formattedResumeTime = formatDateTime(new Date(currentJob.nextRetryAt));
          currentJob.logs.push({
            timestamp,
            message: `[Gemini] Daily quota exceeded. Retomada prevista para: ${formattedResumeTime}`,
            status: 'warning'
          });
        } else {
          currentJob.quotaType = 'temporary';
          currentJob.logs.push({
            timestamp,
            message: `[Gemini] Temporary quota exceeded. Aguardando ${delayMin} minutos para retentar.`,
            status: 'warning'
          });
        }
      } else if (errType === 'connection') {
        currentJob.status = 'waiting_connection';
        currentJob.workerStatus = 'Aguardando Conexão';
        currentJob.failureReason = 'network_error';
        currentJob.errorMessage = error.message || String(error);
        currentJob.errorStack = error.stack || String(error);
        currentJob.failedStage = stageName;
        currentJob.error = `${errorCode}\n${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        currentJob.updatedAt = new Date().toISOString();

        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'warning' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Aguardando Conexão';
            }
          });
        }

        // Backoff: 1, 2, 5, 10, 20 minutes
        let delayMin = 1;
        const tries = currentJob.retryCount || 1;
        if (tries === 1) delayMin = 1;
        else if (tries === 2) delayMin = 2;
        else if (tries === 3) delayMin = 5;
        else if (tries === 4) delayMin = 10;
        else delayMin = 20;

        const delayMs = delayMin * 60 * 1000;
        currentJob.nextRetryAt = Date.now() + delayMs;

        const timestamp = new Date().toLocaleTimeString('pt-BR');
        currentJob.logs = currentJob.logs || [];
        currentJob.logs.push({
          timestamp,
          message: `[Conexão] Erro temporário/rede detectado: ${friendlyError}. Aguardando ${delayMin} minutos para retentar.`,
          status: 'warning'
        });
      } else {
        currentJob.status = 'failed';
        currentJob.workerStatus = 'failed';
        currentJob.failureReason = 'other_error';
        currentJob.errorMessage = error.message || String(error);
        currentJob.errorStack = error.stack || String(error);
        currentJob.failedStage = stageName;
        currentJob.error = `${errorCode}\n${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        currentJob.updatedAt = new Date().toISOString();

        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Falhou';
            }
          });
        }
        
        const timestamp = new Date().toLocaleTimeString('pt-BR');
        currentJob.logs = currentJob.logs || [];
        currentJob.logs.push({
          timestamp,
          message: `Falha crítica no processamento: ${friendlyError}`,
          status: 'failed'
        });
      }
    }
  }

  currentJob.processingLock = false;
  currentJob.masterAnalysisRunning = false;
  writeBriefingJobs(jobs);

  global.activeBriefingJobs.delete(jobId);
}

async function runBriefingJobInBackground(jobId) {
  // Check and release orphan locks first
  checkAndReleaseOrphanLocks(jobId);

  // Reload the job from disk
  let jobs = readBriefingJobs();
  let job = jobs[jobId];
  if (!job) {
    console.error(`[Job Start] Job ${jobId} não encontrado.`);
    return;
  }

  // Check persistent lock
  if (job.processingLock === true) {
    console.log(`[Persistent Lock] Job ${jobId} já está sendo processado.`);
    return;
  }

  // Memory set check
  if (global.activeBriefingJobs.has(jobId)) {
    console.log(`[Job Lock] Job ${jobId} já está em execução na memória. Ignorando duplicação.`);
    return;
  }
  global.activeBriefingJobs.add(jobId);

  // Set persistent lock
  job.processingLock = true;
  job.processingLockTimestamp = new Date().toISOString();
  writeBriefingJobs(jobs);

  const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
  const workerStart = Date.now();

  const updateStepStatus = (stepId, status) => {
    const jobs = readBriefingJobs();
    if (jobs[jobId]) {
      jobs[jobId].steps = jobs[jobId].steps.map(s => s.id === stepId ? { ...s, status } : s);
      writeBriefingJobs(jobs);
    }
  };

  const updateBriefingStatusMap = (bType, status) => {
    const jobs = readBriefingJobs();
    if (jobs[jobId] && jobs[jobId].briefingStatus) {
      jobs[jobId].briefingStatus[bType] = status;
      writeBriefingJobs(jobs);
    }
  };

  try {
    // 1. Update job status to processing
    updateJobField(jobId, { status: 'processing', progress: 10, workerStatus: 'Análise de Chunks' });

    let jobObj = readBriefingJobs()[jobId];
    if (!jobObj) {
      throw new Error(`Job ${jobId} não encontrado no banco de dados.`);
    }

    // Initialize fields if missing
    if (!jobObj.stages) {
      jobObj.stages = {
        chunksCompleted: false,
        consolidationCompleted: false,
        masterAnalysisCompleted: false
      };
    }
    if (!jobObj.generatedBriefings) {
      jobObj.generatedBriefings = {};
    }
    if (!jobObj.stageLocks) {
      jobObj.stageLocks = {};
    }

    // 2. Validate Gemini API key and model availability (Stage 8)
    await validateGeminiAPI(jobId, GEMINI_API_KEY);

    let ma = jobObj.masterAnalysis;
    let consolidatedData = jobObj.consolidatedData;
    const modelType = jobObj.modelType;
    const selectedModels = getSelectedModels(modelType);

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;

    let currentStage = jobObj.currentStage || 'chunk_processing';

    // Force stage skip if already has master analysis
    if (ma && (!jobObj.currentStage || jobObj.currentStage === 'chunk_processing' || jobObj.currentStage === 'consolidation' || jobObj.currentStage === 'master_analysis')) {
      if (selectedModels.length > 0) {
        currentStage = selectedModels[0].stepId;
      } else {
        currentStage = 'completed';
      }
      updateJobField(jobId, { currentStage });
    }

    // Update frontend visual status for skipped stages
    let jobsDbInit = readBriefingJobs();
    let currentJobInit = jobsDbInit[jobId];
    if (currentJobInit && currentJobInit.steps) {
      let updatedSteps = false;
      currentJobInit.steps = currentJobInit.steps.map(s => {
        const chunkStepsFinished = currentStage !== 'chunk_processing';
        const consolidationFinished = currentStage !== 'chunk_processing' && currentStage !== 'consolidation';
        const masterAnalysisFinished = currentStage !== 'chunk_processing' && currentStage !== 'consolidation' && currentStage !== 'master_analysis';

        if (s.id.startsWith('chunk_') && chunkStepsFinished && s.status !== 'success') {
          updatedSteps = true;
          return { ...s, status: 'success' };
        }
        if (s.id === 'consolidation' && consolidationFinished && s.status !== 'success') {
          updatedSteps = true;
          return { ...s, status: 'success' };
        }
        if (s.id === 'master_analysis_final' && masterAnalysisFinished && s.status !== 'success') {
          updatedSteps = true;
          return { ...s, status: 'success' };
        }
        if (['doc_received', 'doc_validated', 'text_extracted', 'job_created', 'job_saved', 'gemini_called'].includes(s.id) && s.status !== 'success') {
          updatedSteps = true;
          return { ...s, status: 'success' };
        }
        return s;
      });
      if (updatedSteps) {
        writeBriefingJobs(jobsDbInit);
      }
    }

    // --- STAGE: chunk_processing ---
    jobObj = readBriefingJobs()[jobId];
    if (currentStage === 'chunk_processing') {
      try {
        if (!jobObj.stageLocks.chunk_processing) {
          jobObj.stageLocks.chunk_processing = { running: false, completed: false, startedAt: null, retries: 0 };
        }
        const stageLock = jobObj.stageLocks.chunk_processing;

        if (stageLock.completed || (jobObj.stages && jobObj.stages.chunksCompleted)) {
          addDetailedLog(jobId, '[Stage Lock] Chunk já processado.', 'success');
          console.log('[Stage Lock] Chunk já processado.');
          
          // Ensure steps starting with chunk_ are marked as success
          const jobsDb = readBriefingJobs();
          const currentJob = jobsDb[jobId];
          if (currentJob && currentJob.steps) {
            currentJob.steps.forEach(s => {
              if (s.id.startsWith('chunk_')) {
                s.status = 'success';
              }
            });
            writeBriefingJobs(jobsDb);
          }
          stageLock.completed = true;
          stageLock.running = false;
          writeBriefingJobs(readBriefingJobs());
        } else if (stageLock.running) {
          console.log('[Stage Lock] Etapa chunk_processing já está em execução.');
          addDetailedLog(jobId, '[Stage Lock] Etapa chunk_processing já está em execução. Abortando.', 'warning');
          return;
        } else {
          // Protect against loop infinito de retomada
          if (stageLock.retries >= 10) {
            const err = new Error('STAGE_RESUME_LOOP');
            err.errorCode = 'STAGE_RESUME_LOOP';
            throw err;
          }

          stageLock.running = true;
          stageLock.startedAt = new Date().toISOString();
          stageLock.retries = (stageLock.retries || 0) + 1;
          jobObj.lastResumeTimestamp = Date.now();
          writeBriefingJobs(readBriefingJobs());

          const textPath = path.join(TEXTS_DIR, `${jobObj.uploadId}.txt`);
          if (!fs.existsSync(textPath)) {
            throw new Error(`Arquivo de texto original (${jobObj.uploadId}.txt) não encontrado no servidor.`);
          }
          const text = fs.readFileSync(textPath, 'utf8');

          // Dividir em chunks dinâmicos
          const chunks = splitTextIntoChunks(text, MAX_CHUNK_SIZE);
          const numChunks = chunks.length;
          updateJobField(jobId, { totalChunks: numChunks });

          const baseSteps = [
            { id: 'doc_received', label: 'Documento recebido', status: 'success' },
            { id: 'doc_validated', label: 'Documento validado', status: 'success' },
            { id: 'text_extracted', label: 'Texto extraído', status: 'success' },
            { id: 'job_created', label: 'Job criado', status: 'success' },
            { id: 'job_saved', label: 'Job salvo', status: 'success' },
            { id: 'gemini_called', label: 'Gemini autenticado', status: 'success' }
          ];

          const chunkSteps = Array.from({ length: numChunks }, (_, i) => ({
            id: `chunk_${i + 1}`,
            label: `Chunk ${i + 1} analisado`,
            status: 'pending'
          }));

          const finalSteps = [
            { id: 'consolidation', label: 'Consolidação iniciada', status: 'pending' },
            { id: 'master_analysis_final', label: 'Análise Mestre Final', status: 'pending' }
          ];

          const briefingSteps = selectedModels.map(m => ({
            id: m.stepId,
            label: m.nome,
            status: 'pending'
          }));

          const libraryStep = { id: 'library_updated', label: 'Biblioteca atualizada', status: 'pending' };
          const newSteps = [...baseSteps, ...chunkSteps, ...finalSteps, ...briefingSteps, libraryStep];

          // Salva passos iniciais
          let jobsDb = readBriefingJobs();
          let currentJob = jobsDb[jobId];
          if (currentJob) {
            currentJob.steps = newSteps.map(nStep => {
              const existing = currentJob.steps && currentJob.steps.find(s => s.id === nStep.id);
              if (existing && (existing.status === 'success' || existing.status === 'warning')) {
                return { ...nStep, status: existing.status };
              }
              return nStep;
            });
            currentJob.status = 'processing';
            if (!currentJob.chunkResults) currentJob.chunkResults = {};
            jobsDb[jobId] = currentJob;
            writeBriefingJobs(jobsDb);
          }

          addDetailedLog(jobId, `Quantidade de caracteres extraídos: ${text.length}`, 'info');
          addDetailedLog(jobId, `Quantidade de chunks gerados: ${numChunks}`, 'info');

          // Chunks a processar
          const chunkIndicesToProcess = [];
          for (let i = 0; i < numChunks; i++) {
            const chunkId = `chunk_${i + 1}`;
            const jobsDb = readBriefingJobs();
            const currentJobObj = jobsDb[jobId];
            if (currentJobObj && currentJobObj.chunkResults && currentJobObj.chunkResults[chunkId]) {
              updateStepStatus(chunkId, 'success');
              continue;
            }
            chunkIndicesToProcess.push(i);
          }

          // Flag para concorrência
          let jobHasHitQuota = false;

          // Processar em paralelo com controle de quota
          await mapLimit(chunkIndicesToProcess, MAX_GEMINI_CONCURRENCY, async (i) => {
            if (jobHasHitQuota) {
              console.log(`[Gemini] Pulando chunk ${i + 1} devido a bloqueio de quota.`);
              return;
            }

            const jobsDbCheck = readBriefingJobs();
            if (jobsDbCheck[jobId] && (jobsDbCheck[jobId].status === 'waiting_quota' || jobsDbCheck[jobId].hasHitQuota)) {
              jobHasHitQuota = true;
              return;
            }

            const chunkId = `chunk_${i + 1}`;
            const chunkText = chunks[i];

            // Check if chunk is already processed to avoid duplicate LLM calls
            const latestJobsDb = readBriefingJobs();
            const latestJob = latestJobsDb[jobId];
            if (latestJob && latestJob.chunkResults && latestJob.chunkResults[chunkId]) {
              console.log(`[Chunk Lock] Chunk ${chunkId} já processado.`);
              addDetailedLog(jobId, `[Chunk Lock] Chunk ${chunkId} já processado.`, 'success');
              updateStepStatus(chunkId, 'success');
              return;
            }

            updateStepStatus(chunkId, 'running');
            
            // Persist that this chunk is the current processing target
            updateJobField(jobId, { currentChunk: chunkId });
            
            addDetailedLog(jobId, `Chunk atual sendo processado: ${i + 1}/${numChunks}`, 'info');

            const chunkPrompt = `Você é um analista estratégico especialista em inteligência de negócios.
Analise o trecho do documento a seguir (Chunk) e extraia informações corporativas estratégicas.
Você deve focar em identificar e listar os seguintes aspectos se estiverem presentes no texto:
- empresa: Nome ou identificação da empresa
- servicos: Serviços prestados ou discutidos
- produtos: Produtos vendidos ou discutidos
- objetivos: Objetivos de curto/médio/longo prazo discutidos
- desafios: Desafios, gargalos, dores ou problemas enfrentados
- oportunidades: Oportunidades de crescimento ou melhoria identificadas
- publico: Perfil do público-alvo ou ICP
- marketing: Iniciativas, canais ou estratégias de marketing discutidas
- branding: Aspectos de marca, valores ou posicionamento discutidos
- vendas: Processo comercial, funil ou objeções de vendas discutidas

Retorne a resposta estritamente no formato JSON estruturado com a seguinte estrutura de propriedades:
{
  "empresa": "Nome da empresa ou null",
  "servicos": ["serviço 1", "serviço 2", ...],
  "produtos": ["produto 1", "produto 2", ...],
  "objetivos": ["objetivo 1", "objetivo 2", ...],
  "desafios": ["desafio 1", "desafio 2", ...],
  "oportunidades": ["oportunidade 1", "oportunidade 2", ...],
  "publico": ["perfil 1", ...],
  "marketing": ["detalhe 1", ...],
  "branding": ["detalhe 1", ...],
  "vendas": ["detalhe 1", ...]
}

Trecho do documento a ser analisado (Chunk):
---
${chunkText}
---`;

            const chunkStart = Date.now();
            try {
              const resultData = await geminiFetch(geminiUrl, {
                contents: [{ parts: [{ text: chunkPrompt }] }],
                generationConfig: { responseMimeType: 'application/json' }
              }, `Chunk ${i + 1}`, jobId);

              const chunkDuration = ((Date.now() - chunkStart) / 1000).toFixed(1) + 's';

              let parsedResult;
              try {
                const rawContent = resultData.candidates[0].content.parts[0].text.trim();
                parsedResult = JSON.parse(rawContent);
              } catch (e) {
                throw new Error(`Resposta do Chunk ${i + 1} não pôde ser interpretada como JSON.`);
              }

              const jobsDb = readBriefingJobs();
              const currentJobObj = jobsDb[jobId];
              if (currentJobObj) {
                currentJobObj.chunkResults = currentJobObj.chunkResults || {};
                currentJobObj.chunkDurations = currentJobObj.chunkDurations || {};
                currentJobObj.chunkResults[chunkId] = parsedResult;
                currentJobObj.chunkDurations[chunkId] = chunkDuration;
                currentJobObj.completedChunks = Object.keys(currentJobObj.chunkResults);

                const completedCount = Object.keys(currentJobObj.chunkResults).length;
                const remainingCount = numChunks - completedCount;
                const elapsed = ((Date.now() - workerStart) / 1000).toFixed(1);
                
                const realPercent = Math.min(50, Math.round(10 + (completedCount / numChunks) * 40));
                currentJobObj.progress = realPercent;

                writeBriefingJobs(jobsDb);
                updateStepStatus(chunkId, 'success');

                addDetailedLog(jobId, `✓ Chunk ${i + 1} analisado`, 'success');
                addDetailedLog(jobId, `Métricas: Caracteres processados: ${chunkText.length} | Chunks concluídos: ${completedCount}/${numChunks} | Restantes: ${remainingCount} | Tempo decorrido: ${elapsed}s | Percentual: ${realPercent}%`, 'info');
              }
            } catch (err) {
              if (isDailyQuotaError(err)) {
                jobHasHitQuota = true;
                const jobsDb = readBriefingJobs();
                if (jobsDb[jobId]) {
                  jobsDb[jobId].hasHitQuota = true;
                  writeBriefingJobs(jobsDb);
                }
              }
              throw err;
            }
          });

          // Mark chunks stage as completed on disk
          const jobsDbFinal = readBriefingJobs();
          if (jobsDbFinal[jobId]) {
            jobsDbFinal[jobId].stages = jobsDbFinal[jobId].stages || {};
            jobsDbFinal[jobId].stages.chunksCompleted = true;
            jobsDbFinal[jobId].stageLocks.chunk_processing.running = false;
            jobsDbFinal[jobId].stageLocks.chunk_processing.completed = true;
            writeBriefingJobs(jobsDbFinal);
            
            // Verify disk write
            const verifiedDb = readBriefingJobs();
            if (!verifiedDb[jobId] || !verifiedDb[jobId].stages || !verifiedDb[jobId].stages.chunksCompleted) {
              throw new Error('Falha crítica na persistência de chunksCompleted no disco.');
            }
          }
        }

        updateJobField(jobId, { currentStage: 'consolidation' });
        currentStage = 'consolidation';
      } catch (err) {
        handleStageError(jobId, 'chunk_processing', err, workerStart);
        return;
      }
    }

    // --- STAGE: consolidation ---
    jobObj = readBriefingJobs()[jobId];
    if (currentStage === 'consolidation') {
      try {
        if (!jobObj.stageLocks) jobObj.stageLocks = {};
        if (!jobObj.stageLocks.consolidation) {
          jobObj.stageLocks.consolidation = { running: false, completed: false, startedAt: null, retries: 0 };
        }
        const stageLock = jobObj.stageLocks.consolidation;

        // Integridade check
        let integrityOk = true;
        const totalChunks = jobObj.totalChunks || 0;
        const chunkResultsCount = jobObj.chunkResults ? Object.keys(jobObj.chunkResults).length : 0;
        const steps = jobObj.steps || [];
        const chunkSteps = steps.filter(s => s.id.startsWith('chunk_'));
        const allSuccess = chunkSteps.length > 0 && chunkSteps.every(s => s.status === 'success');

        if (totalChunks === 0 || chunkResultsCount !== totalChunks || !allSuccess) {
          addDetailedLog(jobId, `[Integrity Check] Consolidação bloqueada. Existem chunks pendentes. (Total: ${totalChunks}, Recebidos: ${chunkResultsCount}, Todos Sucesso: ${allSuccess})`, 'failed');
          console.log('[Integrity Check] Consolidação bloqueada. Existem chunks pendentes.');
          updateJobField(jobId, { currentStage: 'chunk_processing' });
          return;
        }

        if (stageLock.completed || (jobObj.stages && jobObj.stages.consolidationCompleted) || jobObj.consolidatedData) {
          updateStepStatus('consolidation', 'success');
          addDetailedLog(jobId, '[Stage Lock] Consolidação já concluída.', 'success');
          console.log('[Stage Lock] Consolidação já concluída.');

          stageLock.completed = true;
          stageLock.running = false;
          if (jobObj.stages) {
            jobObj.stages.consolidationCompleted = true;
          }
          writeBriefingJobs(readBriefingJobs());
        } else if (stageLock.running) {
          console.log('[Stage Lock] Consolidação já está em execução.');
          addDetailedLog(jobId, '[Stage Lock] Consolidação já está em execução. Abortando.', 'warning');
          return;
        } else {
          // Protect against loop infinito de retomada
          if (stageLock.retries >= 10) {
            const err = new Error('STAGE_RESUME_LOOP');
            err.errorCode = 'STAGE_RESUME_LOOP';
            throw err;
          }

          stageLock.running = true;
          stageLock.startedAt = new Date().toISOString();
          stageLock.retries = (stageLock.retries || 0) + 1;
          jobObj.lastResumeTimestamp = Date.now();
          writeBriefingJobs(readBriefingJobs());

          updateJobField(jobId, { workerStatus: 'Consolidação de Dados' });
          updateStepStatus('consolidation', 'running');
          addDetailedLog(jobId, '✓ Consolidação iniciada', 'info');

          const allResults = Object.values(jobObj.chunkResults || {});
          const mergedPartialResults = {
            empresas: allResults.map(r => r.empresa).filter(Boolean),
            servicos: [].concat(...allResults.map(r => r.servicos || [])),
            produtos: [].concat(...allResults.map(r => r.produtos || [])),
            objetivos: [].concat(...allResults.map(r => r.objetivos || [])),
            desafios: [].concat(...allResults.map(r => r.desafios || [])),
            oportunidades: [].concat(...allResults.map(r => r.oportunidades || [])),
            publico: [].concat(...allResults.map(r => r.publico || [])),
            marketing: [].concat(...allResults.map(r => r.marketing || [])),
            branding: [].concat(...allResults.map(r => r.branding || [])),
            vendas: [].concat(...allResults.map(r => r.vendas || []))
          };

          const consolidationPrompt = `Você é um consultor estratégico especialista em inteligência de negócios.
Você recebeu vários resultados parciais de análises de diferentes partes de um documento corporativo.
Sua tarefa é consolidar esses dados parciais em um único objeto JSON estruturado, eliminando duplicatas, fundindo informações semelhantes e organizando-as de forma coerente.

Dados parciais a serem consolidados (JSON):
${JSON.stringify(mergedPartialResults, null, 2)}

Você deve retornar a resposta estritamente no formato JSON estruturado com a seguinte estrutura de propriedades:
{
  "empresa": "Nome da empresa consolidado (string)",
  "objetivos": ["objetivo 1", "objetivo 2", ...],
  "desafios": ["desafio 1", "desafio 2", ...],
  "oportunidades": ["oportunidade 1", "oportunidade 2", ...],
  "produtos": ["produto 1", "produto 2", ...],
  "servicos": ["serviço 1", "serviço 2", ...],
  "publico": ["perfil de público/ICP 1", ...],
  "canais": ["canal de aquisição/vendas/marketing 1", ...]
}

Certifique-se de que cada array contenha itens claros, específicos e ricos em detalhes. Não retorne um JSON vazio ou chaves nulas se houver qualquer informação disponível nos dados parciais.`;

          const consolidationStart = Date.now();
          const resultData = await geminiFetch(geminiUrl, {
            contents: [{ parts: [{ text: consolidationPrompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          }, 'Consolidação', jobId);
          const consolidationDuration = ((Date.now() - consolidationStart) / 1000).toFixed(1) + 's';

          try {
            const rawContent = resultData.candidates[0].content.parts[0].text.trim();
            consolidatedData = JSON.parse(rawContent);
          } catch (e) {
            throw new Error('Falha ao interpretar JSON de consolidação do Gemini.');
          }

          const jobsDb = readBriefingJobs();
          const currentJobObj = jobsDb[jobId];
          if (currentJobObj) {
            currentJobObj.consolidatedData = consolidatedData;
            currentJobObj.progress = 60;
            currentJobObj.consolidationDuration = consolidationDuration;
            currentJobObj.stages = currentJobObj.stages || {};
            currentJobObj.stages.consolidationCompleted = true;
            currentJobObj.stageLocks.consolidation.running = false;
            currentJobObj.stageLocks.consolidation.completed = true;
            writeBriefingJobs(jobsDb);
            
            // Verify disk write
            const verifiedDb = readBriefingJobs();
            if (!verifiedDb[jobId] || !verifiedDb[jobId].stages || !verifiedDb[jobId].stages.consolidationCompleted) {
              throw new Error('Falha crítica na persistência de consolidationCompleted no disco.');
            }
          }
          updateStepStatus('consolidation', 'success');
          addDetailedLog(jobId, 'Consolidação concluída com sucesso.', 'success');
        }

        updateJobField(jobId, { currentStage: 'master_analysis' });
        currentStage = 'master_analysis';
      } catch (err) {
        handleStageError(jobId, 'consolidation', err, workerStart);
        return;
      }
    }

    // --- STAGE: master_analysis ---
    jobObj = readBriefingJobs()[jobId];
    if (currentStage === 'master_analysis') {
      try {
        if (!jobObj.stageLocks) jobObj.stageLocks = {};
        if (!jobObj.stageLocks.master_analysis) {
          jobObj.stageLocks.master_analysis = { running: false, completed: false, startedAt: null, retries: 0 };
        }
        const stageLock = jobObj.stageLocks.master_analysis;

        // Integridade check
        const isConsolidationCompleted = jobObj.stages && jobObj.stages.consolidationCompleted;
        if (!jobObj.consolidatedData || !isConsolidationCompleted) {
          addDetailedLog(jobId, `[Integrity Check] Master Analysis bloqueada. Consolidação incompleta.`, 'failed');
          console.log('[Integrity Check] Master Analysis bloqueada. Consolidação incompleta.');
          updateJobField(jobId, { currentStage: 'consolidation' });
          return;
        }

        if (stageLock.completed || (jobObj.stages && jobObj.stages.masterAnalysisCompleted) || jobObj.masterAnalysis) {
          updateStepStatus('master_analysis_final', 'success');
          addDetailedLog(jobId, '[Stage Lock] Master Analysis já concluída.', 'success');
          console.log('[Stage Lock] Master Analysis já concluída.');

          stageLock.completed = true;
          stageLock.running = false;
          jobObj.masterAnalysisCompleted = true;
          if (jobObj.stages) {
            jobObj.stages.masterAnalysisCompleted = true;
          }
          writeBriefingJobs(readBriefingJobs());

          if (jobObj.masterAnalysis && !jobObj.masterAnalysisCompact) {
            addDetailedLog(jobId, 'Compilando versão compacta da Ficha Técnica...', 'info');
            const maCompact = await getCompressedMasterAnalysis(jobObj.masterAnalysis, GEMINI_API_KEY, jobId);
            const jobsDb = readBriefingJobs();
            if (jobsDb[jobId]) {
              jobsDb[jobId].masterAnalysisCompact = maCompact;
              writeBriefingJobs(jobsDb);
            }
          }
        } else if (stageLock.running || jobObj.masterAnalysisRunning) {
          console.log('[Stage Lock] Master Analysis já está sendo gerada. Abortando execução paralela.');
          addDetailedLog(jobId, '[Stage Lock] Master Analysis já está em execução. Abortando.', 'warning');
          return;
        } else {
          // Protect against loop infinito de retomada
          if (stageLock.retries >= 10) {
            const err = new Error('STAGE_RESUME_LOOP');
            err.errorCode = 'STAGE_RESUME_LOOP';
            throw err;
          }

          stageLock.running = true;
          stageLock.startedAt = new Date().toISOString();
          stageLock.retries = (stageLock.retries || 0) + 1;
          jobObj.lastResumeTimestamp = Date.now();
          jobObj.masterAnalysisRunning = true;
          jobObj.masterAnalysisRunningTimestamp = new Date().toISOString();
          writeBriefingJobs(readBriefingJobs());

          updateJobField(jobId, { workerStatus: 'Análise Mestre Final' });
          updateStepStatus('master_analysis_final', 'running');
          addDetailedLog(jobId, '✓ Análise Mestre Final', 'info');

          const finalMasterPrompt = `Você é um analista corporativo sênior especialista em inteligência de negócios.
Você recebeu a consolidação estruturada dos dados de um documento corporativo em formato JSON:

JSON Consolidado:
${JSON.stringify(jobObj.consolidatedData, null, 2)}

Sua tarefa é realizar a Análise Mestre Final com base exclusivamente nesse JSON. Preencha e enriqueça o objeto JSON final com todas as informações disponíveis.

Você deve realizar a validação de qualidade:
- Avalie se as informações disponíveis no JSON Consolidado são suficientes (possuindo nome da empresa, segmento, e pelo menos um objetivo ou desafio).
- Defina "validation.approved" as true e "validation.status" as "aprovado" se for suficiente.
- Caso contrário, defina "validation.approved" as false, "validation.status" as "insuficiente" e liste o que falta no array "validation.missingInfo".

Retorne a resposta estritamente no formato JSON estruturado com a seguinte estrutura de propriedades:
{
  "correctedText": "Um resumo executivo consolidado e legível dos fatos da empresa",
  "validation": {
    "status": "aprovado" | "insuficiente" | "incompativel",
    "approved": true | false,
    "missingInfo": ["informação faltante 1", ...]
  },
  "masterAnalysis": {
    "empresa": "Nome da empresa identificado ou 'Não informado'",
    "segmento": "Segmento de atuação / Nicho ou 'Não informado'",
    "objetivos": "Objetivos da empresa ou 'Não informado'",
    "produtos": ["produto 1", "produto 2", ...],
    "servicos": ["serviço 1", "serviço 2", ...],
    "publico_alvo": "Público-alvo / ICP ou 'Não informado'",
    "desafios": ["desafio 1", "desafio 2", ...],
    "oportunidades": ["oportunidade 1", "oportunidade 2", ...],
    "metas": ["meta 1", "meta 2", ...],
    "concorrencia": ["concorrente 1", "concorrente 2", ...],
    "canais": ["canal 1", "canal 2", ...]
  }
}

Importante: Não invente informações fora do JSON Consolidado fornecido. Se algum campo (como concorrencia ou metas) não puder ser deduzido das informações, deixe-o como array vazio ou 'Não informado'.`;

          const maStart = Date.now();
          const resultData = await geminiFetch(geminiUrl, {
            contents: [{ parts: [{ text: finalMasterPrompt }] }],
            generationConfig: { responseMimeType: 'application/json' }
          }, 'Análise Mestre', jobId);
          const maDuration = ((Date.now() - maStart) / 1000).toFixed(1) + 's';

          let resultJson;
          try {
            const rawContent = resultData.candidates[0].content.parts[0].text.trim();
            resultJson = JSON.parse(rawContent);
          } catch (e) {
            throw new Error('Falha ao interpretar JSON da Análise Mestre Final.');
          }

          ma = resultJson.masterAnalysis;

          if (!resultJson.validation || !resultJson.validation.approved) {
            const missingInfo = resultJson.validation ? resultJson.validation.missingInfo || [] : ['Informações corporativas gerais'];
            addDetailedLog(jobId, `[Aviso] Informações insuficientes em determinados tópicos: ${missingInfo.join(', ')}`, 'warning');
            addDetailedLog(jobId, 'Informações insuficientes em determinados tópicos.', 'warning');
          }

          // Generate compressed version immediately
          addDetailedLog(jobId, 'Compilando versão compacta da Ficha Técnica...', 'info');
          const maCompact = await getCompressedMasterAnalysis(ma, GEMINI_API_KEY, jobId);

          const jobsDb = readBriefingJobs();
          const currentJobObj = jobsDb[jobId];
          if (currentJobObj) {
            currentJobObj.masterAnalysis = ma;
            currentJobObj.masterAnalysisCompact = maCompact;
            currentJobObj.progress = 70;
            currentJobObj.masterAnalysisDuration = maDuration;
            currentJobObj.masterAnalysisRunning = false;
            currentJobObj.masterAnalysisCompleted = true;
            currentJobObj.stages = currentJobObj.stages || {};
            currentJobObj.stages.masterAnalysisCompleted = true;
            currentJobObj.stageLocks.master_analysis.running = false;
            currentJobObj.stageLocks.master_analysis.completed = true;

            const finalClientName = currentJobObj.client === 'Interno' && ma.empresa && ma.empresa !== 'Não informado' 
              ? ma.empresa 
              : currentJobObj.client;
            currentJobObj.client = finalClientName;

            writeBriefingJobs(jobsDb);
            
            // Verify disk write
            const verifiedDb = readBriefingJobs();
            if (!verifiedDb[jobId] || !verifiedDb[jobId].stages || !verifiedDb[jobId].stages.masterAnalysisCompleted) {
              throw new Error('Falha crítica na persistência de masterAnalysisCompleted no disco.');
            }
          }
          updateStepStatus('master_analysis_final', 'success');
          addDetailedLog(jobId, 'Análise Mestre Final concluída com sucesso.', 'success');
        }

        const selected = getSelectedModels(modelType);
        if (selected.length > 0) {
          updateJobField(jobId, { currentStage: selected[0].stepId, pendingBriefingType: selected[0].id });
          currentStage = selected[0].stepId;
        } else {
          updateJobField(jobId, { currentStage: 'completed', pendingBriefingType: null });
          currentStage = 'completed';
        }
      } catch (err) {
        handleStageError(jobId, 'master_analysis', err, workerStart);
        return;
      }
    }

    // Refresh references
    jobsDbInit = readBriefingJobs();
    let finalJobObj = jobsDbInit[jobId];
    const resultIds = finalJobObj.resultIds || [];
    const finalClientName = finalJobObj.client;

    // --- STAGE: briefings generation ---
    let currentProg = 70;
    updateJobField(jobId, { workerStatus: 'Gerando Briefings' });
    
    for (const model of selectedModels) {
      const stepId = model.stepId;
      const flags = getStageFlags(stepId);
      
      // Reload job details to prevent memory stales
      jobObj = readBriefingJobs()[jobId];
      if (!jobObj) continue;

      // 1. Integridade Check:
      // Validar: masterAnalysis existe e masterAnalysisCompleted === true (ou stages.masterAnalysisCompleted === true)
      if (!jobObj.masterAnalysis || !jobObj.stages || !jobObj.stages.masterAnalysisCompleted) {
        addDetailedLog(jobId, `[Integrity Check] Briefing ${model.nome} bloqueado. Master Analysis incompleta.`, 'failed');
        console.log(`[Integrity Check] Briefing ${model.nome} bloqueado. Master Analysis incompleta.`);
        updateJobField(jobId, { currentStage: 'master_analysis' });
        return;
      }

      if (!jobObj.stageLocks) jobObj.stageLocks = {};
      if (!jobObj.stageLocks[stepId]) {
        jobObj.stageLocks[stepId] = { running: false, completed: false, startedAt: null, retries: 0 };
      }
      const stageLock = jobObj.stageLocks[stepId];

      // Double validation check on briefings.json on disk
      const briefingsDb = readBriefings();
      let titleName = '';
      if (model.id === 'dossier') {
        titleName = `Dossiê Consultivo Completo - ${jobObj.name}`;
      } else {
        titleName = `${model.titlePrefix} - ${jobObj.name}`;
      }
      const isBriefingInDb = Object.values(briefingsDb).some(b => b.name === titleName && b.client === jobObj.client && b.status === 'completed');

      const isCompleted = stageLock.completed === true || 
                          (jobObj.generatedBriefings && jobObj.generatedBriefings[model.id] === true) ||
                          (jobObj.briefingStatus && jobObj.briefingStatus[model.key] === 'Concluído') ||
                          (flags.completed && jobObj[flags.completed] === true) ||
                          isBriefingInDb;

      const isRunning = stageLock.running === true ||
                        (jobObj.briefingStatus && jobObj.briefingStatus[model.key] === 'Processando') ||
                        (flags.running && jobObj[flags.running] === true);

      if (isCompleted) {
        console.log(`[Stage Lock] Briefing ${model.nome} já concluído anteriormente.`);
        addDetailedLog(jobId, `[Stage Lock] Briefing ${model.nome} já concluído anteriormente.`, 'success');
        updateStepStatus(stepId, 'success');
        updateBriefingStatusMap(model.key, 'Concluído');

        stageLock.completed = true;
        stageLock.running = false;
        if (flags.completed) jobObj[flags.completed] = true;
        if (flags.running) jobObj[flags.running] = false;
        
        const latestDb = readBriefingJobs();
        if (latestDb[jobId]) {
          latestDb[jobId].stageLocks[stepId].completed = true;
          latestDb[jobId].stageLocks[stepId].running = false;
          if (flags.completed) latestDb[jobId][flags.completed] = true;
          if (flags.running) latestDb[jobId][flags.running] = false;
          latestDb[jobId].generatedBriefings = latestDb[jobId].generatedBriefings || {};
          latestDb[jobId].generatedBriefings[model.id] = true;
          writeBriefingJobs(latestDb);
        }
        continue;
      }

      if (isRunning) {
        console.log(`[Stage Lock] Briefing ${model.nome} já está em execução (running=true). Abortando para evitar concorrência.`);
        addDetailedLog(jobId, `[Stage Lock] Briefing ${model.nome} já está em execução (running=true). Abortando.`, 'warning');
        return; // Abort function execution immediately!
      }

      // Check stage resume loop protection (max 10 retries per stage)
      if (stageLock.retries >= 10) {
        const err = new Error('STAGE_RESUME_LOOP');
        err.errorCode = 'STAGE_RESUME_LOOP';
        throw err;
      }

      // Set lock individual de execução por briefing
      stageLock.running = true;
      stageLock.startedAt = new Date().toISOString();
      stageLock.retries = (stageLock.retries || 0) + 1;
      stageLock.briefingLastAttempt = new Date().toISOString();
      stageLock.briefingRetryCount = stageLock.retries;

      jobObj.lastResumeTimestamp = Date.now();
      if (flags.running) jobObj[flags.running] = true;
      
      const startDbSave = readBriefingJobs();
      if (startDbSave[jobId]) {
        startDbSave[jobId].stageLocks[stepId] = stageLock;
        if (flags.running) startDbSave[jobId][flags.running] = true;
        writeBriefingJobs(startDbSave);
      }

      try {
        updateJobField(jobId, { currentStage: stepId, pendingBriefingType: model.id });

        addDetailedLog(jobId, `Gerando ${model.nome}...`, 'info');
        updateStepStatus(stepId, 'running');
        updateBriefingStatusMap(model.key, 'Processando');

        const stepStart = Date.now();
        const finalMa = jobObj.masterAnalysisCompact || jobObj.compressedMasterAnalysis || jobObj.masterAnalysis;
        
        let textOut = '';
        if (model.gerador) {
          textOut = await model.gerador(jobId, finalMa, GEMINI_API_KEY, model);
        } else {
          const promptText = loadPromptForModel(model, finalMa);
          addDetailedLog(jobId, `Conectando ao Gemini para ${model.nome}...`, 'info');
          const stepStartLLM = Date.now();
          textOut = await callLLM(promptText, model.nome, jobId);
          const llmDuration = ((Date.now() - stepStartLLM) / 1000).toFixed(1);
          addDetailedLog(jobId, `Resposta recebida do Gemini para ${model.nome}`, 'success', llmDuration);
        }

        const stepDuration = ((Date.now() - stepStart) / 1000).toFixed(1);

        const briefingId = 'briefing-' + Date.now() + '-' + Math.floor(Math.random() * 1000);
        const newBriefing = {
          id: briefingId,
          name: titleName,
          client: jobObj.client,
          date: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
          modelUsed: model.nome,
          status: 'completed',
          documentOriginal: jobObj.originalFilename,
          content: textOut
        };

        // Salvar briefing na biblioteca
        const briefings = readBriefings();
        briefings[briefingId] = newBriefing;
        writeBriefings(briefings);

        resultIds.push(briefingId);
        updateStepStatus(stepId, 'success');
        updateBriefingStatusMap(model.key, 'Concluído');

        // Checkpoint imediato após geração de briefing
        const latestDb = readBriefingJobs();
        if (latestDb[jobId]) {
          latestDb[jobId].stageLocks[stepId].running = false;
          latestDb[jobId].stageLocks[stepId].completed = true;
          latestDb[jobId].stageLocks[stepId].briefingLastAttempt = new Date().toISOString();
          if (flags.running) latestDb[jobId][flags.running] = false;
          if (flags.completed) latestDb[jobId][flags.completed] = true;
          
          latestDb[jobId].generatedBriefings = latestDb[jobId].generatedBriefings || {};
          latestDb[jobId].generatedBriefings[model.id] = true;
          latestDb[jobId].resultIds = resultIds;
          
          latestDb[jobId].briefingDurations = latestDb[jobId].briefingDurations || {};
          latestDb[jobId].briefingDurations[model.key] = `${stepDuration}s`;
          
          writeBriefingJobs(latestDb);
          
          // Verify disk write
          const verifiedDb = readBriefingJobs();
          if (!verifiedDb[jobId] || !verifiedDb[jobId].generatedBriefings || !verifiedDb[jobId].generatedBriefings[model.id]) {
            throw new Error(`Falha crítica na persistência do briefing ${model.id} no disco.`);
          }
        }

        addDetailedLog(jobId, `${model.nome} concluído`, 'success', stepDuration);

        // Pacing delay of 10s between briefings
        const currentIndex = selectedModels.findIndex(m => m.id === model.id);
        if (currentIndex < selectedModels.length - 1) {
          const nextModel = selectedModels[currentIndex + 1];
          const briefingsDbNext = readBriefings();
          let nextTitleName = '';
          if (nextModel.id === 'dossier') {
            nextTitleName = `Dossiê Consultivo Completo - ${jobObj.name}`;
          } else {
            nextTitleName = `${nextModel.titlePrefix} - ${jobObj.name}`;
          }
          const nextAlreadyGenerated = Object.values(briefingsDbNext).find(b => b.name === nextTitleName && b.client === jobObj.client);
          if (!nextAlreadyGenerated) {
            addDetailedLog(jobId, `Aguardando intervalo de 10 segundos antes de iniciar ${nextModel.nome}...`, 'info');
            await new Promise(resolve => setTimeout(resolve, 10000));
          }
        }

      } catch (stepErr) {
        handleStageError(jobId, stepId, stepErr, workerStart);
        return;
      }

      currentProg += Math.ceil(25 / selectedModels.length);
      updateJobField(jobId, { progress: Math.min(95, currentProg), resultIds: [...resultIds] });
    }

    const totalDuration = ((Date.now() - workerStart) / 1000).toFixed(1);
    updateStepStatus('library_updated', 'success');
    updateJobField(jobId, { status: 'completed', progress: 100, resultIds, totalJobTime: `${totalDuration}s`, currentStage: 'completed', pendingBriefingType: null, workerStatus: 'completed' });
    addDetailedLog(jobId, `Processamento completo concluído com sucesso em ${totalDuration} segundos.`, 'success');

  } catch (error) {
    console.error(`[Briefing Worker] Erro no job ${jobId}:`, error);

    const jobs = readBriefingJobs();
    const currentJob = jobs[jobId];
    if (currentJob) {
      // Release locks of current stage on error
      const failedStage = currentJob.currentStage || 'chunk_processing';
      if (currentJob.stageLocks && currentJob.stageLocks[failedStage]) {
        currentJob.stageLocks[failedStage].running = false;
      }
      const flags = getStageFlags(failedStage);
      if (flags && flags.running && currentJob[flags.running] === true) {
        currentJob[flags.running] = false;
      }

      let friendlyError = error.message || 'Falha inesperada no processamento.';
      let errorCode = 'HTTP 500';

      if (friendlyError.includes('401') || friendlyError.includes('403') || friendlyError.includes('Invalid API Key') || friendlyError.includes('Chave da API')) {
        errorCode = 'HTTP 401';
        friendlyError = 'Chave da API inválida ou sem autorização (401/403)';
      } else if (friendlyError.includes('429') || friendlyError.includes('Rate Limit') || friendlyError.includes('quota') || friendlyError.includes('RESOURCE_EXHAUSTED')) {
        errorCode = 'HTTP 429';
        friendlyError = 'Rate Limit Exceeded / Limite de quota atingido';
      } else if (friendlyError.includes('Timeout') || friendlyError.includes('408') || friendlyError.includes('AbortError')) {
        errorCode = 'HTTP 408';
        friendlyError = 'Timeout excedido (a API do Gemini demorou mais de 180 segundos para responder)';
      }

      const elapsedSecs = ((Date.now() - workerStart) / 1000).toFixed(1);
      const errType = categorizeError(error);
      
      // Increment overall retry count
      currentJob.retryCount = (currentJob.retryCount || 0) + 1;
      
      const MAX_STAGE_RETRIES = 20;

      if (currentJob.retryCount > MAX_STAGE_RETRIES) {
        currentJob.status = 'failed';
        currentJob.workerStatus = 'failed';
        currentJob.failureReason = 'quota_exceeded';
        currentJob.error = `Excedeu limite de retentativas (${currentJob.retryCount}/${MAX_STAGE_RETRIES}). Último erro: ${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        
        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Falhou';
            }
          });
        }
        addDetailedLog(jobId, `[Limites] Limite máximo de retentativas (${MAX_STAGE_RETRIES}) atingido. Falhando job.`, 'failed');
      } else if (errType === 'quota') {
        const isDailyQuota = isDailyQuotaError(error) || error.blockType === 'DAILY_QUOTA_EXCEEDED';
        const blockType = isDailyQuota ? 'DAILY_QUOTA_EXCEEDED' : 'RATE_LIMIT';

        currentJob.status = 'waiting_quota';
        currentJob.workerStatus = 'Aguardando Quota';
        currentJob.blockType = blockType;
        currentJob.error = `${errorCode}\n${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        
        // Mark running steps as warning/waiting
        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'warning' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Aguardando Quota';
            }
          });
        }

        // Calculate backoff delay: 5, 10, 15, 30, 60 minutes
        let delayMin = 5;
        const tries = currentJob.retryCount || 1;
        if (tries === 1) delayMin = 5;
        else if (tries === 2) delayMin = 10;
        else if (tries === 3) delayMin = 15;
        else if (tries === 4) delayMin = 30;
        else delayMin = 60;
        
        const delayMs = delayMin * 60 * 1000;
        currentJob.nextRetryAt = Date.now() + delayMs;

        if (isDailyQuota) {
          currentJob.quotaType = 'daily';
          currentJob.resumeAfter = currentJob.nextRetryAt;
          const formattedResumeTime = formatDateTime(new Date(currentJob.nextRetryAt));
          console.log(`[Gemini] Daily quota exceeded. Retomada prevista para: ${formattedResumeTime}`);
          addDetailedLog(jobId, `[Gemini] Daily quota exceeded. Retomada prevista para: ${formattedResumeTime}`, 'warning');
        } else {
          currentJob.quotaType = 'temporary';
          addDetailedLog(jobId, `[Gemini] Temporary quota exceeded. Aguardando ${delayMin} minutos para retentar.`, 'warning');
        }
      } else if (errType === 'connection') {
        currentJob.status = 'waiting_connection';
        currentJob.workerStatus = 'Aguardando Conexão';
        currentJob.error = `${errorCode}\n${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;

        // Mark running steps as warning/waiting
        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'warning' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Aguardando Conexão';
            }
          });
        }

        // Calculate connection backoff delay: 1, 2, 5, 10, 20 minutes
        let delayMin = 1;
        const tries = currentJob.retryCount || 1;
        if (tries === 1) delayMin = 1;
        else if (tries === 2) delayMin = 2;
        else if (tries === 3) delayMin = 5;
        else if (tries === 4) delayMin = 10;
        else delayMin = 20;

        const delayMs = delayMin * 60 * 1000;
        currentJob.nextRetryAt = Date.now() + delayMs;

        addDetailedLog(jobId, `[Conexão] Erro temporário/rede detectado: ${friendlyError}. Aguardando ${delayMin} minutos para retentar.`, 'warning');
      } else {
        currentJob.status = 'failed';
        currentJob.workerStatus = 'failed';
        currentJob.error = `${errorCode}\n${friendlyError}`;
        currentJob.errorDetails = error.stack || String(error);
        currentJob.totalJobTime = `${elapsedSecs}s`;
        
        currentJob.steps = currentJob.steps.map(s => s.status === 'running' ? { ...s, status: 'failed' } : s);
        if (currentJob.briefingStatus) {
          Object.keys(currentJob.briefingStatus).forEach(k => {
            if (currentJob.briefingStatus[k] === 'Processando') {
              currentJob.briefingStatus[k] = 'Falhou';
            }
          });
        }
        addDetailedLog(jobId, `Falha crítica no processamento: ${friendlyError}`, 'failed');
      }

      currentJob.processingLock = false;
      currentJob.masterAnalysisRunning = false;
      writeBriefingJobs(jobs);
    }
  } finally {
    global.activeBriefingJobs.delete(jobId);
    try {
      const currentJobs = readBriefingJobs();
      if (currentJobs[jobId]) {
        currentJobs[jobId].processingLock = false;
        currentJobs[jobId].masterAnalysisRunning = false;
        writeBriefingJobs(currentJobs);
      }
    } catch (e) {
      console.error(`[Job End] Erro ao liberar locks para o job ${jobId}:`, e);
    }
  }
}

// Obter os modelos de briefing ativos
router.get('/api/briefings/models', (req, res) => {
  try {
    const activeModels = BRIEFING_MODELS.filter(m => m.ativo).map(m => ({
      id: m.id,
      name: m.nome,
      active: m.ativo,
      order: m.ordem,
      desc: m.desc
    }));
    res.json(activeModels);
  } catch (err) {
    console.error('[Models API] Erro ao listar modelos:', err);
    res.status(500).json({ error: 'Erro ao listar modelos de briefings.' });
  }
});

// Iniciar um novo job de briefing (Stage 2 & 3 & 4)
router.post('/api/briefings/jobs', (req, res) => {
  console.log('[Backend] Requisição recebida');
  try {
    const { uploadId, modelType, name, client, originalFilename, files } = req.body;
    if (!uploadId || !modelType || !name) {
      return res.status(400).json({ error: 'Campos obrigatórios ausentes: uploadId, modelType, name.' });
    }

    // Diagnostics logs required in Stage 1
    const textPath = path.join(TEXTS_DIR, `${uploadId}.txt`);
    if (!fs.existsSync(textPath)) {
      return res.status(400).json({ error: 'Referência de uploadId inválida ou não encontrada no servidor.' });
    }

    const text = fs.readFileSync(textPath, 'utf8');
    const charCount = text.length;
    const byteCount = Buffer.byteLength(text, 'utf8');
    const estimatedTokens = Math.ceil(charCount / 4);

    console.log('\n[BRIEFING JOB]\nQuantidade de caracteres recebidos:', charCount);
    console.log('\n[BRIEFING JOB]\nQuantidade de bytes recebidos:', byteCount);
    console.log('\n[BRIEFING JOB]\nTamanho total do payload:', JSON.stringify(req.body).length, 'bytes');
    console.log('\n[BRIEFING JOB]\nQuantidade estimada de tokens:', estimatedTokens);
    console.log('\n[BRIEFING JOB]\nModelos solicitados:', modelType);
    console.log('\n[BRIEFING JOB]\nLimite atual do express.json: 100kb (default)');
    console.log('\n[BRIEFING JOB]\nLimite atual do express.urlencoded: 100kb (default)\n');

    const jobId = 'bjob-' + Date.now();
    const selected = getSelectedModels(modelType);
    const selectedBriefings = selected.map(m => m.nome);
    const briefingStatus = {};
    for (const m of selected) {
      briefingStatus[m.key] = 'Aguardando';
    }

    const initialSteps = [
      { id: 'doc_received', label: 'Documento recebido', status: 'success' },
      { id: 'doc_validated', label: 'Documento validado', status: 'success' },
      { id: 'text_extracted', label: 'Texto extraído', status: 'success' },
      { id: 'job_created', label: 'Job criado', status: 'success' },
      { id: 'job_saved', label: 'Job salvo', status: 'success' },
      { id: 'master_analysis', label: 'Análise Mestre iniciada', status: 'pending' },
      { id: 'knowledge_structure', label: 'Estrutura de conhecimento criada', status: 'pending' },
      { id: 'gemini_called', label: 'Gemini acionado', status: 'pending' },
      ...selected.map(m => ({ id: m.stepId, label: m.nome, status: 'pending' })),
      { id: 'library_updated', label: 'Biblioteca atualizada', status: 'pending' }
    ];

    const initialStageLocks = {
      chunk_processing: { running: false, completed: false, startedAt: null, retries: 0 },
      consolidation: { running: false, completed: false, startedAt: null, retries: 0 },
      master_analysis: { running: false, completed: false, startedAt: null, retries: 0 }
    };
    selected.forEach(m => {
      initialStageLocks[m.stepId] = { running: false, completed: false, startedAt: null, retries: 0 };
    });

    const jobs = readBriefingJobs();
    const resolvedFiles = files || (originalFilename ? [{ filename: originalFilename, filepath: textPath, size: byteCount }] : []);
    const resolvedFilename = originalFilename || (resolvedFiles.length > 0 ? resolvedFiles.map(f => f.filename).join(', ') : 'Documento');

    const newJob = {
      id: jobId,
      name: name,
      client: client || 'Interno',
      date: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
      createdAt: new Date().toISOString(),
      modelType: modelType,
      status: 'queued', // Immediate status
      progress: 5,
      uploadId: uploadId,
      selectedBriefings,
      steps: initialSteps,
      briefingStatus,
      originalFilename: resolvedFilename,
      files: resolvedFiles,
      validationFailed: false,
      validationStatus: '',
      missingInfo: [],
      resultIds: [],
      retriesCount: 0,
      recoveredFailuresCount: 0,
      chunkDurations: {},
      consolidationDuration: null,
      masterAnalysisDuration: null,
      resumesCount: 0,
      workerStatus: 'queued',
      stages: {
        chunksCompleted: false,
        consolidationCompleted: false,
        masterAnalysisCompleted: false
      },
      stageLocks: initialStageLocks,
      processingLock: false,
      processingLockTimestamp: null,
      retryCount: 0,
      nextRetryAt: null,
      currentStage: 'chunk_processing',
      currentChunk: null,
      completedChunks: [],
      
      briefingCommercialRunning: false,
      briefingCommercialCompleted: false,
      briefingTrafficRunning: false,
      briefingTrafficCompleted: false,
      briefingStrategicRunning: false,
      briefingStrategicCompleted: false,
      briefingCRMRunning: false,
      briefingCRMCompleted: false,
      briefingCopyRunning: false,
      briefingCopyCompleted: false,

      generatedBriefings: selected.reduce((acc, m) => {
        acc[m.id] = false;
        return acc;
      }, {}),
      logs: [
        { timestamp: new Date().toLocaleTimeString('pt-BR'), message: 'Documento recebido', status: 'success' },
        { timestamp: new Date().toLocaleTimeString('pt-BR'), message: 'Documento validado', status: 'success' },
        { timestamp: new Date().toLocaleTimeString('pt-BR'), message: 'Texto extraído', status: 'success' },
        { timestamp: new Date().toLocaleTimeString('pt-BR'), message: 'Job criado', status: 'success' },
        { timestamp: new Date().toLocaleTimeString('pt-BR'), message: 'Job salvo', status: 'success' }
      ],
      error: null,
      errorDetails: null
    };

    jobs[jobId] = newJob;
    writeBriefingJobs(jobs);
    console.log('[Backend] Job criado e salvo (queued) imediatamente');

    // Iniciar worker em background
    runBriefingJobInBackground(jobId);

    res.json({ jobId });

  } catch (err) {
    console.error('[Briefings Jobs API] Erro ao criar Job:', err);
    res.status(500).json({ error: 'Erro interno ao iniciar a tarefa de briefing.' });
  }
});

// Listar todos os jobs
router.get('/api/briefings/jobs', (req, res) => {
  console.log('[Backend] Entrou em GET /api/briefings/jobs');
  try {
    checkAndReleaseOrphanLocksForAll();

    if (fs.existsSync('./data')) {
      console.log('[Backend] Diretório encontrado');
    }
    if (fs.existsSync(BRIEFING_JOBS_FILE)) {
      console.log('[Backend] Arquivo de jobs encontrado');
    }
    const jobs = readBriefingJobs();
    
    // LOGS COMPLETOS EXIGIDOS:
    const jobValues = Object.values(jobs);
    console.log('[Jobs]');
    console.log('Quantidade total de registros:', jobValues.length);
    
    jobValues.forEach((item, index) => {
      console.log('[Jobs]');
      console.log('Index:', index);
      console.log('Tipo:\n' + typeof item);
      console.log('Valor completo:\n' + JSON.stringify(item));
      console.log('Status:\n' + (item?.status));
      console.log('ID:\n' + (item?.id));
    });

    // Proteção permanente
    const validJobs = jobValues.filter(job => job !== null && typeof job === 'object' && job.hasOwnProperty('id') && job.hasOwnProperty('status'));

    console.log('[Backend] JSON carregado');
    console.log(`[Backend] Total de jobs carregados: ${validJobs.length}`);
    res.json(validJobs);
    console.log('[Backend] Resposta enviada ao frontend');
  } catch (err) {
    const stack = err.stack || '';
    const lineMatch = stack.match(/server_briefings\.js:(\d+):/);
    const line = lineMatch ? lineMatch[1] : 'Desconhecida';
    
    console.error('Arquivo:\nserver_briefings.js');
    console.error(`Linha:\n${line}`);
    console.error(`Erro:\n${err.message || String(err)}`);
    console.error(`Stack:\n${stack}`);

    res.status(500).json({ error: 'Erro ao listar jobs de briefings.' });
  }
});

// Obter detalhes de um job específico
router.get('/api/briefings/jobs/:id', (req, res) => {
  try {
    checkAndReleaseOrphanLocks(req.params.id);
    const jobs = readBriefingJobs();
    const job = jobs[req.params.id];
    if (!job) {
      return res.status(404).json({ error: 'Tarefa não encontrada.' });
    }
    res.json(job);
  } catch (err) {
    res.status(500).json({ error: 'Erro ao obter detalhes da tarefa.' });
  }
});

// Deletar um log de job específico
router.delete('/api/briefings/jobs/:id', (req, res) => {
  try {
    const jobs = readBriefingJobs();
    if (!jobs[req.params.id]) {
      return res.status(404).json({ error: 'Tarefa não encontrada para exclusão.' });
    }
    delete jobs[req.params.id];
    writeBriefingJobs(jobs);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao excluir log da tarefa.' });
  }
});

// Limpar histórico de jobs finalizados ou falhos
router.post('/api/briefings/jobs/clear', (req, res) => {
  try {
    const jobs = readBriefingJobs();
    const activeJobs = {};
    Object.keys(jobs).forEach(id => {
      const job = jobs[id];
      console.log('[Jobs] item:', job);
      if (job !== null && typeof job === 'object' && job.hasOwnProperty('id') && job.hasOwnProperty('status')) {
        if (job.status === 'processing' || job.status === 'queued') {
          activeJobs[id] = job;
        }
      }
    });
    writeBriefingJobs(activeJobs);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: 'Erro ao limpar fila de processamentos.' });
  }
});

// ── ROTAS DE BRIEFINGS SALVOS NA BIBLIOTECA ──

// Listar todos os briefings da biblioteca
router.get('/api/briefings', (req, res) => {
  try {
    const briefings = readBriefings();
    res.json(Object.values(briefings));
  } catch (error) {
    console.error('[Briefing Backend] Erro ao obter briefings:', error);
    res.status(500).json({ error: 'Erro ao ler a biblioteca de briefings.' });
  }
});

// Obter um briefing específico
router.get('/api/briefings/:id', (req, res) => {
  try {
    const briefings = readBriefings();
    const briefing = briefings[req.params.id];
    if (!briefing) {
      return res.status(404).json({ error: 'Briefing não encontrado.' });
    }
    res.json(briefing);
  } catch (error) {
    console.error('[Briefing Backend] Erro ao buscar briefing:', error);
    res.status(500).json({ error: 'Erro ao buscar dados do briefing.' });
  }
});

// Atualizar/Editar um briefing manualmente
router.put('/api/briefings/:id', (req, res) => {
  try {
    const briefings = readBriefings();
    const briefingId = req.params.id;
    if (!briefings[briefingId]) {
      return res.status(404).json({ error: 'Briefing não encontrado para atualização.' });
    }

    const { name, client, content } = req.body;
    briefings[briefingId] = {
      ...briefings[briefingId],
      name: name || briefings[briefingId].name,
      client: client || briefings[briefingId].client,
      content: content !== undefined ? content : briefings[briefingId].content
    };

    writeBriefings(briefings);
    console.log(`[Briefing Backend] Briefing atualizado: ${briefingId}`);
    res.json(briefings[briefingId]);

  } catch (error) {
    console.error('[Briefing Backend] Erro ao atualizar briefing:', error);
    res.status(500).json({ error: 'Erro ao atualizar dados do briefing.' });
  }
});

// Duplicar um briefing existente
router.post('/api/briefings/:id/duplicate', (req, res) => {
  try {
    const briefings = readBriefings();
    const sourceBriefing = briefings[req.params.id];
    if (!sourceBriefing) {
      return res.status(404).json({ error: 'Briefing de origem não encontrado.' });
    }

    const newId = 'briefing-' + Date.now();
    const duplicatedBriefing = {
      ...sourceBriefing,
      id: newId,
      name: `${sourceBriefing.name} (Cópia)`,
      date: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })
    };

    briefings[newId] = duplicatedBriefing;
    writeBriefings(briefings);

    console.log(`[Briefing Backend] Briefing duplicado: ${req.params.id} -> ${newId}`);
    res.json(duplicatedBriefing);

  } catch (error) {
    console.error('[Briefing Backend] Erro ao duplicar briefing:', error);
    res.status(500).json({ error: 'Erro ao duplicar briefing.' });
  }
});

// Excluir um briefing
router.delete('/api/briefings/:id', (req, res) => {
  try {
    const briefings = readBriefings();
    const briefingId = req.params.id;
    if (!briefings[briefingId]) {
      return res.status(404).json({ error: 'Briefing não encontrado para exclusão.' });
    }

    delete briefings[briefingId];
    writeBriefings(briefings);

    console.log(`[Briefing Backend] Briefing deletado: ${briefingId}`);
    res.json({ success: true, message: 'Briefing excluído com sucesso.' });

  } catch (error) {
    console.error('[Briefing Backend] Erro ao deletar briefing:', error);
    res.status(500).json({ error: 'Erro ao excluir o briefing.' });
  }
});

function formatDateTime(date) {
  const day = String(date.getDate()).padStart(2, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const year = date.getFullYear();
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');
  return `${day}/${month}/${year} ${hours}:${minutes}`;
}

function getBriefingStageAndPendingType(mType) {
  if (mType === 'Gerar Dossiê Completo') {
    return { stage: 'briefing_dossier', type: 'dossier' };
  }
  const clean = mType.replace(/^\d+\s*-\s*Briefing\s*/, '').replace(/^\d+\s*-\s*/, '').trim();
  if (clean === 'Comercial') return { stage: 'briefing_comercial', type: 'comercial' };
  if (clean === 'Marketing') return { stage: 'briefing_marketing', type: 'marketing' };
  if (clean === 'Branding') return { stage: 'briefing_branding', type: 'branding' };
  if (clean === 'Tráfego Pago' || clean === 'Tráfego') return { stage: 'briefing_trafego', type: 'trafego' };
  if (clean === 'Website') return { stage: 'briefing_website', type: 'website' };
  return { stage: 'briefing_generic', type: 'generic' };
}

// ── SISTEMA DE RECUPERAÇÃO AUTOMÁTICA EM CASO DE REINÍCIO (Stage 12) ──
function clearAllLocksOnStartup() {
  try {
    const jobs = readBriefingJobs();
    let changed = false;
    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      if (job !== null && typeof job === 'object' && job.hasOwnProperty('id') && job.hasOwnProperty('status')) {
        if (job.processingLock === true || job.masterAnalysisRunning === true) {
          job.processingLock = false;
          job.masterAnalysisRunning = false;
          changed = true;
          const msg = '[Startup Recovery] Removendo trava residual após reinício do servidor.';
          console.log(`[Briefing Job ${jobId}] ${msg}`);
          job.logs = job.logs || [];
          job.logs.push({
            timestamp: new Date().toLocaleTimeString('pt-BR'),
            message: msg,
            status: 'info'
          });
        }
      }
    });
    if (changed) {
      writeBriefingJobs(jobs);
    }
  } catch (err) {
    console.error('[Startup Recovery] Erro ao limpar travas residuais no startup:', err);
  }
}

function resumeInterruptedJobs() {
  try {
    // 1. Release any orphan locks first.
    checkAndReleaseOrphanLocksForAll();

    // 2. Read the latest jobs state from disk.
    const jobs = readBriefingJobs();
    let updated = false;

    Object.keys(jobs).forEach(jobId => {
      const job = jobs[jobId];
      if (job !== null && typeof job === 'object' && job.hasOwnProperty('id') && job.hasOwnProperty('status')) {
        
        // Skip resumption if in waiting state and nextRetryAt has not been reached yet
        if (['waiting_quota', 'waiting_connection', 'waiting_provider'].includes(job.status)) {
          if (!job.nextRetryAt) {
            job.nextRetryAt = Date.now() + 60 * 1000;
            jobs[jobId].nextRetryAt = job.nextRetryAt;
            updated = true;
            console.log(`[Resume Scheduler] Job ${jobId} em estado de espera sem nextRetryAt. Agendado fallback para daqui a 1 minuto.`);
            return;
          }
          if (Date.now() < new Date(job.nextRetryAt).getTime()) {
            const formattedRetryTime = formatDateTime(new Date(job.nextRetryAt));
            console.log(`[Resume Scheduler] Retomada suspensa para o job ${jobId} (${job.status}). Aguardando tempo programado (nextRetryAt: ${formattedRetryTime}).`);
            return;
          }
        }

        // Skip resumption if nextRetryAt is set and not yet reached (general check)
        if (job.nextRetryAt && Date.now() < new Date(job.nextRetryAt).getTime()) {
          const formattedRetryTime = formatDateTime(new Date(job.nextRetryAt));
          console.log(`[Resume Scheduler] Retomada ignorada para o job ${jobId}. Aguardando tempo de retry (nextRetryAt: ${formattedRetryTime}).`);
          return;
        }

        // Skip resumption if processingLock === true or masterAnalysisRunning === true.
        if (job.processingLock === true || job.masterAnalysisRunning === true) {
          console.log(`[Resume Lock] Retomada ignorada para o job ${jobId}. (Lock ativo: processingLock=${job.processingLock}, masterAnalysisRunning=${job.masterAnalysisRunning})`);
          return;
        }

        if (['processing', 'queued', 'waiting_quota', 'waiting_retry', 'waiting_connection', 'waiting_provider'].includes(job.status)) {
          if (global.activeBriefingJobs.has(jobId)) {
            console.log(`[Resume] Job ${jobId} já ativo na memória. Retomada ignorada.`);
            return;
          }
          console.log(`\n[Backup System] Retomando tarefa de briefing interrompida/aguardando: ${jobId}`);
          
          const timestamp = new Date().toLocaleTimeString('pt-BR');
          job.logs = job.logs || [];
          job.logs.push({
            timestamp,
            message: `[Sistema] Retomando processamento do estágio: ${job.currentStage || 'chunk_processing'}`,
            status: 'info'
          });

          job.resumesCount = (job.resumesCount || 0) + 1;
          job.status = 'queued';
          jobs[jobId] = job;
          updated = true;

          runBriefingJobInBackground(jobId);
        }
      }
    });

    if (updated) {
      writeBriefingJobs(jobs);
    }
  } catch (error) {
    console.error('[Backup System] Erro ao retomar tarefas de briefings no startup/scheduler:', error);
  }
}

function migrateJobsFileIfCorrupted() {
  try {
    if (!fs.existsSync(BRIEFING_JOBS_FILE)) {
      return;
    }
    const data = fs.readFileSync(BRIEFING_JOBS_FILE, 'utf8');
    if (!data.trim()) {
      return;
    }
    const parsed = JSON.parse(data);
    if (parsed && typeof parsed === 'object' && parsed.hasOwnProperty('id') && parsed.hasOwnProperty('status')) {
      const jobId = parsed.id;
      const migrated = {
        [jobId]: parsed
      };
      fs.writeFileSync(BRIEFING_JOBS_FILE, JSON.stringify(migrated, null, 2), 'utf8');
      console.log('[Jobs] Migração executada');
      console.log(`[Jobs] banco briefing_jobs.json recuperado com sucesso. Job migrado: ${jobId}`);
    } else {
      console.log('[Jobs] Estrutura validada');
    }
  } catch (err) {
    console.error('[Jobs] Erro na verificação/migração de briefing_jobs.json:', err);
  }
}

// Executar verificação e retomada de tarefas no startup do módulo
setTimeout(() => {
  console.log(`\n[Config]\nGEMINI_RATE_LIMIT_MODE=${process.env.GEMINI_RATE_LIMIT_MODE === 'true' ? 'true' : 'false'}\n`);
  console.log('[Jobs] Proteção contra sobrescrita ativa');
  migrateJobsFileIfCorrupted();
  clearAllLocksOnStartup();
  resumeInterruptedJobs();
  
  // Scheduler periódico executando a cada 30 segundos
  setInterval(() => {
    resumeInterruptedJobs();
  }, 30000);
}, 1000);
