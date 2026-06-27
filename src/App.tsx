import { useState, useEffect, useRef } from 'react';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { Dashboard } from './components/Dashboard';
import { AudioRecorder } from './components/AudioRecorder';
import { AudioUploader } from './components/AudioUploader';
import { TranscriptionDetail } from './components/TranscriptionDetail';
import { BrandCustomizer } from './components/BrandCustomizer';
// import { BriefingsModule } from './components/BriefingsModule';
import { LandingPage } from './components/LandingPage';
import type { BrandConfig, Meeting, MeetingDetail, TranscriptionJob } from './types';
import { mockMeetings, mockMeetingDetails } from './utils/mockData';
import { saveJob, getJob, getAllJobs, deleteJob } from './utils/indexedDB';
import { adjustChunkTranscriptTimestamps } from './utils/audioProcessor';
import { getApiUrl } from './utils/apiUrl';
import { Loader2 } from 'lucide-react';
import * as transcriptionApi from './utils/transcriptionApi';

// Chaves para LocalStorage
const BRAND_STORAGE_KEY = 'vorin_brand_config';
const MEETINGS_LIST_KEY = 'vorin_meetings_list';
const MEETINGS_DETAILS_KEY = 'vorin_meetings_details';

const ENABLE_BRIEFINGS = false;

