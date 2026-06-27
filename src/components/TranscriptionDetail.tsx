import React, { useState, useRef } from 'react';
import { 
  ArrowLeft, 
  Clock, 
  Calendar, 
  Download, 
  Copy, 
  Check, 
  Play, 
  Pause,
  RotateCcw,
  RotateCw,
  FileText, 
  ListTodo, 
  Sparkles,
  Volume2,
  VolumeX,
  HardDrive,
  Users,
  Target,
  Briefcase,
  AlertTriangle,
  BookOpen,
  Info,
  Star,
  Trash2
} from 'lucide-react';
import type { MeetingDetail, BrandConfig } from '../types';

interface TranscriptionDetailProps {
  meeting: MeetingDetail;
  onBack: () => void;
  brandConfig: BrandConfig;
  onRenameMeeting?: (id: string, newTitle: string) => void;
  onDeleteMeeting: (id: string) => void;
  onToggleFavorite: (id: string) => void;
}

export const TranscriptionDetail: React.FC<TranscriptionDetailProps> = ({
  meeting,
  onBack,
  brandConfig,
  onRenameMeeting,
  onDeleteMeeting,
  onToggleFavorite
}) => {
  const [copied, setCopied] = useState(false);
  const [activeTab, setActiveTab] = useState<'transcript' | 'summary'>('transcript');
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [tempTitle, setTempTitle] = useState(meeting.title);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  // Foca o input ao abrir a edição inline
  React.useEffect(() => {
    if (isEditingTitle && titleInputRef.current) {
      titleInputRef.current.focus();
      titleInputRef.current.select();
    }
  }, [isEditingTitle]);

  // Atualizar o tempTitle se a meeting mudar externamente
  React.useEffect(() => {
    setTempTitle(meeting.title);
  }, [meeting.title]);

  const handleSaveTitle = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const finalTitle = tempTitle.trim();
    if (finalTitle && finalTitle !== meeting.title) {
      if (onRenameMeeting) {
        onRenameMeeting(meeting.id, finalTitle);
      }
    }
    setIsEditingTitle(false);
  };

  const getAccentTextClass = () => {
    switch (brandConfig?.accentColor) {
      case 'gold': return 'text-brand-gold';
      case 'ocean': return 'text-blue-400';
      case 'emerald': return 'text-emerald-400';
      default: return 'text-brand-petroleo-light';
    }
  };

  const getAccentBorderClass = () => {
    switch (brandConfig?.accentColor) {
      case 'gold': return 'border-brand-gold/30 hover:border-brand-gold/50';
      case 'ocean': return 'border-blue-500/30 hover:border-blue-500/50';
      case 'emerald': return 'border-emerald-500/30 hover:border-emerald-500/50';
      default: return 'border-brand-petroleo-border hover:border-brand-petroleo-light/50';
    }
  };

  const getAccentBgClass = () => {
    switch (brandConfig?.accentColor) {
      case 'gold': return 'bg-brand-gold/10 hover:bg-brand-gold/20';
      case 'ocean': return 'bg-blue-500/10 hover:bg-blue-500/20';
      case 'emerald': return 'bg-emerald-500/10 hover:bg-emerald-500/20';
      default: return 'bg-brand-petroleo/10 hover:bg-brand-petroleo/20';
    }
  };

  const getAccentButtonClass = () => {
    switch (brandConfig?.accentColor) {
      case 'gold': return 'from-brand-gold to-brand-gold-dark hover:shadow-[0_0_15px_rgba(202,138,4,0.3)]';
      case 'ocean': return 'from-blue-600 to-blue-800 hover:shadow-[0_0_15px_rgba(59,130,246,0.3)]';
      case 'emerald': return 'from-emerald-600 to-emerald-800 hover:shadow-[0_0_15px_rgba(16,185,129,0.3)]';
      default: return 'from-brand-petroleo to-brand-petroleo-dark hover:shadow-[0_0_15px_rgba(22,78,99,0.3)]';
    }
  };

  const getTabBorderClass = (active: boolean) => {
    if (!active) return 'border-transparent text-brand-white-muted hover:text-white';
    switch (brandConfig?.accentColor) {
      case 'gold': return 'border-brand-gold text-white';
      case 'ocean': return 'border-blue-500 text-white';
      case 'emerald': return 'border-emerald-500 text-white';
      default: return 'border-brand-petroleo-light text-white';
    }
  };
  
  // Referência para o player de áudio e container de transcrição
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.8);
  const [isMuted, setIsMuted] = useState(false);

  const onLoadedMetadata = () => {
    if (audioPlayerRef.current) {
      setDuration(audioPlayerRef.current.duration);
    }
  };

  const onTimeUpdate = () => {
    if (audioPlayerRef.current) {
      setCurrentTime(audioPlayerRef.current.currentTime);
    }
  };

  const onAudioEnded = () => {
    setIsPlaying(false);
  };

  const togglePlay = () => {
    if (!audioPlayerRef.current) return;
    if (isPlaying) {
      audioPlayerRef.current.pause();
      setIsPlaying(false);
    } else {
      audioPlayerRef.current.play().catch(err => console.error("Erro ao reproduzir áudio:", err));
      setIsPlaying(true);
    }
  };

  const skipForward = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.currentTime = Math.min(audioPlayerRef.current.currentTime + 10, duration);
    }
  };

  const skipBackward = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.currentTime = Math.max(audioPlayerRef.current.currentTime - 10, 0);
    }
  };

  const handleTimelineChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newTime = parseFloat(e.target.value);
    setCurrentTime(newTime);
    if (audioPlayerRef.current) {
      audioPlayerRef.current.currentTime = newTime;
    }
  };

  const handleVolumeChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newVol = parseFloat(e.target.value);
    setVolume(newVol);
    setIsMuted(newVol === 0);
    if (audioPlayerRef.current) {
      audioPlayerRef.current.volume = newVol;
      audioPlayerRef.current.muted = newVol === 0;
    }
  };

  const toggleMute = () => {
    if (audioPlayerRef.current) {
      const nextMute = !isMuted;
      setIsMuted(nextMute);
      audioPlayerRef.current.muted = nextMute;
    }
  };

  const formatSeconds = (secs: number): string => {
    if (isNaN(secs)) return '00:00';
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = Math.floor(secs % 60);
    if (h > 0) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const getAccentHexColor = () => {
    switch (brandConfig?.accentColor) {
      case 'gold': return '#ca8a04';
      case 'ocean': return '#3b82f6';
      case 'emerald': return '#10b981';
      default: return '#0891b2';
    }
  };

  // Converter timestamp "MM:SS" ou "HH:MM:SS" em segundos inteiros
  const parseTimestampToSeconds = (ts: string): number => {
    const cleanTs = ts.replace(/[\[\]]/g, '').trim();
    const parts = cleanTs.split(':').map(Number);
    if (parts.length === 3) {
      // HH:MM:SS
      return parts[0] * 3600 + parts[1] * 60 + parts[2];
    } else if (parts.length === 2) {
      // MM:SS
      return parts[0] * 60 + parts[1];
    }
    return 0;
  };

  // Pular o áudio para a fala do falante ao clicar nela (UX Premium)
  const handleTimestampClick = (timestamp: string) => {
    if (audioPlayerRef.current && meeting.audioUrl) {
      const seconds = parseTimestampToSeconds(timestamp);
      audioPlayerRef.current.currentTime = seconds;
      audioPlayerRef.current.play().catch(() => {});
      setIsPlaying(true);
    }
  };

  const getActiveUtteranceIndex = (): number => {
    if (!meeting.transcript || meeting.transcript.length === 0) return -1;
    const secondsList = meeting.transcript.map(item => parseTimestampToSeconds(item.timestamp));
    let activeIdx = -1;
    for (let i = 0; i < secondsList.length; i++) {
      if (currentTime >= secondsList[i]) {
        activeIdx = i;
      } else {
        break;
      }
    }
    return activeIdx;
  };

  const activeIndex = getActiveUtteranceIndex();

  React.useEffect(() => {
    if (activeIndex !== -1 && transcriptContainerRef.current) {
      const activeEl = transcriptContainerRef.current.querySelector(`[data-utterance-index="${activeIndex}"]`);
      if (activeEl) {
        activeEl.scrollIntoView({
          behavior: 'smooth',
          block: 'nearest'
        });
      }
    }
  }, [activeIndex]);

  // Metadados com Fallback
  const cliente = meeting.cliente || 'Interno';
  const participantes = meeting.participantes && meeting.participantes.length > 0 ? meeting.participantes : ['A', 'B'];
  const objetivo = meeting.objetivo || 'Alinhamento geral e revisão de atividades.';
  const decisoes = meeting.decisoes || [];
  const pendencias = meeting.pendencias || [];
  const responsaveis = meeting.responsaveis || [];
  const prazos = meeting.prazos || [];
  const risks = meeting.riscos || [];
  const conclusao = meeting.conclusao || 'Reunião finalizada. Planos de ação definidos para os próximos passos.';

  // Copiar transcrição para a área de transferência
  const handleCopy = () => {
    const fullText = meeting.transcript
      .map(u => `[${u.timestamp}] ${u.speaker}: ${u.text}`)
      .join('\n');
    
    navigator.clipboard.writeText(fullText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Baixar transcrição como TXT
  const handleDownloadTxt = () => {
    const header = `Reunião: ${meeting.title}\nData: ${meeting.date}\nDuração: ${meeting.duration}\nTamanho: ${meeting.fileSize || 'N/A'}\n\n=== RESUMO DA IA ===\n${meeting.summary}\n\n=== DECISÕES E TAREFAS ===\n${meeting.actionItems.map(item => `- ${item}`).join('\n')}\n\n=== TRANSCRIÇÃO COMPLETA ===\n`;
    const body = meeting.transcript
      .map(u => `[${u.timestamp}] ${u.speaker}: ${u.text}`)
      .join('\n');
    
    const blob = new Blob([header + body], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${meeting.title.toLowerCase().replace(/\s+/g, '_')}_transcricao.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Gerar e abrir o diálogo de impressão de PDF para salvar
  const handleDownloadPdf = () => {
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      const itemsHtml = meeting.actionItems.map(item => `<li>${item}</li>`).join('');
      const pointsHtml = meeting.keyPoints.map(pt => `<li>${pt}</li>`).join('');
      
      const decisoesHtml = decisoes.length > 0 
        ? decisoes.map(dec => `<li>${dec}</li>`).join('')
        : '<li>Nenhuma decisão explícita registrada.</li>';
        
      const pendenciasHtml = pendencias.length > 0
        ? pendencias.map(pen => `<li>${pen}</li>`).join('')
        : '<li>Sem pendências registradas.</li>';

      const responsaveisHtml = responsaveis.length > 0
        ? responsaveis.map(resp => `<li>${resp}</li>`).join('')
        : '<li>Responsabilidades a definir.</li>';

      const prazosHtml = prazos.length > 0
        ? prazos.map(prz => `<li>${prz}</li>`).join('')
        : '<li>Prazos a definir.</li>';

      const risksHtml = risks.length > 0
        ? risks.map(r => `<li class="risk-item">${r}</li>`).join('')
        : '<li>Nenhum risco crítico identificado.</li>';

      const transcriptHtml = meeting.transcript.map(u => `
        <div class="utterance">
          <div class="utterance-header">
            <span class="speaker">${u.speaker}</span>
            <span class="timestamp">[${u.timestamp}]</span>
          </div>
          <div class="text">${u.text}</div>
        </div>
      `).join('');

      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>Resumo Executivo - ${meeting.title}</title>
            <style>
              body { font-family: 'Inter', -apple-system, sans-serif; padding: 40px; color: #1e293b; background-color: #ffffff; line-height: 1.6; }
              .header-banner { border-bottom: 3px solid #164e63; padding-bottom: 20px; margin-bottom: 30px; }
              h1 { font-size: 24px; font-weight: 800; color: #164e63; margin: 0 0 5px 0; letter-spacing: -0.02em; text-transform: uppercase; }
              .doc-subtitle { font-size: 14px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em; }
              
              .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 15px; background: #f8fafc; border: 1px solid #e2e8f0; padding: 20px; border-radius: 12px; margin-bottom: 30px; }
              .meta-field { font-size: 13px; color: #334155; }
              .meta-field strong { color: #1e293b; font-weight: 600; text-transform: uppercase; font-size: 11px; tracking: 0.05em; display: block; margin-bottom: 2px; }
              
              .section-title { font-size: 14px; font-weight: 800; margin-top: 35px; margin-bottom: 15px; text-transform: uppercase; color: #164e63; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 5px; letter-spacing: 0.05em; page-break-after: avoid; }
              
              .summary-box { background: #f0f9ff; border-left: 4px solid #0891b2; padding: 18px; border-radius: 4px 12px 12px 4px; margin-bottom: 25px; font-size: 14px; color: #334155; text-align: justify; }
              
              .grid-sections { display: grid; grid-template-columns: repeat(2, 1fr); gap: 20px; }
              .grid-section-col { page-break-inside: avoid; }
              
              ul { padding-left: 20px; margin: 0 0 20px 0; font-size: 13.5px; color: #334155; }
              li { margin-bottom: 8px; }
              
              .risk-box { background: #fff5f5; border: 1px solid #fee2e2; padding: 15px; border-radius: 12px; }
              .risk-box li { color: #991b1b; }
              
              .conclusao-box { background: #f8fafc; border: 1px solid #e2e8f0; padding: 15px; border-radius: 12px; font-size: 13.5px; font-style: italic; color: #475569; }
              
              .page-break { page-break-before: always; }
              
              .transcript-container { margin-top: 20px; }
              .utterance { margin-bottom: 15px; padding-bottom: 12px; border-bottom: 1px dashed #e2e8f0; page-break-inside: avoid; }
              .utterance-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 4px; }
              .speaker { font-weight: 700; color: #0891b2; font-size: 13px; }
              .timestamp { font-family: monospace; font-size: 11px; color: #64748b; background: #f1f5f9; padding: 2px 6px; border-radius: 4px; }
              .text { font-size: 13px; color: #334155; margin-top: 4px; text-align: justify; }
              
              @media print {
                body { padding: 0; }
                .meta-grid { background: #ffffff !important; }
                .summary-box { background: #ffffff !important; border-left: 4px solid #164e63 !important; }
                .risk-box { background: #ffffff !important; }
              }
            </style>
          </head>
          <body>
            <div class="header-banner">
              <div class="doc-subtitle">Resumo Executivo Corporativo</div>
              <h1>${meeting.title}</h1>
            </div>
            
            <div class="meta-grid">
              <div class="meta-field"><strong>Data da Reunião</strong>${meeting.date}</div>
              <div class="meta-field"><strong>Duração Total</strong>${meeting.duration} min</div>
              <div class="meta-field"><strong>Cliente / Projeto</strong>${cliente}</div>
              <div class="meta-field"><strong>Participantes</strong>${participantes.join(', ')}</div>
              <div class="meta-field" style="grid-column: span 2;"><strong>Objetivo Principal</strong>${objetivo}</div>
            </div>
            
            <div class="section-title">Resumo Executivo</div>
            <div class="summary-box">${meeting.summary}</div>
            
            <div class="section-title">Tópicos Discutidos</div>
            <ul>
              ${pointsHtml}
            </ul>
            
            <div class="grid-sections">
              <div class="grid-section-col">
                <div class="section-title">Decisões Tomadas</div>
                <ul>
                  ${decisoesHtml}
                </ul>
              </div>
              <div class="grid-section-col">
                <div class="section-title">Pendências em Aberto</div>
                <ul>
                  ${pendenciasHtml}
                </ul>
              </div>
            </div>

            <div class="grid-sections">
              <div class="grid-section-col">
                <div class="section-title">Ações e Atividades</div>
                <ul>
                  ${itemsHtml}
                </ul>
              </div>
              <div class="grid-section-col">
                <div class="section-title">Responsabilidades e Prazos</div>
                <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px;">
                  <div>
                    <strong style="font-size: 11px; color: #475569; text-transform: uppercase;">Quem</strong>
                    <ul style="padding-left: 12px; margin-top: 5px; font-size: 12.5px;">
                      ${responsaveisHtml}
                    </ul>
                  </div>
                  <div>
                    <strong style="font-size: 11px; color: #475569; text-transform: uppercase;">Quando</strong>
                    <ul style="padding-left: 12px; margin-top: 5px; font-size: 12.5px;">
                      ${prazosHtml}
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            <div class="section-title">Riscos e Pontos de Atenção</div>
            <div class="risk-box">
              <ul style="margin: 0; padding-left: 15px;">
                ${risksHtml}
              </ul>
            </div>

            <div class="section-title">Considerações Finais / Conclusão</div>
            <div class="conclusao-box">
              ${conclusao}
            </div>
            
            <div class="page-break"></div>
            
            <div class="section-title">Transcrição Literal da Reunião</div>
            <div class="transcript-container">
              ${transcriptHtml}
            </div>
            
            <script>
              window.onload = function() {
                window.print();
                setTimeout(function() { window.close(); }, 500);
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    }
  };

  return (
    <div className="space-y-6 animate-fade-in relative z-20">
      
      {/* Cabeçalho de Ações e Voltar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-brand-petroleo-border/60 pb-5">
        <button
          onClick={onBack}
          className="flex items-center gap-2 text-sm text-brand-white-muted hover:text-white transition-colors border border-white/5 bg-white/5 hover:bg-white/10 px-4 py-2 rounded-2xl w-fit font-body"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Voltar ao Painel</span>
        </button>

        {/* Exportadores */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => onToggleFavorite(meeting.id)}
            className={`p-2.5 rounded-2xl border ${getAccentBorderClass()} hover:bg-white/15 transition-all text-brand-white-muted hover:text-yellow-400`}
            title={meeting.favorite ? "Remover dos favoritos" : "Adicionar aos favoritos"}
          >
            <Star className={`w-4 h-4 ${meeting.favorite ? 'fill-yellow-400 text-yellow-400' : ''}`} />
          </button>
          <button
            onClick={() => onDeleteMeeting(meeting.id)}
            className="p-2.5 rounded-2xl border border-red-500/20 bg-red-500/10 hover:bg-red-500/20 text-red-400 transition-all"
            title="Excluir transcrição permanentemente"
          >
            <Trash2 className="w-4 h-4" />
          </button>
          <button
            onClick={handleCopy}
            className={`flex items-center gap-2 text-xs font-semibold font-body border ${getAccentBorderClass()} ${getAccentBgClass()} ${getAccentTextClass()} px-4 py-2.5 rounded-2xl transition-all`}
          >
            {copied ? <Check className="w-4 h-4 text-green-400" /> : <Copy className="w-4 h-4" />}
            <span>{copied ? 'Copiado!' : 'Copiar Texto'}</span>
          </button>
          <button
            onClick={handleDownloadTxt}
            className="flex items-center gap-2 text-xs font-semibold font-body border border-white/10 hover:bg-white/10 text-white px-4 py-2.5 rounded-2xl transition-all"
          >
            <Download className="w-4 h-4" />
            <span>Baixar TXT</span>
          </button>
          <button
            onClick={handleDownloadPdf}
            className={`flex items-center gap-2 text-xs font-semibold font-body bg-gradient-to-r ${getAccentButtonClass()} text-white px-4 py-2.5 rounded-2xl shadow-md transition-all hover:-translate-y-0.5`}
          >
            <FileText className="w-4 h-4" />
            <span>Exportar PDF</span>
          </button>
        </div>
      </div>

      {/* Meta Infos Principais */}
      <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-4">
        <div>
          <div className="flex flex-wrap items-center gap-3 mb-2">
            <span className={`text-[10px] font-mono font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-brand-petroleo/10 border border-brand-petroleo-border ${getAccentTextClass()}`}>
              {meeting.type === 'recording' ? 'Gravação Presencial' : 'Áudio Importado'}
            </span>
            <span className="text-[10px] font-mono text-brand-white-muted flex items-center gap-1">
              <HardDrive className="w-3.5 h-3.5" />
              {meeting.fileSize || 'Local'}
            </span>
          </div>
          {isEditingTitle ? (
            <form onSubmit={handleSaveTitle} className="flex items-center gap-2 w-full max-w-xl mt-1">
              <input
                ref={titleInputRef}
                type="text"
                value={tempTitle}
                onChange={(e) => setTempTitle(e.target.value)}
                onBlur={() => handleSaveTitle()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setTempTitle(meeting.title);
                    setIsEditingTitle(false);
                  }
                }}
                className="bg-brand-black-pure/80 border border-brand-petroleo-light text-white font-display font-bold text-lg md:text-xl rounded-2xl px-4 py-2 w-full focus:outline-none focus:ring-1 focus:ring-brand-petroleo/30"
              />
            </form>
          ) : (
            <h2 
              onClick={() => {
                setTempTitle(meeting.title);
                setIsEditingTitle(true);
              }}
              className="font-display font-bold text-xl md:text-2xl text-white tracking-tight cursor-pointer hover:text-brand-petroleo-light border-b border-transparent hover:border-dashed hover:border-brand-petroleo-light/40 pb-0.5 transition-all inline-block group mt-1"
              title="Clique para editar o título inline"
            >
              {meeting.title}
              <span className="opacity-0 group-hover:opacity-100 text-xs font-normal text-brand-white-muted font-body ml-3 transition-opacity">
                (editar)
              </span>
            </h2>
          )}
        </div>

        {/* Data e Duração */}
        <div className="flex flex-wrap items-center gap-6 text-xs text-brand-white-muted font-body pt-2 border-t border-white/5">
          <div className="flex items-center gap-2">
            <Calendar className={`w-4 h-4 ${getAccentTextClass()}`} />
            <span>{meeting.date}</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className={`w-4 h-4 ${getAccentTextClass()}`} />
            <span>Duração: {meeting.duration} min</span>
          </div>
        </div>

        {/* Reprodutor de Áudio Customizado Profissional */}
        {meeting.audioUrl ? (
          <div className="pt-4 space-y-3 bg-brand-black-pure/40 border border-white/5 rounded-2xl p-4 relative overflow-hidden group/player">
            <audio 
              ref={audioPlayerRef} 
              src={meeting.audioUrl} 
              onLoadedMetadata={onLoadedMetadata}
              onTimeUpdate={onTimeUpdate}
              onEnded={onAudioEnded}
              className="hidden"
            />
            
            <div className="flex flex-col md:flex-row items-center gap-4 w-full">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={skipBackward}
                  className="p-2 rounded-full hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                  title="Retroceder 10 segundos"
                >
                  <RotateCcw className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={togglePlay}
                  className={`p-3 rounded-full bg-gradient-to-r ${getAccentButtonClass()} text-white transition-all shadow-md active:scale-95`}
                  title={isPlaying ? "Pausar" : "Reproduzir"}
                >
                  {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                </button>
                <button
                  type="button"
                  onClick={skipForward}
                  className="p-2 rounded-full hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                  title="Avançar 10 segundos"
                >
                  <RotateCw className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 flex items-center gap-3 w-full">
                <span className="text-[11px] font-mono text-brand-white-muted w-14 text-right">
                  {formatSeconds(currentTime)}
                </span>
                <input
                  type="range"
                  min="0"
                  max={duration || 100}
                  step="0.1"
                  value={currentTime}
                  onChange={handleTimelineChange}
                  className="timeline-slider flex-1 h-1.5 rounded-lg appearance-none cursor-pointer bg-white/10 focus:outline-none"
                  style={{
                    background: `linear-gradient(to right, ${getAccentHexColor()} 0%, ${getAccentHexColor()} ${(currentTime / (duration || 1)) * 100}%, rgba(255,255,255,0.1) ${(currentTime / (duration || 1)) * 100}%, rgba(255,255,255,0.1) 100%)`
                  }}
                />
                <span className="text-[11px] font-mono text-brand-white-muted w-14">
                  {formatSeconds(duration)}
                </span>
              </div>

              <div className="hidden md:flex items-center gap-2">
                <button
                  type="button"
                  onClick={toggleMute}
                  className="p-2 rounded-full hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                  title={isMuted ? "Ativar áudio" : "Mutar"}
                >
                  {isMuted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={isMuted ? 0 : volume}
                  onChange={handleVolumeChange}
                  className="volume-slider w-16 h-1 rounded-lg appearance-none cursor-pointer bg-white/10 focus:outline-none"
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="pt-2 text-xs font-mono text-brand-white-muted italic">
            * Áudio de demonstração fictício. Suba ou grave áudios na barra lateral para carregar players reais.
          </div>
        )}
      </div>

      {/* Grid Lateral de Resumos / Transcrições */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        
        {/* Seção Principal de Leitura (Col 8) */}
        <div className="lg:col-span-8 space-y-4">
          
          {/* Navegação de Abas */}
          <div className="flex border-b border-white/10">
            <button
              onClick={() => setActiveTab('transcript')}
              className={`
                px-5 py-3 font-display font-bold text-sm tracking-tight border-b-2 transition-all relative
                ${getTabBorderClass(activeTab === 'transcript')}
              `}
            >
              Transcrição da Reunião
            </button>
            <button
              onClick={() => setActiveTab('summary')}
              className={`
                px-5 py-3 font-display font-bold text-sm tracking-tight border-b-2 transition-all relative
                ${getTabBorderClass(activeTab === 'summary')}
              `}
            >
              Resumo & Decisões da IA
            </button>
          </div>

          {/* Aba de Transcrição */}
          {activeTab === 'transcript' && (
            <div 
              ref={transcriptContainerRef}
              className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-6 max-h-[600px] overflow-y-auto pr-4 scroll-smooth"
            >
              {meeting.transcript && meeting.transcript.length > 0 ? (
                meeting.transcript.map((item, index) => {
                  const cleanTs = item.timestamp.replace(/[\[\]]/g, '').trim();
                  const secs = parseTimestampToSeconds(cleanTs);
                  const h = Math.floor(secs / 3600);
                  const m = Math.floor((secs % 3600) / 60);
                  const s = Math.floor(secs % 60);
                  const formattedTimestamp = `[${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}]`;
                  
                  return (
                    <div 
                      key={index} 
                      data-utterance-index={index}
                      onClick={() => handleTimestampClick(item.timestamp)}
                      className={`group flex flex-col md:flex-row gap-3 md:gap-4 p-3 rounded-2xl border transition-all cursor-pointer
                        ${activeIndex === index 
                          ? `${getAccentBgClass()} border-brand-petroleo-light/40 shadow-sm` 
                          : 'hover:bg-white/5 border-transparent hover:border-brand-petroleo-border'
                        }
                      `}
                      title="Clique para reproduzir áudio a partir deste ponto"
                    >
                      {/* Timestamp */}
                      <span className={`text-[11px] font-mono font-semibold ${getAccentTextClass()} bg-brand-petroleo/10 px-2 py-0.5 rounded h-fit w-fit border border-brand-petroleo-border flex items-center gap-1`}>
                        <Play className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                        {formattedTimestamp}
                      </span>

                      {/* Falante e Texto */}
                      <div className="flex-1 space-y-1">
                        <span className={`text-xs font-semibold text-white/90 font-body group-hover:${getAccentTextClass()} transition-colors`}>
                          {item.speaker}
                        </span>
                        <p className="text-sm font-body text-brand-white-muted leading-relaxed group-hover:text-white transition-colors">
                          {item.text}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="text-center py-8 text-brand-white-muted font-body italic text-sm">
                  Nenhuma fala registrada na transcrição.
                </div>
              )}
            </div>
          )}

          {/* Aba de Resumo e Insights (Resumo Executivo Corporativo) */}
          {activeTab === 'summary' && (
            <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-6">
              
              {/* Cabeçalho / Metadados */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 bg-white/5 border border-white/5 rounded-2xl p-4">
                <div className="space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-white-muted flex items-center gap-1">
                    <Briefcase className="w-3.5 h-3.5" />
                    Cliente / Projeto
                  </span>
                  <p className="text-sm font-semibold text-white">{cliente}</p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-white-muted flex items-center gap-1">
                    <Users className="w-3.5 h-3.5" />
                    Participantes
                  </span>
                  <p className="text-sm font-semibold text-white">
                    {participantes.join(', ')}
                  </p>
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-brand-white-muted flex items-center gap-1">
                    <Target className="w-3.5 h-3.5" />
                    Objetivo
                  </span>
                  <p className="text-sm font-semibold text-white">{objetivo}</p>
                </div>
              </div>

              {/* Resumo Executivo */}
              <div className="space-y-2">
                <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                  <Sparkles className="w-3.5 h-3.5" />
                  Resumo Executivo
                </h3>
                <p className="text-sm text-brand-white-muted leading-relaxed font-body text-justify">
                  {meeting.summary}
                </p>
              </div>

              {/* Tópicos Principais */}
              <div className="space-y-3 pt-4 border-t border-white/5">
                <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                  <BookOpen className="w-3.5 h-3.5" />
                  Principais Tópicos Discutidos
                </h3>
                <ul className="space-y-2.5">
                  {meeting.keyPoints.map((pt, i) => (
                    <li key={i} className="flex items-start gap-3 text-sm text-brand-white-muted font-body">
                      <span className={`w-1.5 h-1.5 rounded-full bg-brand-petroleo-light mt-2 flex-shrink-0`} />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Grid de Decisões e Pendências */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/5">
                {/* Decisões */}
                <div className="space-y-3">
                  <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                    <Check className="w-4 h-4 text-green-400" />
                    Decisões Tomadas
                  </h3>
                  {decisoes.length > 0 ? (
                    <ul className="space-y-2">
                      {decisoes.map((dec, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-xs text-brand-white-muted font-body">
                          <span className="w-1.5 h-1.5 rounded-full bg-green-400 mt-1.5 flex-shrink-0" />
                          <span>{dec}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-brand-white-muted italic">Nenhuma decisão explícita registrada.</p>
                  )}
                </div>

                {/* Pendências */}
                <div className="space-y-3">
                  <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                    <Clock className="w-4 h-4 text-amber-400" />
                    Pendências e Próximos Passos
                  </h3>
                  {pendencias.length > 0 ? (
                    <ul className="space-y-2">
                      {pendencias.map((pen, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-xs text-brand-white-muted font-body">
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400 mt-1.5 flex-shrink-0" />
                          <span>{pen}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-xs text-brand-white-muted italic">Sem pendências registradas.</p>
                  )}
                </div>
              </div>

              {/* Responsáveis e Prazos */}
              {(responsaveis.length > 0 || prazos.length > 0) && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-white/5">
                  <div className="space-y-3">
                    <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                      <Users className="w-4 h-4" />
                      Responsabilidades Atribuídas
                    </h3>
                    <ul className="space-y-2">
                      {responsaveis.map((resp, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-xs text-brand-white-muted font-body">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-petroleo-light mt-1.5 flex-shrink-0" />
                          <span>{resp}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="space-y-3">
                    <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                      <Calendar className="w-4 h-4" />
                      Prazos Estimados
                    </h3>
                    <ul className="space-y-2">
                      {prazos.map((prz, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-xs text-brand-white-muted font-body">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-petroleo-light mt-1.5 flex-shrink-0" />
                          <span>{prz}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}

              {/* Riscos e Pontos de Atenção */}
              <div className="space-y-3 pt-4 border-t border-white/5">
                <h3 className="text-xs font-mono font-bold uppercase tracking-wider text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Riscos e Pontos de Atenção
                </h3>
                {risks.length > 0 ? (
                  <ul className="space-y-2">
                    {risks.map((r, i) => (
                      <li key={i} className="flex items-start gap-2.5 text-xs text-red-300/80 font-body bg-red-500/5 border border-red-500/10 rounded-xl p-2.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-red-400 mt-1.5 flex-shrink-0" />
                        <span>{r}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-brand-white-muted italic">Nenhum risco crítico identificado.</p>
                )}
              </div>

              {/* Conclusão */}
              <div className="space-y-2 pt-4 border-t border-white/5">
                <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-1.5`}>
                  <Info className="w-3.5 h-3.5" />
                  Considerações Finais
                </h3>
                <p className="text-sm text-brand-white-muted leading-relaxed font-body italic text-justify">
                  {conclusao}
                </p>
              </div>

            </div>
          )}

        </div>

        {/* Barra Lateral de Decisões e Tarefas (Col 4) */}
        <div className="lg:col-span-4 space-y-6">
          <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-5">
            <h3 className={`text-xs font-mono font-bold uppercase tracking-wider ${getAccentTextClass()} flex items-center gap-2`}>
              <ListTodo className="w-4 h-4" />
              Tarefas & Decisões
            </h3>
            
            <div className="space-y-4">
              {meeting.actionItems && meeting.actionItems.length > 0 ? (
                meeting.actionItems.map((item, index) => (
                  <div key={index} className="flex gap-3 p-3 rounded-2xl bg-white/5 border border-white/5">
                    <div className="h-5 w-5 rounded-md border border-brand-petroleo-border bg-brand-petroleo/5 flex items-center justify-center flex-shrink-0 mt-0.5">
                      <Check className={`w-3 h-3 ${getAccentTextClass()}`} />
                    </div>
                    <span className="text-xs text-brand-white-muted leading-relaxed font-body">
                      {item}
                    </span>
                  </div>
                ))
              ) : (
                <div className="text-xs text-brand-white-muted font-body italic">
                  Nenhum plano de ação identificado para esta reunião.
                </div>
              )}
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
