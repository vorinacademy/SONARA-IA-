import React, { useState } from 'react';
import { 
  Mic, 
  Upload, 
  Search, 
  ChevronRight,
  FileAudio,
  RotateCcw,
  Trash2,
  Loader2,
  AlertCircle,
  Sparkles,
  Download,
  FolderPlus,
  Clock
} from 'lucide-react';
import type { Meeting, BrandConfig, TranscriptionJob } from '../types';
import { formatTimestamp } from '../utils/audioProcessor';

interface DashboardProps {
  meetings: Meeting[];
  setCurrentTab: (tab: string) => void;
  onSelectMeeting: (meetingId: string) => void;
  brandConfig: BrandConfig;
  activeJobs: TranscriptionJob[];
  onRetryJob: (jobId: string) => void;
  onCancelJob: (jobId: string) => void;
  onSaveWithoutSummary: (jobId: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  meetings,
  setCurrentTab,
  onSelectMeeting,
  brandConfig,
  activeJobs,
  onRetryJob,
  onCancelJob,
  onSaveWithoutSummary
}) => {
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'recording' | 'upload'>('all');

  const [, setTick] = useState(0);
  React.useEffect(() => {
    const hasWaitingJobs = activeJobs.some(j => j.status === 'waiting_rate_limit' || j.status === 'paused_rate_limit');
    if (!hasWaitingJobs) return;

    const interval = setInterval(() => {
      setTick(t => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, [activeJobs]);


  const handleDownloadPartial = (job: TranscriptionJob) => {
    // Agrupar todos os chunks transcritos até o momento
    const text = (job.chunks || [])
      .filter(c => c.status === 'completed' && c.text)
      .map(c => `[Parte ${c.index + 1} - ${formatTimestamp(c.index * 300)}]\n${c.text}`)
      .join('\n\n');
    
    if (!text.trim()) {
      alert('Nenhum trecho de áudio foi transcrito até o momento.');
      return;
    }

    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `transcricao-parcial-${job.title}.txt`;
    link.click();
    URL.revokeObjectURL(url);
  };

  // Filtrar e buscar reuniões
  const filteredMeetings = meetings.filter((meet) => {
    const matchesSearch = meet.title.toLowerCase().includes(search.toLowerCase());
    const matchesFilter = filterType === 'all' || meet.type === filterType;
    return matchesSearch && matchesFilter;
  });

  // Calcular estatísticas
  const totalDuration = meetings.reduce((acc, curr) => {
    const parts = curr.duration.split(':').map(Number);
    const mins = parts.length === 3 ? parts[0] * 60 + parts[1] : parts[0];
    return acc + mins;
  }, 0);

  // Obter cor de destaque para os ícones
  const getAccentText = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'text-brand-gold';
      case 'ocean': return 'text-blue-400';
      case 'emerald': return 'text-emerald-400';
      default: return 'text-brand-petroleo-light';
    }
  };

  const getAccentBg = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'bg-brand-gold/10 border-brand-gold/20';
      case 'ocean': return 'bg-blue-500/10 border-blue-500/20';
      case 'emerald': return 'bg-emerald-500/10 border-emerald-500/20';
      default: return 'bg-brand-petroleo/10 border-brand-petroleo-border';
    }
  };

  return (
    <div className="space-y-8 animate-fade-in relative z-20">
      
      {/* Mesh Orbs */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-brand-petroleo/5 rounded-full blur-[100px] pointer-events-none" />

      {/* Seção Superior de Boas-Vindas */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h2 className="font-display font-bold text-2xl md:text-3xl text-white tracking-tight">
            Olá, Equipe <span className="bg-gradient-to-r from-brand-petroleo-light via-brand-gold-light to-white bg-clip-text text-transparent">{brandConfig.companyName}</span>
          </h2>
          <p className="text-sm text-brand-white-muted font-body mt-1">
            Aqui está o resumo das suas últimas transcrições corporativas presenciais.
          </p>
        </div>

        {/* Atalhos Rápidos */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setCurrentTab('record')}
            className="flex items-center gap-2 bg-gradient-to-r from-brand-petroleo to-brand-petroleo-dark hover:shadow-[0_0_20px_rgba(22,78,99,0.3)] text-white px-5 py-3 rounded-2xl font-bold font-body text-sm transition-all hover:-translate-y-0.5"
          >
            <Mic className="w-4 h-4" />
            <span>Gravar Reunião</span>
          </button>
          <button
            onClick={() => setCurrentTab('upload')}
            className="flex items-center gap-2 border border-white/10 hover:bg-white/10 text-white px-5 py-3 rounded-2xl font-semibold font-body text-sm transition-all"
          >
            <Upload className="w-4 h-4" />
            <span>Subir Áudio</span>
          </button>
        </div>
      </div>
      
      {/* Painel de Transcrições Ativas (Background Jobs) */}
      {activeJobs && activeJobs.length > 0 && (
        <div className="space-y-4 animate-fade-in relative z-20">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-brand-petroleo-light animate-pulse-live" />
            <h3 className="font-display font-bold text-sm text-brand-petroleo-light uppercase tracking-wider">
              Processando em Background ({activeJobs.length})
            </h3>
          </div>
          
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {activeJobs.map((job) => {
              // Calcular o progresso total de forma proporcional
              let progressPercent = 0;
              const chunksList = job.chunks || [];
              if (job.status === 'uploading') {
                if (job.totalChunks === 0) {
                  // Upload inicial do arquivo bruto para o servidor
                  const uploadProg = chunksList[0]?.progress || 0;
                  progressPercent = Math.round(uploadProg * 0.15); // Até 15% do progresso total
                } else if (job.totalChunks > 0) {
                  const currentChunk = chunksList[job.currentChunkIndex];
                  const currentChunkProgress = currentChunk ? currentChunk.progress : 0;
                  progressPercent = 30 + Math.round(
                    ((job.currentChunkIndex + currentChunkProgress / 100) / job.totalChunks) * 20
                  );
                }
              } else if ((job.status === 'transcribing' || job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit') && job.totalChunks > 0) {
                const completedChunks = chunksList.filter(c => c.status === 'completed').length;
                progressPercent = 50 + Math.round((completedChunks / job.totalChunks) * 25);
              } else if (job.status === 'generating_summary') {
                const summaryIndex = job.currentSummaryIndex || 0;
                const totalSummaries = job.totalSummaries || job.totalChunks || 1;
                progressPercent = 75 + Math.round((summaryIndex / totalSummaries) * 15);
              } else if (job.status === 'generating_ata') {
                progressPercent = 90;
              } else if (job.status === 'completed') {
                progressPercent = 100;
              } else if (job.status === 'decoding') {
                progressPercent = 20;
              } else if (job.status === 'compressing') {
                progressPercent = 25;
              } else if (job.status === 'idle') {
                progressPercent = 15;
              }

              // Texto de status descritivo e amigável
              let statusText = 'Aguardando...';
              if (job.status === 'decoding') {
                statusText = 'Decodificando áudio no servidor...';
              } else if (job.status === 'compressing') {
                statusText = 'Compactando áudio no servidor...';
              } else if (job.status === 'uploading') {
                if (job.totalChunks === 0) {
                  statusText = `Enviando arquivo para o servidor (${(job.chunks || [])[0]?.progress || 0}%)...`;
                } else {
                  statusText = `Preparando parte ${job.currentChunkIndex + 1} de ${job.totalChunks}...`;
                }
              } else if (job.status === 'transcribing') {
                statusText = `Transcrevendo parte ${job.currentChunkIndex + 1} de ${job.totalChunks} (Groq Whisper)...`;
              } else if (job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit') {
                if (job.rateLimitResumeTime) {
                  const remaining = Math.max(0, Math.ceil((job.rateLimitResumeTime - Date.now()) / 1000));
                  if (remaining > 0) {
                    statusText = `Aguardando limite da API. Retomando em ${remaining} segundos.`;
                  } else {
                    statusText = 'Limite temporário atingido. Retomando automaticamente...';
                  }
                } else {
                  statusText = job.error || 'Limite temporário atingido. Retomando automaticamente...';
                }
              } else if (job.status === 'generating_summary') {
                if (job.currentSummaryIndex && job.totalSummaries) {
                  statusText = `Gerando resumo parcial ${job.currentSummaryIndex} de ${job.totalSummaries}...`;
                } else {
                  statusText = 'Gerando resumos intermediários (Map stage)...';
                }
              } else if (job.status === 'generating_ata') {
                statusText = 'Consolidando Resumo Executivo final (Reduce stage)...';
              } else if (job.status === 'failed') {
                let stageName = 'Processamento';
                if (job.errorStage === 'decoding') stageName = 'Leitura do Áudio';
                if (job.errorStage === 'compressing') stageName = 'Compressão do Áudio';
                if (job.errorStage === 'uploading') stageName = 'Upload dos Pedaços';
                if (job.errorStage === 'transcribing') stageName = 'Transcrição de Áudio (Whisper)';
                if (job.errorStage === 'summarizing') stageName = 'Geração de Resumos Intermediários';
                if (job.errorStage === 'consolidating') stageName = 'Consolidação Final do Resumo';

                statusText = `Falhou na etapa [${stageName}]: ${job.error || 'Erro de API.'}`;
              }

              // Obter horário do último evento/log
              let lastUpdated = '';
              if (job.logs && job.logs.length > 0) {
                const lastLog = job.logs[job.logs.length - 1];
                const timeMatch = lastLog.match(/^\[(\d{2}:\d{2}:\d{2})\]/);
                if (timeMatch) {
                  lastUpdated = `Última atualização: ${timeMatch[1]}`;
                }
              }

              return (
                <div 
                  key={job.id} 
                  className={`glass-panel rounded-3xl p-5 border transition-all flex flex-col justify-between space-y-4 relative overflow-hidden ${
                    job.status === 'failed' 
                      ? 'border-red-500/30 bg-red-500/[0.02]' 
                      : job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit'
                        ? 'border-amber-500/30 bg-amber-500/[0.02]'
                        : 'border-brand-petroleo-border/60 hover:border-brand-petroleo-light/30'
                  }`}
                >
                  <div className="flex items-start justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`p-2.5 rounded-xl border flex-shrink-0 ${
                        job.status === 'failed' 
                          ? 'bg-red-500/10 border-red-500/20 text-red-400' 
                          : job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit'
                            ? 'bg-amber-500/10 border-amber-500/20 text-amber-400 animate-pulse'
                            : 'bg-brand-petroleo/10 border-brand-petroleo-border text-brand-petroleo-light'
                      }`}>
                        {job.status === 'failed' ? (
                          <AlertCircle className="w-5 h-5" />
                        ) : job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit' ? (
                          <Clock className="w-5 h-5 animate-pulse text-amber-400" />
                        ) : job.status === 'generating_ata' || job.status === 'generating_summary' ? (
                          <Sparkles className="w-5 h-5 animate-pulse text-brand-gold-light" />
                        ) : (
                          <Loader2 className="w-5 h-5 animate-spin" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <span className="text-sm font-semibold text-white truncate block">
                          {job.title}
                        </span>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          <span className="text-[10px] text-brand-white-muted font-mono">
                            {job.type === 'recording' ? 'Gravação Presencial' : 'Upload de Arquivo'} • {job.fileSize}
                          </span>
                          {job.totalChunks > 0 && ['uploading', 'transcribing', 'waiting_rate_limit', 'paused_rate_limit'].includes(job.status) && (
                            <>
                              <span className="text-brand-white-muted text-[10px]">•</span>
                              <span className="text-[10px] text-brand-petroleo-light font-semibold font-mono bg-brand-petroleo/15 border border-brand-petroleo-border px-1.5 py-0.5 rounded-md">
                                Chunk {Math.min(job.currentChunkIndex + 1, job.totalChunks)} de {job.totalChunks}
                              </span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Controles do Job */}
                    <div className="flex items-center gap-2 z-30">
                      {/* Baixar transcrição parcial, caso exista texto */}
                      {(job.chunks || []).some(c => c.status === 'completed' && c.text) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadPartial(job);
                          }}
                          className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                          title="Baixar texto transcrito até o momento"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                      )}

                      {/* Salvar sem resumo em caso de falha da API */}
                      {job.status === 'failed' && (job.chunks || []).some(c => c.status === 'completed' && c.text) && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onSaveWithoutSummary(job.id);
                          }}
                          className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-green-500/15 hover:text-green-400 text-brand-white-muted transition-colors"
                          title="Salvar transcrição na biblioteca sem resumo executivo"
                        >
                          <FolderPlus className="w-4 h-4" />
                        </button>
                      )}

                      {job.status === 'failed' && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onRetryJob(job.id);
                          }}
                          className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                          title="Retomar processamento"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      )}
                      
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onCancelJob(job.id);
                        }}
                        className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-red-500/10 text-brand-white-muted hover:text-red-400 transition-colors"
                        title="Cancelar e deletar job"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {/* Detalhes do erro real da API */}
                  {job.status === 'failed' && job.errorDetails && (
                    <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-2xl text-[11px] font-mono text-red-400 overflow-x-auto max-h-24 whitespace-pre-wrap leading-relaxed select-text">
                      <span className="font-semibold block mb-1 uppercase tracking-wider text-[9px] text-red-300">Log detalhado do erro:</span>
                      {job.errorDetails}
                    </div>
                  )}

                  {/* Progresso visual */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-body">
                      <span className={`truncate max-w-[80%] ${
                        job.status === 'failed' 
                          ? 'text-red-400 font-semibold' 
                          : job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit'
                            ? 'text-amber-400 font-semibold'
                            : 'text-brand-white-muted'
                      }`}>
                        {statusText}
                      </span>
                      <span className="font-mono text-white font-semibold">
                        {job.status === 'failed' ? 'Falhou' : `${progressPercent}%`}
                      </span>
                    </div>

                    <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/10">
                      <div 
                        className={`h-full rounded-full transition-all duration-300 ${
                          job.status === 'failed' 
                            ? 'bg-red-500' 
                            : job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit'
                              ? 'bg-amber-500 animate-pulse'
                              : job.status === 'generating_ata' || job.status === 'generating_summary'
                                ? 'bg-gradient-to-r from-brand-petroleo to-brand-gold-light animate-pulse-live'
                                : 'bg-brand-petroleo'
                        }`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* Rodapé de Monitoramento e Logs */}
                  <div className="pt-2.5 border-t border-white/5 flex flex-col space-y-2">
                    {lastUpdated && (
                      <div className="flex items-center gap-1.5 text-[10px] text-brand-white-muted/50 font-body">
                        <Clock className="w-3 h-3" />
                        <span>{lastUpdated}</span>
                        {job.nextAttemptTime && (job.status === 'waiting_rate_limit' || job.status === 'paused_rate_limit') && (
                          <span className="text-[10px] text-amber-500/80">• Próxima tentativa às {job.nextAttemptTime}</span>
                        )}
                      </div>
                    )}
                    
                    {job.logs && job.logs.length > 0 && (
                      <div className="p-3 bg-black/40 border border-white/5 rounded-2xl text-[10px] font-mono text-brand-white-muted/80 space-y-1 max-h-24 overflow-y-auto select-text scrollbar-thin">
                        <div className="text-[8px] uppercase tracking-wider font-semibold text-white/30 mb-1 border-b border-white/5 pb-1">Histórico de Eventos</div>
                        {job.logs.map((log, index) => (
                          <div key={index} className="truncate select-text">
                            {log}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Grid de Estatísticas */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Total Reuniões */}
        <div className="glass-panel rounded-3xl p-5 border border-brand-petroleo-border/60 hover:border-brand-petroleo-border transition-all">
          <span className="text-[10px] font-mono font-bold tracking-wider text-brand-white-muted uppercase">Total Transcrições</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-display font-extrabold text-2xl md:text-3xl text-white">{meetings.length}</span>
            <span className="text-xs text-green-400 font-mono">100% Salvo</span>
          </div>
          <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden mt-4">
            <div className="h-full bg-brand-petroleo rounded-full w-full" />
          </div>
        </div>

        {/* Card 2: Duração Processada */}
        <div className="glass-panel rounded-3xl p-5 border border-brand-petroleo-border/60 hover:border-brand-petroleo-border transition-all">
          <span className="text-[10px] font-mono font-bold tracking-wider text-brand-white-muted uppercase">Tempo Processado</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-display font-extrabold text-2xl md:text-3xl text-white">{totalDuration} min</span>
            <span className="text-xs text-brand-petroleo-light font-mono">IA Ativa</span>
          </div>
          <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden mt-4">
            <div className="h-full bg-brand-petroleo rounded-full w-3/4" />
          </div>
        </div>

        {/* Card 3: Gravados */}
        <div className="glass-panel rounded-3xl p-5 border border-brand-petroleo-border/60 hover:border-brand-petroleo-border transition-all">
          <span className="text-[10px] font-mono font-bold tracking-wider text-brand-white-muted uppercase">Microfones Ativos</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-display font-extrabold text-2xl md:text-3xl text-white">
              {meetings.filter(m => m.type === 'recording').length}
            </span>
            <span className="text-xs text-brand-white-muted font-body">Gravados</span>
          </div>
          <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden mt-4">
            <div className="h-full bg-brand-petroleo rounded-full w-1/2" />
          </div>
        </div>

        {/* Card 4: Uploads */}
        <div className="glass-panel rounded-3xl p-5 border border-brand-petroleo-border/60 hover:border-brand-petroleo-border transition-all">
          <span className="text-[10px] font-mono font-bold tracking-wider text-brand-white-muted uppercase">Uploads Efetuados</span>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="font-display font-extrabold text-2xl md:text-3xl text-white">
              {meetings.filter(m => m.type === 'upload').length}
            </span>
            <span className="text-xs text-brand-white-muted font-body">Arquivos</span>
          </div>
          <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden mt-4">
            <div className="h-full bg-brand-petroleo rounded-full w-1/3" />
          </div>
        </div>

      </div>

      {/* Tabela de Reuniões Recentes com Busca e Filtros */}
      <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-6">
        
        {/* Barra de Filtros / Busca */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-brand-white-muted absolute left-4 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por título de reunião..."
              className="w-full bg-white/5 border border-white/10 rounded-2xl pl-11 pr-4 py-3 text-white placeholder-brand-white-muted/60 focus:outline-none focus:border-brand-petroleo-light focus:ring-1 focus:ring-brand-petroleo/20 transition-all font-body text-sm"
            />
          </div>

          {/* Filtros */}
          <div className="flex items-center gap-2 bg-white/5 border border-white/10 p-1.5 rounded-2xl w-fit">
            <button
              onClick={() => setFilterType('all')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold font-body transition-all ${filterType === 'all' ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
            >
              Todos
            </button>
            <button
              onClick={() => setFilterType('recording')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold font-body transition-all ${filterType === 'recording' ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
            >
              Gravações
            </button>
            <button
              onClick={() => setFilterType('upload')}
              className={`px-4 py-2 rounded-xl text-xs font-semibold font-body transition-all ${filterType === 'upload' ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
            >
              Uploads
            </button>
          </div>
        </div>

        {/* Lista de Transcrições */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-brand-petroleo-border/40 text-brand-white-muted text-[11px] font-mono uppercase tracking-wider">
                <th className="pb-4 font-semibold">Reunião / Nome</th>
                <th className="pb-4 font-semibold">Data da Sessão</th>
                <th className="pb-4 font-semibold">Duração</th>
                <th className="pb-4 font-semibold">Origem</th>
                <th className="pb-4 font-semibold">Status IA</th>
                <th className="pb-4 font-semibold text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-brand-petroleo-border/30">
              {filteredMeetings.length > 0 ? (
                filteredMeetings.map((meet) => (
                  <tr 
                    key={meet.id} 
                    className="group hover:bg-white/[0.02] transition-all cursor-pointer"
                    onClick={() => onSelectMeeting(meet.id)}
                  >
                    {/* Nome Reunião */}
                    <td className="py-4 pr-4">
                      <div className="flex items-center gap-3">
                        <div className={`p-2.5 rounded-xl border ${getAccentBg()} ${getAccentText()}`}>
                          {meet.type === 'recording' ? <Mic className="w-4 h-4" /> : <FileAudio className="w-4 h-4" />}
                        </div>
                        <div>
                          <span className="text-sm font-semibold text-white group-hover:text-brand-petroleo-light transition-colors block">
                            {meet.title}
                          </span>
                          <span className="text-[10px] text-brand-white-muted font-mono block mt-0.5">ID: {meet.id}</span>
                        </div>
                      </div>
                    </td>
                    
                    {/* Data */}
                    <td className="py-4 text-xs font-body text-brand-white-muted">{meet.date}</td>
                    
                    {/* Duração */}
                    <td className="py-4 text-xs font-mono text-brand-white-muted">{meet.duration} min</td>
                    
                    {/* Origem */}
                    <td className="py-4">
                      <span className={`text-[9px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded ${meet.type === 'recording' ? 'bg-blue-500/10 border border-blue-500/20 text-blue-400' : 'bg-orange-500/10 border border-orange-500/20 text-orange-400'}`}>
                        {meet.type === 'recording' ? 'Microfone' : 'Arquivo'}
                      </span>
                    </td>

                    {/* Status IA */}
                    <td className="py-4">
                      <span className="flex items-center gap-1.5 text-xs text-green-400 font-semibold font-body">
                        <span className="w-1.5 h-1.5 rounded-full bg-green-500 animate-pulse-live" />
                        Pronto
                      </span>
                    </td>

                    {/* Ação */}
                    <td className="py-4 text-right">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectMeeting(meet.id);
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-petroleo-light group-hover:text-white border border-transparent group-hover:border-brand-petroleo-border/50 group-hover:bg-brand-petroleo/10 px-3.5 py-1.5 rounded-xl transition-all"
                      >
                        <span>Ver Transcrição</span>
                        <ChevronRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 transition-transform" />
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-brand-white-muted font-body italic text-sm">
                    Nenhuma reunião encontrada com os critérios fornecidos.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
