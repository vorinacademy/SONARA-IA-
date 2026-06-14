export interface Briefing {
  id: string;
  name: string;
  client: string;
  date: string;
  modelUsed: string;
  status: 'processing' | 'completed' | 'failed';
  documentOriginal: string;
  content: string;
}

export interface MasterAnalysis {
  empresa: string;
  segmento: string;
  publico_alvo: string;
  produtos: string[];
  servicos: string[];
  objetivos: string[];
  desafios: string[];
  oportunidades: string[];
  posicionamento: string;
  observacoes: string[];
}

export interface JobLog {
  timestamp: string;
  message: string;
  status: 'info' | 'success' | 'failed' | 'warning' | 'pending' | 'running';
  duration?: string;
}

export interface BriefingJob {
  id: string;
  name: string;
  client: string;
  date: string;
  modelType: string;
  status: 'processing' | 'completed' | 'failed' | 'waiting_quota' | 'queued';
  progress: number;
  steps: {
    id: string;
    label: string;
    status: 'pending' | 'running' | 'success' | 'failed' | 'warning';
  }[];
  originalFilename: string;
  validationFailed: boolean;
  validationStatus: string;
  missingInfo: string[];
  resultIds: string[];
  logs?: JobLog[];
  briefingStatus?: Record<string, string>;
  error?: string | null;
  errorDetails?: string | null;
  quotaWait?: {
    waiting: boolean;
    secondsRemaining: number;
    nextAttemptTime: string;
    attempt: number;
  };
  blockType?: 'DAILY_QUOTA_EXCEEDED' | 'RATE_LIMIT';
  quotaType?: 'daily' | 'temporary';
  resumeAfter?: number;
  currentStage?: 'chunk_processing' | 'consolidation' | 'master_analysis' | 'briefing_comercial' | 'briefing_marketing' | 'briefing_branding' | 'briefing_trafego' | 'briefing_website' | 'completed';
  pendingBriefingType?: 'comercial' | 'marketing' | 'branding' | 'trafego' | 'website';
  estimatedTokens?: number;
  geminiCalls?: number;
  totalChunks?: number;
  totalJobTime?: string;
  briefingDurations?: Record<string, string>;
  consolidationDuration?: string | null;
  masterAnalysisDuration?: string | null;
  retriesCount?: number;
  recoveredFailuresCount?: number;
  chunkDurations?: Record<string, string>;
  resumesCount?: number;
  workerStatus?: string;
  masterAnalysisCompact?: any;
  generatedBriefings?: Record<string, boolean>;
  stages?: {
    chunksCompleted?: boolean;
    consolidationCompleted?: boolean;
    masterAnalysisCompleted?: boolean;
  };
}

export interface UploadedDocResponse {
  filename: string;
  filepath: string;
  size: number;
  uploadId: string;
}

export function getApiUrl(path: string): string {
  // 1. Variável de ambiente configurada explicitamente (Vite ou Next.js)
  const envUrl = import.meta.env.VITE_API_URL || (import.meta.env as any).NEXT_PUBLIC_API_URL;
  if (envUrl) {
    return `${envUrl.replace(/\/$/, '')}${path}`;
  }
  
  const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
  if (isLocalhost) {
    return path;
  }
  
  // 2. Se estiver rodando no Vercel (onde o backend Express não roda diretamente no mesmo domínio)
  const isVercel = window.location.hostname.endsWith('.vercel.app');
  if (isVercel) {
    // Fallback para o backend local rodando na máquina do desenvolvedor
    return `http://localhost:3001${path}`;
  }
  
  // 3. Caso contrário (Unified hosting como Railway/Render onde front e back compartilham o mesmo domínio)
  return path;
}

// Obter todos os briefings da biblioteca
export async function getBriefings(): Promise<Briefing[]> {
  const response = await fetch(getApiUrl('/api/briefings'));
  if (!response.ok) {
    throw new Error('Falha ao carregar biblioteca de briefings.');
  }
  return response.json();
}