function App() {
  const [showLanding, setShowLanding] = useState<boolean>(true);
  const [currentTab, setCurrentTab] = useState<string>('dashboard');
  const [isOpenMobile, setIsOpenMobile] = useState<boolean>(false);
  const [selectedMeetingId, setSelectedMeetingId] = useState<string | null>(null);
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);

  // Estados do Gerenciador de Transcrições em Segundo Plano
  const [activeJobs, setActiveJobs] = useState<TranscriptionJob[]>([]);
  const activeXHRs = useRef<Record<string, XMLHttpRequest>>({});
  const lastProgressUpdate = useRef<Record<string, number>>({});

  // 1. Estado da Identidade Visual da Marca
  const [brandConfig, setBrandConfig] = useState<BrandConfig>(() => {
    const cached = localStorage.getItem(BRAND_STORAGE_KEY);
    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        // Migrar cores legadas para a identidade visual do design system VORIN
        const oldColors = ['purple', 'violet', 'indigo', 'pink'];
        if (oldColors.includes(parsed.accentColor)) {
          parsed.accentColor = 'petroleo';
        }
        if (parsed.companyName === 'Vorin Transcribe') {
          parsed.companyName = 'Sonara AI';
        }
        return parsed;
      } catch (e) {
        console.error('Erro ao ler marca do cache:', e);
      }
    }
    return {
      companyName: 'Sonara AI',
      accentColor: 'petroleo'
    };
  });

  // 2. Estado da Lista de Reuniões
  const [meetings, setMeetings] = useState<Meeting[]>([]);

  // 3. Estado do Dicionário de Detalhes de Reuniões
  const [meetingDetails, setMeetingDetails] = useState<Record<string, MeetingDetail>>({});

  // Salvar marca no LocalStorage
  useEffect(() => {
    localStorage.setItem(BRAND_STORAGE_KEY, JSON.stringify(brandConfig));
  }, [brandConfig]);

  const [isLoadingLibrary, setIsLoadingLibrary] = useState(true);

  useEffect(() => {
    const initLibrary = async () => {
      try {
        setIsLoadingLibrary(true);
        
        // 1. Verificar se há dados para migrar no LocalStorage
        const localListStr = localStorage.getItem(MEETINGS_LIST_KEY);
        const localDetailsStr = localStorage.getItem(MEETINGS_DETAILS_KEY);
        
        if (localListStr && localDetailsStr) {
          try {
            const localList = JSON.parse(localListStr) as Meeting[];
            const localDetails = JSON.parse(localDetailsStr) as Record<string, MeetingDetail>;
            
            const itemsToMigrate = localList.map(m => localDetails[m.id]).filter(Boolean);
            
            if (itemsToMigrate.length > 0) {
              console.log(`[Migration] Iniciando migração de ${itemsToMigrate.length} itens do localStorage...`);
              for (const detail of itemsToMigrate) {
                try {
                  const itemToSave = {
                    ...detail,
                    audioName: detail.title,
                    transcription: detail.transcript ? detail.transcript.map(t => t.text).join(' ') : '',
                    favorite: detail.favorite || false,
                    tags: detail.tags || [],
                    metadata: {}
                  };
                  await transcriptionApi.saveLibrary(itemToSave as any);
                } catch (migrateErr) {
                  console.warn(`[Migration] Erro ao migrar item ${detail.id}:`, migrateErr);
                }
              }
              console.log('[Migration] Migração finalizada com sucesso!');
            }
          } catch (e) {
            console.error('[Migration] Falha ao processar migração de dados:', e);
          } finally {
            localStorage.removeItem(MEETINGS_LIST_KEY);
            localStorage.removeItem(MEETINGS_DETAILS_KEY);
            localStorage.removeItem('transcriptions');
            localStorage.removeItem('history');
          }
        }
        
        // 2. Carregar biblioteca do backend
        const data = await transcriptionApi.loadLibrary();
        
        setMeetings(data.map(item => ({
          id: item.id,
          title: item.title,
          date: item.date,
          duration: item.duration,
          type: item.type,
          status: item.status,
          fileSize: item.fileSize,
          audioUrl: item.audioUrl
        })));
        
        const detailsMap: Record<string, MeetingDetail> = {};
        data.forEach(item => {
          detailsMap[item.id] = item;
        });
        setMeetingDetails(detailsMap);
      } catch (err) {
        console.error('Erro ao carregar biblioteca do backend, iniciando em modo offline:', err);
        // Fallback offline: carregar mocks para não crashar
        setMeetings(mockMeetings);
        setMeetingDetails(mockMeetingDetails);
      } finally {
        setIsLoadingLibrary(false);
      }
    };
    
    initLibrary();
  }, []);

  // Adicionar uma nova reunião (chamado após gravar ou subir áudio)
  const handleAddNewMeeting = async (newDetail: MeetingDetail, shouldRedirect = true) => {
    // 1. Criar o cabeçalho resumido da reunião
    const newSummary: Meeting = {
      id: newDetail.id,
      title: newDetail.title,
      date: newDetail.date,
      duration: newDetail.duration,
      type: newDetail.type,
      status: newDetail.status,
      fileSize: newDetail.fileSize
    };

    // 2. Atualizar estados
    setMeetings((prev) => {
      if (prev.some(m => m.id === newSummary.id)) return prev;
      return [newSummary, ...prev];
    });
    setMeetingDetails((prev) => {
      if (prev[newDetail.id]) return prev;
      return {
        ...prev,
        [newDetail.id]: newDetail
      };
    });

    // 3. Persistir no backend
    try {
      const itemToSave = {
        ...newDetail,
        audioName: newDetail.title,
        transcription: newDetail.transcript ? newDetail.transcript.map(t => t.text).join(' ') : '',
        favorite: newDetail.favorite || false,
        tags: newDetail.tags || [],
        metadata: {}
      };
      await transcriptionApi.saveLibrary(itemToSave as any);
    } catch (err) {
      console.warn('[Storage Warning] Falha ao salvar no backend:', err);
    }

    // 4. Redirecionar para visualizar a nova reunião se solicitado (mas apenas se não estiver gravando áudio)
    if (shouldRedirect && !isRecordingAudio) {
      setSelectedMeetingId(newDetail.id);
    }
  };

  // Renomear uma reunião e sincronizar no backend
  const handleRenameMeeting = async (id: string, newTitle: string) => {
    setMeetings(prev => prev.map(m => m.id === id ? { ...m, title: newTitle } : m));
    setMeetingDetails(prev => {
      if (prev[id]) {
        return {
          ...prev,
          [id]: { ...prev[id], title: newTitle }
        };
      }
      return prev;
    });

    try {
      await transcriptionApi.updateItem(id, { title: newTitle });
    } catch (err) {
      console.error('Erro ao renomear reunião no backend:', err);
    }
  };

  // Excluir reunião
  const handleDeleteMeeting = async (id: string) => {
    const confirmDelete = window.confirm("Deseja realmente excluir esta transcrição?");
    if (!confirmDelete) return;

    setMeetings(prev => prev.filter(m => m.id !== id));
    setMeetingDetails(prev => {
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    if (selectedMeetingId === id) {
      setSelectedMeetingId(null);
    }

    try {
      await transcriptionApi.deleteItem(id);
    } catch (err) {
      console.error('Erro ao excluir transcrição no backend:', err);
    }
  };

  // Favoritar / Desfavoritar
  const handleToggleFavorite = async (id: string) => {
    try {
      const isFavorite = !meetingDetails[id]?.favorite;
      setMeetingDetails(prev => {
        if (prev[id]) {
          return {
            ...prev,
            [id]: { ...prev[id], favorite: isFavorite }
          };
        }
        return prev;
      });

      await transcriptionApi.favoriteItem(id, isFavorite);
    } catch (err) {
      console.error('Erro ao favoritar no backend:', err);
    }
  };

  // ── SISTEMA DE PROCESSAMENTO DE ÁUDIO EM SEGUNDO PLANO ──

  const activeJobsRef = useRef<TranscriptionJob[]>([]);

  // Sincronizar a ref com o estado para evitar recriação de timers no useEffect de polling
  useEffect(() => {
    activeJobsRef.current = activeJobs;
  }, [activeJobs]);

  const updateJobInStateOnly = (jobId: string, updates: Partial<TranscriptionJob>) => {
    setActiveJobs(prev => prev.map(job => {
      if (job.id === jobId) {
        return { ...job, ...updates };
      }
      return job;
    }));
  };

  const updateJobInStateAndDB = async (jobId: string, updates: Partial<TranscriptionJob>) => {
    // Atualiza o estado em memória imediatamente
    setActiveJobs(prev => prev.map(job => {
      if (job.id === jobId) {
        return { ...job, ...updates };
      }
      return job;
    }));
    
    // Salva de forma assíncrona no IndexedDB
    try {
      const currentFromDB = await getJob(jobId);
      if (currentFromDB) {
        await saveJob({
          ...currentFromDB,
          ...updates
        });
      } else {
        // Se por algum motivo o job sumiu do DB, tenta montar um a partir do estado atualizado
        setActiveJobs(prev => {
          const currentJob = prev.find(j => j.id === jobId);
          if (currentJob) {
            saveJob(currentJob).catch(dbErr => console.error('Erro ao salvar job restaurado no DB:', dbErr));
          }
          return prev;
        });
      }
    } catch (err) {
      console.error('Erro ao salvar atualização de job no IndexedDB:', err);
    }
  };

  // Loop de polling para atualizar jobs ativos do backend
  useEffect(() => {
    const pollInterval = setInterval(async () => {
      // Usar a ref para ler activeJobs mais recente sem causar re-criação do interval
      const currentJobs = activeJobsRef.current;
      const jobsToPoll = currentJobs.filter(
        job => job.status !== 'completed' && job.status !== 'failed' && !job.id.startsWith('temp-')
      );

      if (jobsToPoll.length === 0) return;

      for (const job of jobsToPoll) {
        try {
          const response = await fetch(getApiUrl(`/api/jobs/${job.id}`));
          if (response.ok) {
            const serverJob = await response.json();
            
            // Otimização: Só atualiza o estado se houver mudança de fato
            const statusChanged = serverJob.status !== job.status;
            const progressChanged = serverJob.currentChunkIndex !== job.currentChunkIndex || 
                                    JSON.stringify(serverJob.chunks) !== JSON.stringify(job.chunks);
            const errorChanged = serverJob.error !== job.error;
            const logsChanged = JSON.stringify(serverJob.logs) !== JSON.stringify(job.logs);
            const summaryIndexChanged = serverJob.currentSummaryIndex !== job.currentSummaryIndex;
            const rateLimitChanged = serverJob.rateLimitResumeTime !== job.rateLimitResumeTime;
            
            if (statusChanged || progressChanged || errorChanged || logsChanged || summaryIndexChanged || rateLimitChanged) {
              if (serverJob.status === 'completed') {
                if (serverJob.result) {
                  handleAddNewMeeting(serverJob.result, true);
                }
                // Limpar no IndexedDB e no estado
                await deleteJob(job.id);
                setActiveJobs(prev => prev.filter(j => j.id !== job.id));
              } else {
                await updateJobInStateAndDB(job.id, {
                  status: serverJob.status,
                  duration: serverJob.duration,
                  durationSeconds: serverJob.durationSeconds,
                  currentChunkIndex: serverJob.currentChunkIndex,
                  totalChunks: serverJob.totalChunks,
                  chunks: serverJob.chunks,
                  error: serverJob.error,
                  errorStage: serverJob.errorStage,
                  errorDetails: serverJob.errorDetails,
                  rateLimitResumeTime: serverJob.rateLimitResumeTime,
                  nextAttemptTime: serverJob.nextAttemptTime,
                  currentSummaryIndex: serverJob.currentSummaryIndex,
                  totalSummaries: serverJob.totalSummaries,
                  logs: serverJob.logs,
                  rateLimitAttempts: serverJob.rateLimitAttempts
                });
              }
            }
          } else if (response.status === 404) {
            await updateJobInStateAndDB(job.id, {
              status: 'failed',
              errorStage: 'uploading',
              error: 'Tarefa não encontrada no servidor.',
              errorDetails: 'O job pode ter sido removido do servidor ou o backend foi reiniciado.'
            });
          }
        } catch (err: any) {
          console.error(`Erro ao consultar status do job ${job.id}:`, err);
        }
      }
    }, 1500);

    return () => clearInterval(pollInterval);
  }, []);

  const handleSaveWithoutSummary = async (jobId: string) => {
    try {
      const job = activeJobs.find(j => j.id === jobId);
      if (!job) {
        alert('Dados da reunião não encontrados no painel.');
        return;
      }

      // Consolidar a transcrição dos chunks concluídos até o momento
      const completedChunks = job.chunks.filter(c => c.status === 'completed');
      const fullText = completedChunks
        .map(c => c.text || '')
        .join(' ');

      if (!fullText.trim()) {
        alert('Nenhum fragmento de texto foi transcrito ainda. Não é possível salvar.');
        return;
      }

      const chunkDuration = 300; // 5 minutos por chunk
      let fullTranscript: any[] = [];
      job.chunks.forEach(c => {
        if (c.status === 'completed' && c.transcript) {
          const adjusted = adjustChunkTranscriptTimestamps(c.transcript, c.index * chunkDuration);
          fullTranscript = [...fullTranscript, ...adjusted];
        }
      });

      const audioUrl = getApiUrl(`/api/jobs/${job.id}/audio`);

      const finalMeeting: MeetingDetail = {
        id: `meet-${Date.now()}`,
        title: job.title + ' (Apenas Transcrição)',
        date: job.date,
        duration: job.duration === 'Calculando...' ? '00:00' : job.duration,
        type: job.type,
        status: 'completed',
        fileSize: job.fileSize,
        audioUrl,
        summary: 'Resumo automático indisponível. A transcrição completa foi salva e está disponível abaixo.',
        keyPoints: ['Resumo executivo indisponível devido a falha na API de Inteligência Artificial.'],
        actionItems: ['Revisar transcrição de áudio manualmente para identificar ações.'],
        transcript: fullTranscript
      };

      handleAddNewMeeting(finalMeeting);

      // Limpar IndexedDB e estado
      await deleteJob(jobId);
      setActiveJobs(prev => prev.filter(j => j.id !== jobId));
      alert(`Transcrição de "${job.title}" salva com sucesso sem sumário.`);
    } catch (e: any) {
      console.error('Erro ao salvar sem resumo:', e);
      alert('Falha ao salvar a transcrição localmente: ' + e.message);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    if (jobId.startsWith('temp-')) {
      const job = await getJob(jobId);
      if (job && job.audioBlob) {
        await deleteJob(jobId);
        setActiveJobs(prev => prev.filter(j => j.id !== jobId));
        const file = new File([job.audioBlob], job.title, { type: job.audioBlob.type });
        handleAddTranscriptionJob(file, job.title, job.type);
      }
      return;
    }

    try {
      await updateJobInStateAndDB(jobId, { 
        status: 'idle', 
        error: undefined, 
        errorStage: undefined, 
        errorDetails: undefined 
      });

      const response = await fetch(getApiUrl(`/api/jobs/${jobId}/retry`), { method: 'POST' });
      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || 'Falha ao retomar no servidor.');
      }
    } catch (err: any) {
      console.error(`Erro ao tentar retomar job ${jobId}:`, err);
      const job = await getJob(jobId);
      if (job && job.audioBlob) {
        const confirmReupload = confirm(
          'Não foi possível retomar no servidor. Deseja reenviar o arquivo original e reiniciar o processamento?'
        );
        if (confirmReupload) {
          await deleteJob(jobId);
          setActiveJobs(prev => prev.filter(j => j.id !== jobId));
          const file = new File([job.audioBlob], job.title, { type: job.audioBlob.type });
          handleAddTranscriptionJob(file, job.title, job.type);
        } else {
          await updateJobInStateAndDB(jobId, {
            status: 'failed',
            error: err.message || 'Falha ao retomar no servidor.',
            errorDetails: err.stack || String(err)
          });
        }
      } else {
        alert('Erro ao retomar tarefa: ' + err.message);
      }
    }
  };

  const handleCancelJob = async (jobId: string) => {
    if (activeXHRs.current[jobId]) {
      activeXHRs.current[jobId].abort();
      delete activeXHRs.current[jobId];
    }
    if (!jobId.startsWith('temp-')) {
      try {
        await fetch(getApiUrl(`/api/jobs/${jobId}`), { method: 'DELETE' });
      } catch (e) {
        console.error(`Erro ao deletar job ${jobId} do servidor:`, e);
      }
    }
    await deleteJob(jobId);
    setActiveJobs(prev => prev.filter(j => j.id !== jobId));
  };

  const handleAddTranscriptionJob = async (file: File, title: string, type: 'recording' | 'upload') => {
    const formatBytes = (bytes: number, decimals = 1) => {
      if (bytes === 0) return '0 Bytes';
      const k = 1024;
      const dm = decimals < 0 ? 0 : decimals;
      const sizes = ['Bytes', 'KB', 'MB', 'GB'];
      const i = Math.floor(Math.log(bytes) / Math.log(k));
      return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
    };

    const tempJobId = `temp-${Date.now()}`;
    const newJob: TranscriptionJob = {
      id: tempJobId,
      title: title || (type === 'recording' ? 'Gravação Presencial de Voz' : file.name.replace(/\.[^/.]+$/, "")),
      date: new Date().toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }),
      duration: 'Calculando...',
      durationSeconds: 0,
      fileSize: formatBytes(file.size),
      type,
      status: 'uploading',
      currentChunkIndex: 0,
      totalChunks: 0,
      chunks: [],
      audioBlob: file
    };

    await saveJob(newJob);
    setActiveJobs(prev => [...prev, newJob]);

    setCurrentTab('dashboard');
    setSelectedMeetingId(null);

    // Validação obrigatória da URL do backend em ambiente de produção
    if (import.meta.env.PROD && !import.meta.env.VITE_API_URL) {
      const payloadSummary = `File: ${file.name} (${formatBytes(file.size)}), Title: "${title}", Type: "${type}"`;
      updateJobInStateAndDB(tempJobId, {
        status: 'failed',
        errorStage: 'uploading',
        error: 'Erro de Configuração do Sistema.',
        errorDetails: `A URL do backend (VITE_API_URL) não foi configurada para o ambiente de produção.\nPor favor, defina a variável de ambiente VITE_API_URL no painel da Vercel.\nPayload: ${payloadSummary}`
      });
      return;
    }

    // Realizar healthcheck obrigatório antes do upload
    try {
      const healthRes = await fetch(getApiUrl('/api/health'));
      if (!healthRes.ok) {
        throw new Error(`Servidor respondeu com status HTTP ${healthRes.status}`);
      }
      const healthData = await healthRes.json();
      if (healthData.status !== 'ok' || !healthData.transcription) {
        throw new Error('Serviço de transcrição indisponível no backend.');
      }
    } catch (healthErr: any) {
      console.error('[Healthcheck Fail]', healthErr);
      const payloadSummary = `File: ${file.name} (${formatBytes(file.size)}), Title: "${title}", Type: "${type}"`;
      updateJobInStateAndDB(tempJobId, {
        status: 'failed',
        errorStage: 'uploading',
        error: 'Backend Offline ou Inacessível.',
        errorDetails: `Falha no Healthcheck pré-upload.\nEndpoint: GET ${getApiUrl('/api/health')}\nPayload: ${payloadSummary}\nErro: ${healthErr.message || String(healthErr)}`
      });
      return; // Interrompe o processo e impede o envio do XHR
    }

    const xhr = new XMLHttpRequest();
    activeXHRs.current[tempJobId] = xhr;

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const percent = Math.round((event.loaded / event.total) * 100);
        
        // Throttling progress updates to avoid React render spam (max once every 150ms)
        const now = Date.now();
        const lastUpdate = lastProgressUpdate.current[tempJobId] || 0;
        if (percent === 100 || percent === 0 || now - lastUpdate >= 150) {
          lastProgressUpdate.current[tempJobId] = now;
          const tempChunks = [{
            index: 0,
            status: 'uploading' as const,
            progress: percent
          }];
          updateJobInStateOnly(tempJobId, { chunks: tempChunks });
        }
      }
    };

    xhr.onload = async () => {
      delete activeXHRs.current[tempJobId];
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response = JSON.parse(xhr.responseText);
          const { jobId } = response;
          if (!jobId) {
            throw new Error('ID do trabalho não foi retornado pelo servidor.');
          }

          await deleteJob(tempJobId);

          const serverJobData: TranscriptionJob = {
            ...newJob,
            id: jobId,
            status: 'idle',
            chunks: []
          };

          setActiveJobs(prev => prev.map(job => job.id === tempJobId ? serverJobData : job));
          await saveJob(serverJobData);
        } catch (e: any) {
          console.error('[Upload] Resposta de upload inválida:', e);
          const payloadSummary = `File: ${file.name} (${formatBytes(file.size)}), Title: "${title}", Type: "${type}"`;
          updateJobInStateAndDB(tempJobId, {
            status: 'failed',
            errorStage: 'uploading',
            error: e.message || 'Erro ao iniciar job no backend.',
            errorDetails: `Endpoint: POST ${getApiUrl('/api/jobs/upload')}\nStatus: ${xhr.status} ${xhr.statusText}\nPayload: ${payloadSummary}\nResponse: ${xhr.responseText || '(Sem corpo de resposta)'}\nStack: ${e.stack || String(e)}`
          });
        }
      } else {
        let errDesc = `Erro de envio do áudio ao backend. Status HTTP: ${xhr.status}`;
        try {
          const err = JSON.parse(xhr.responseText);
          errDesc = err.error || errDesc;
        } catch (e) {}
        const payloadSummary = `File: ${file.name} (${formatBytes(file.size)}), Title: "${title}", Type: "${type}"`;
        updateJobInStateAndDB(tempJobId, {
          status: 'failed',
          errorStage: 'uploading',
          error: errDesc,
          errorDetails: `Endpoint: POST ${getApiUrl('/api/jobs/upload')}\nStatus: ${xhr.status} ${xhr.statusText}\nPayload: ${payloadSummary}\nResponse: ${xhr.responseText || '(Sem corpo de resposta)'}`
        });
      }
    };

    xhr.onerror = () => {
      delete activeXHRs.current[tempJobId];
      const payloadSummary = `File: ${file.name} (${formatBytes(file.size)}), Title: "${title}", Type: "${type}"`;
      updateJobInStateAndDB(tempJobId, {
        status: 'failed',
        errorStage: 'uploading',
        error: 'Erro de conexão ou rede.',
        errorDetails: `Não foi possível conectar ao servidor backend.\nEndpoint: POST ${getApiUrl('/api/jobs/upload')}\nPayload: ${payloadSummary}`
      });
    };

    xhr.onabort = () => {
      delete activeXHRs.current[tempJobId];
      const payloadSummary = `File: ${file.name} (${formatBytes(file.size)}), Title: "${title}", Type: "${type}"`;
      updateJobInStateAndDB(tempJobId, {
        status: 'failed',
        errorStage: 'uploading',
        error: 'Operação cancelada.',
        errorDetails: `O upload do arquivo foi abortado pelo usuário.\nEndpoint: POST ${getApiUrl('/api/jobs/upload')}\nPayload: ${payloadSummary}`
      });
    };

    xhr.open('POST', getApiUrl('/api/jobs/upload'));
    const fd = new FormData();
    fd.append('file', file);
    fd.append('title', title || file.name.replace(/\.[^/.]+$/, ""));
    fd.append('type', type);
    xhr.send(fd);
  };

  // Carregar/Retomar tarefas ativas do IndexedDB e do Backend ao iniciar o App
  useEffect(() => {
    const syncJobs = async () => {
      try {
        // 1. Obter todos os jobs locais do IndexedDB
        const localJobs = await getAllJobs();
        
        // 2. Obter todos os jobs do backend
        let serverJobs: Record<string, any> = {};
        try {
          const response = await fetch(getApiUrl('/api/jobs'));
          if (response.ok) {
            serverJobs = await response.json();
          }
        } catch (serverErr) {
          console.error('Falha ao buscar jobs do backend:', serverErr);
        }

        // Criar um mapa para os novos jobs ativos do estado
        const mergedActiveJobs: TranscriptionJob[] = [];
        
        // 3. Processar todos os jobs locais do IndexedDB
        for (const localJob of localJobs) {
          if (localJob.id.startsWith('temp-')) {
            // Um upload que estava em progresso no frontend antes do reload/crash
            // Como o XHR foi cancelado pelo navegador, esse job falhou no upload
            const failedTempJob: TranscriptionJob = {
              ...localJob,
              status: 'failed' as const,
              errorStage: 'uploading' as const,
              error: 'Upload interrompido.',
              errorDetails: 'O upload foi interrompido devido a um recarregamento ou fechamento do navegador. Você pode clicar em Retomar para reiniciar o envio.'
            };
            await saveJob(failedTempJob);
            mergedActiveJobs.push(failedTempJob);
            continue;
          }

          const serverJob = serverJobs[localJob.id];
          if (serverJob) {
            // O job existe no backend!
            if (serverJob.status === 'completed') {
              // Se já está concluído no servidor, processar a conclusão (sem redirecionar)
              if (serverJob.result) {
                handleAddNewMeeting(serverJob.result, false);
              }
              await deleteJob(localJob.id);
            } else if (serverJob.status === 'failed') {
              // Se falhou no servidor, atualizar o status local
              const failedJob: TranscriptionJob = {
                ...localJob,
                status: 'failed' as const,
                error: serverJob.error,
                errorStage: serverJob.errorStage,
                errorDetails: serverJob.errorDetails,
                currentChunkIndex: serverJob.currentChunkIndex,
                totalChunks: serverJob.totalChunks,
                chunks: serverJob.chunks
              };
              await saveJob(failedJob);
              mergedActiveJobs.push(failedJob);
            } else {
              // Job ativo em processamento no servidor! Sincronizar dados e manter blob local
              const activeJob: TranscriptionJob = {
                ...localJob,
                status: serverJob.status,
                duration: serverJob.duration,
                durationSeconds: serverJob.durationSeconds,
                currentChunkIndex: serverJob.currentChunkIndex,
                totalChunks: serverJob.totalChunks,
                chunks: serverJob.chunks,
                error: serverJob.error,
                errorStage: serverJob.errorStage,
                errorDetails: serverJob.errorDetails
              };
              await saveJob(activeJob);
              mergedActiveJobs.push(activeJob);
            }
          } else {
            // O job local não foi encontrado no backend (pode ter sido apagado ou concluído antes)
            // Se o status local já for completed ou failed, manter como está.
            // Se era ativo, mas sumiu do backend, marcar como falhado.
            if (localJob.status !== 'completed' && localJob.status !== 'failed') {
              const orphanedJob: TranscriptionJob = {
                ...localJob,
                status: 'failed' as const,
                error: 'Tarefa perdida no servidor.',
                errorDetails: 'O servidor backend não possui registro desta tarefa ativa. Pode ter sido reiniciado ou excluído.'
              };
              await saveJob(orphanedJob);
              mergedActiveJobs.push(orphanedJob);
            } else {
              mergedActiveJobs.push(localJob);
            }
          }
        }

        // 4. Adicionar jobs ativos do backend que NÃO estão no IndexedDB local
        Object.keys(serverJobs).forEach(serverJobId => {
          const serverJob = serverJobs[serverJobId];
          const existsLocally = localJobs.some(lj => lj.id === serverJobId);
          
          if (!existsLocally && serverJob.status !== 'completed' && serverJob.status !== 'failed') {
            const newActiveJob: TranscriptionJob = {
              id: serverJob.id,
              title: serverJob.title,
              date: serverJob.date,
              duration: serverJob.duration,
              durationSeconds: serverJob.durationSeconds,
              fileSize: serverJob.fileSize,
              type: serverJob.type,
              status: serverJob.status,
              currentChunkIndex: serverJob.currentChunkIndex,
              totalChunks: serverJob.totalChunks,
              chunks: serverJob.chunks,
              error: serverJob.error,
              errorStage: serverJob.errorStage,
              errorDetails: serverJob.errorDetails
            };
            saveJob(newActiveJob); // Salva no banco local
            mergedActiveJobs.push(newActiveJob);
          }
        });

        // 5. Sincronizar o estado do React com a lista de jobs
        setActiveJobs(mergedActiveJobs);
      } catch (err) {
        console.error('Erro ao sincronizar tarefas do IndexedDB e Backend:', err);
      }
    };
    
    syncJobs();
  }, []);

  const renderBriefings = () => {
    return (
      <div className="py-8 text-center text-brand-white-muted font-body">
        Módulo de Briefings desabilitado.
      </div>
    );
  };

  // Renderizar a tela ativa
  const renderContent = () => {
    // Se o usuário selecionou uma reunião específica para ver os detalhes
    if (selectedMeetingId) {
      const detail = meetingDetails[selectedMeetingId];
      if (detail) {
        return (
          <TranscriptionDetail 
            meeting={detail} 
            onBack={() => setSelectedMeetingId(null)}
            brandConfig={brandConfig}
            onRenameMeeting={handleRenameMeeting}
            onDeleteMeeting={handleDeleteMeeting}
            onToggleFavorite={handleToggleFavorite}
          />
        );
      }
    }

    switch (currentTab) {
      case 'dashboard':
        return (
          <Dashboard 
            meetings={meetings} 
            setCurrentTab={setCurrentTab}
            onSelectMeeting={(id) => setSelectedMeetingId(id)}
            brandConfig={brandConfig}
            activeJobs={activeJobs}
            onRetryJob={handleRetryJob}
            onCancelJob={handleCancelJob}
            onSaveWithoutSummary={handleSaveWithoutSummary}
            onDeleteMeeting={handleDeleteMeeting}
            onToggleFavorite={handleToggleFavorite}
          />
        );
      case 'record':
        return (
          <AudioRecorder 
            brandConfig={brandConfig}
            onStartTranscriptionJob={handleAddTranscriptionJob}
            onRecordingStateChange={setIsRecordingAudio}
          />
        );
      case 'upload':
        return (
          <AudioUploader 
            brandConfig={brandConfig}
            onStartTranscriptionJob={handleAddTranscriptionJob}
          />
        );
      case 'brand':
        return (
          <BrandCustomizer 
            brandConfig={brandConfig}
            setBrandConfig={setBrandConfig}
          />
        );
      case 'briefings':
        if (ENABLE_BRIEFINGS) {
          return renderBriefings();
        }
        return (
          <div className="py-8 text-center text-brand-white-muted font-body">
            Tela não encontrada.
          </div>
        );
      default:
        return (
          <div className="py-8 text-center text-brand-white-muted font-body">
            Tela não encontrada.
          </div>
        );
    }
  };

  if (showLanding) {
    return <LandingPage onEnter={() => setShowLanding(false)} />;
  }

  if (isLoadingLibrary) {
    return (
      <div className="min-h-screen bg-brand-black-pure text-white flex flex-col items-center justify-center font-body gap-4">
        <Loader2 className="w-10 h-10 text-brand-petroleo-light animate-spin" />
        <p className="text-sm font-semibold tracking-wide text-brand-white-muted uppercase">Carregando biblioteca...</p>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen bg-brand-black-pure relative overflow-hidden">
      
      {/* ── DESIGN SYSTEM ORBS & BACKGROUND ── */}
      {/* Mesh Animado de Fundo do Vorin */}
      <div className="bg-mesh-petroleo" aria-hidden="true" />
      
      {/* Efeito de Grade de Fundo do Vorin */}
      <div className="absolute inset-0 bg-grid-pattern opacity-30 pointer-events-none" aria-hidden="true" />
      
      {/* Glow Adicional */}
      <div className="absolute top-[20%] right-[10%] w-[400px] h-[400px] bg-brand-petroleo/10 rounded-full blur-[100px] pointer-events-none" aria-hidden="true" />
      <div className="absolute bottom-[10%] left-[5%] w-[350px] h-[350px] bg-brand-petroleo/5 rounded-full blur-[120px] pointer-events-none" aria-hidden="true" />

      {/* ── SIDEBAR LATERAL ── */}
      <Sidebar 
        currentTab={selectedMeetingId ? '' : currentTab}
        setCurrentTab={(tab) => {
          if (isRecordingAudio) {
            const confirmLeave = window.confirm(
              'Uma gravação está em andamento. Tem certeza de que deseja sair e descartar a gravação?'
            );
            if (!confirmLeave) return;
            setIsRecordingAudio(false);
          }
          setSelectedMeetingId(null);
          setCurrentTab(tab);
        }}
        isOpenMobile={isOpenMobile}
        setIsOpenMobile={setIsOpenMobile}
        brandConfig={brandConfig}
      />

      {/* ── CONTEÚDO PRINCIPAL (HEADER + CORPO) ── */}
      <div className="flex-1 flex flex-col min-w-0 relative z-10">
        
        {/* Cabeçalho */}
        <Header 
          currentTab={selectedMeetingId ? 'detail' : currentTab}
          setIsOpenMobile={setIsOpenMobile}
          brandConfig={brandConfig}
          meetingCount={meetings.length}
        />

        {/* Corpo da Página */}
        <main className="flex-1 p-6 md:p-8 overflow-y-auto max-w-7xl mx-auto w-full">
          {renderContent()}
        </main>
      </div>

    </div>
  );
}

export default App;