// Obter um briefing específico
export async function getBriefingById(id: string): Promise<Briefing> {
  const response = await fetch(getApiUrl(`/api/briefings/${id}`));
  if (!response.ok) {
    throw new Error('Falha ao carregar briefing.');
  }
  return response.json();
}

// Upload do documento (PDF/DOCX/TXT/MD) e extração do texto
export async function uploadDocument(file: File): Promise<UploadedDocResponse> {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(getApiUrl('/api/briefings/upload'), {
    method: 'POST',
    body: formData,
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    let msg = errData.error || 'Falha no envio e processamento do documento.';
    if (errData.stack) {
      msg = `${msg}\n\n[Detalhes de Diagnóstico]\nEtapa: ${errData.stage}\nArquivo: ${errData.fileName}\nTipo: ${errData.fileType}\nStack:\n${errData.stack}`;
    }
    const errorObj = new Error(msg) as any;
    errorObj.status = response.status;
    errorObj.details = errData;
    throw errorObj;
  }

  return response.json();
}

// ── APIS DE CONTROLE DE JOBS (PROCESSAMENTO EM BACKGROUND) ──

// Iniciar uma tarefa de briefing em background
export async function startBriefingJob(params: {
  uploadId: string;
  modelType: string;
  name: string;
  client: string;
  originalFilename?: string;
}): Promise<{ jobId: string }> {
  const response = await fetch(getApiUrl('/api/briefings/jobs'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(params),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    const errorObj = new Error(errData.error || 'Falha ao iniciar processamento do briefing.') as any;
    errorObj.status = response.status;
    throw errorObj;
  }

  return response.json();
}

// Obter todas as tarefas
export async function getBriefingJobs(): Promise<BriefingJob[]> {
  const response = await fetch(getApiUrl('/api/briefings/jobs'));
  if (!response.ok) {
    throw new Error('Falha ao carregar lista de tarefas.');
  }
  return response.json();
}

// Obter detalhes de uma tarefa
export async function getBriefingJobById(id: string): Promise<BriefingJob> {
  const response = await fetch(getApiUrl(`/api/briefings/jobs/${id}`));
  if (!response.ok) {
    throw new Error('Falha ao carregar status da tarefa.');
  }
  return response.json();
}

// Excluir log de uma tarefa
export async function deleteBriefingJob(id: string): Promise<void> {
  const response = await fetch(getApiUrl(`/api/briefings/jobs/${id}`), {
    method: 'DELETE',
  });
  if (!response.ok) {
    throw new Error('Falha ao excluir tarefa.');
  }
}

// Limpar tarefas finalizadas/com falha
export async function clearBriefingJobs(): Promise<void> {
  const response = await fetch(getApiUrl('/api/briefings/jobs/clear'), {
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error('Falha ao limpar histórico de tarefas.');
  }
}

// Atualizar/Salvar edições manuais no briefing
export async function updateBriefing(
  id: string,
  updates: { name?: string; client?: string; content?: string }
): Promise<Briefing> {
  const response = await fetch(getApiUrl(`/api/briefings/${id}`), {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(updates),
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Falha ao atualizar o briefing.');
  }

  return response.json();
}

// Duplicar briefing existente
export async function duplicateBriefing(id: string): Promise<Briefing> {
  const response = await fetch(getApiUrl(`/api/briefings/${id}/duplicate`), {
    method: 'POST',
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Falha ao duplicar o briefing.');
  }

  return response.json();
}

// Excluir um briefing
export async function deleteBriefing(id: string): Promise<void> {
  const response = await fetch(getApiUrl(`/api/briefings/${id}`), {
    method: 'DELETE',
  });

  if (!response.ok) {
    const errData = await response.json().catch(() => ({}));
    throw new Error(errData.error || 'Falha ao excluir o briefing.');
  }
}

// Obter modelos de briefing configurados no backend
export async function getBriefingModels(): Promise<any[]> {
  const response = await fetch(getApiUrl('/api/briefings/models'));
  if (!response.ok) {
    throw new Error('Falha ao obter os modelos de briefing.');
  }
  return response.json();
}
