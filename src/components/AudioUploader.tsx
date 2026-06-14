import React, { useState, useRef } from 'react';
import { 
  UploadCloud, 
  FileAudio, 
  CheckCircle2, 
  Loader2, 
  Sparkles, 
  Trash2,
  Clock,
  HardDrive
} from 'lucide-react';
import type { BrandConfig } from '../types';
import { generateAutoTitle } from '../utils/audioProcessor';

interface AudioUploaderProps {
  brandConfig: BrandConfig;
  onStartTranscriptionJob: (file: File, title: string, type: 'recording' | 'upload') => void;
}

export const AudioUploader: React.FC<AudioUploaderProps> = ({
  brandConfig,
  onStartTranscriptionJob
}) => {
  const [dragActive, setDragActive] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [duration, setDuration] = useState<string>('00:00');
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'processing' | 'completed'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Formatar tamanho de bytes para KB/MB
  const formatBytes = (bytes: number, decimals = 1) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  };

  // Formatar duração em MM:SS ou HH:MM:SS
  const formatDuration = (secs: number) => {
    const hours = Math.floor(secs / 3600);
    const minutes = Math.floor((secs % 3600) / 60);
    const seconds = Math.floor(secs % 60);

    return [
      hours > 0 ? String(hours).padStart(2, '0') : null,
      String(minutes).padStart(2, '0'),
      String(seconds).padStart(2, '0')
    ].filter(Boolean).join(':');
  };

  // Extrair duração do arquivo de áudio carregando-o em um elemento de áudio
  const getAudioDuration = (audioFile: File): Promise<number> => {
    return new Promise((resolve) => {
      const objectUrl = URL.createObjectURL(audioFile);
      const audio = new Audio();
      audio.src = objectUrl;
      audio.addEventListener('loadedmetadata', () => {
        URL.revokeObjectURL(objectUrl);
        resolve(audio.duration);
      });
      audio.addEventListener('error', () => {
        URL.revokeObjectURL(objectUrl);
        resolve(120); // fallback duration in seconds
      });
    });
  };

  // Gerenciamento de Drag & Drop
  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const processFile = async (selectedFile: File) => {
    const validTypes = [
      'audio/mp3', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 
      'audio/m4a', 'audio/x-m4a', 'audio/aac', 'audio/x-aac',
      'audio/ogg', 'audio/x-ogg', 'video/ogg', 'application/ogg'
    ];
    // Alguns sistemas operacionais mobile ou navegadores não passam a mimetype completa do áudio
    const isValidExtension = /\.(mp3|wav|m4a|aac|ogg)$/i.test(selectedFile.name);
    
    if (validTypes.includes(selectedFile.type) || isValidExtension) {
      setFile(selectedFile);
      setStatus('idle');
      setProgress(0);
      setMeetingTitle(selectedFile.name.replace(/\.[^/.]+$/, ""));
      
      // Obter duração real do áudio
      const audioDuration = await getAudioDuration(selectedFile);
      setDuration(formatDuration(audioDuration));
    } else {
      alert('Formato de arquivo não suportado. Por favor, envie arquivos nos formatos MP3, WAV, M4A, AAC ou OGG (WhatsApp).');
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      processFile(e.dataTransfer.files[0]);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    e.preventDefault();
    if (e.target.files && e.target.files[0]) {
      processFile(e.target.files[0]);
    }
  };

  // Inicia o processamento em background usando a fila do App
  const startProcessing = () => {
    if (!file || isSubmitting) return;
    setIsSubmitting(true);
    const finalTitle = meetingTitle.trim() || generateAutoTitle('upload', duration);
    onStartTranscriptionJob(file, finalTitle, 'upload');
  };

  const removeFile = () => {
    setFile(null);
    setDuration('00:00');
    setProgress(0);
    setStatus('idle');
    setError(null);
  };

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
      case 'gold': return 'from-brand-gold to-brand-gold-dark hover:shadow-[0_0_25px_rgba(202,138,4,0.35)]';
      case 'ocean': return 'from-blue-600 to-blue-800 hover:shadow-[0_0_25px_rgba(59,130,246,0.35)]';
      case 'emerald': return 'from-emerald-600 to-emerald-800 hover:shadow-[0_0_25px_rgba(16,185,129,0.35)]';
      default: return 'from-brand-petroleo to-brand-petroleo-dark hover:shadow-[0_0_25px_rgba(22,78,99,0.35)]';
    }
  };

  return (
    <div className="space-y-8 animate-fade-in relative z-20">
      
      {/* Informações da página */}
      <div className="max-w-3xl mx-auto text-center space-y-3">
        <span className="text-xs font-mono font-bold uppercase tracking-widest text-brand-petroleo-light bg-brand-petroleo/10 px-3 py-1 rounded-full border border-brand-petroleo-border">
          Processamento Inteligente local
        </span>
        <h2 className="font-display font-bold text-2xl md:text-3xl text-white tracking-tight">
          Suba seus Arquivos de Áudio
        </h2>
        <p className="text-sm text-brand-white-muted font-body max-w-xl mx-auto">
          Suporta os formatos mais utilizados do mercado. Perfeito para gravações externas feitas em gravadores dedicados ou celulares.
        </p>
      </div>

      <div className="max-w-2xl mx-auto glass-panel rounded-3xl p-6 md:p-8 border border-brand-petroleo-border/60 shadow-2xl space-y-8">
        
        {/* Zona de Drop ou Upload */}
        {status === 'idle' && !file && (
          <div
            onDragEnter={handleDrag}
            onDragOver={handleDrag}
            onDragLeave={handleDrag}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            className={`
              border-2 border-dashed rounded-2xl p-8 md:p-12 text-center cursor-pointer transition-all duration-300 flex flex-col items-center justify-center space-y-4
              ${dragActive 
                ? 'border-brand-petroleo-light bg-brand-petroleo/10 scale-[0.99]' 
                : 'border-brand-petroleo-border/80 hover:border-brand-petroleo-light/50 bg-white/5'
              }
            `}
          >
            <input
              ref={fileInputRef}
              type="file"
              onChange={handleChange}
              accept="audio/*,audio/ogg,video/ogg,application/ogg,.ogg"
              className="hidden"
            />
            <div className={`p-4 rounded-full bg-white/5 border border-white/10 ${getAccentText()}`}>
              <UploadCloud className="w-10 h-10 animate-bounce" />
            </div>
            <div>
              <p className="text-base font-semibold text-white">Arraste seu áudio aqui</p>
              <p className="text-xs text-brand-white-muted mt-1 font-body">ou clique para navegar nos arquivos do aparelho</p>
            </div>
            <div className="flex gap-3 text-[10px] font-mono text-brand-white-muted border-t border-white/10 pt-4 mt-2">
              <span>MP3</span>
              <span>WAV</span>
              <span>M4A</span>
              <span>AAC</span>
              <span>OGG (WhatsApp)</span>
            </div>
          </div>
        )}

        {/* Card do Arquivo Selecionado */}
        {file && (
          <div className="space-y-6">
            
            {/* Detalhes do arquivo */}
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-white/5 border border-white/10 relative overflow-hidden">
              <div className={`p-3 rounded-xl bg-brand-petroleo/10 ${getAccentText()}`}>
                <FileAudio className="w-8 h-8" />
              </div>
              <div className="flex-1 min-w-0">
                <span className="text-sm font-semibold text-white truncate block">{file.name}</span>
                <div className="flex items-center gap-4 text-xs text-brand-white-muted font-body mt-1">
                  <span className="flex items-center gap-1">
                    <Clock className="w-3.5 h-3.5" />
                    Duração: {duration}
                  </span>
                  <span className="flex items-center gap-1">
                    <HardDrive className="w-3.5 h-3.5" />
                    Tamanho: {formatBytes(file.size)}
                  </span>
                </div>
              </div>
              
              {status === 'idle' && (
                <button
                  onClick={removeFile}
                  className="p-2 rounded-xl hover:bg-red-500/10 text-brand-white-muted hover:text-red-400 transition-colors"
                  title="Excluir arquivo"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
            </div>
 
            {/* Input de Título Personalizado */}
            {status === 'idle' && (
              <div className="space-y-2">
                <label className="text-xs font-semibold text-brand-white-muted font-body uppercase tracking-wider">
                  Título da Reunião (Nome Personalizado)
                </label>
                <input
                  type="text"
                  value={meetingTitle}
                  onChange={(e) => setMeetingTitle(e.target.value)}
                  placeholder="Ex: Reunião Cliente XPTO / Alinhamento"
                  className="w-full bg-white/5 border border-brand-petroleo-border/80 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-brand-petroleo-light focus:ring-1 focus:ring-brand-petroleo/20 transition-all font-body text-sm"
                />
              </div>
            )}

            {/* Barra de Progresso e Ações */}
            {status === 'idle' && (
              <button
                onClick={startProcessing}
                disabled={isSubmitting}
                className={`
                  w-full relative flex items-center justify-center gap-3 bg-gradient-to-r ${getAccentBg()} text-white py-4 rounded-2xl font-bold font-body text-sm shadow-xl transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed
                `}
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-5 h-5 animate-spin" />
                    <span>Iniciando Transcrição...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-5 h-5 animate-pulse" />
                    <span>Processar & Transcrever Áudio</span>
                  </>
                )}
              </button>
            )}

            {/* Progresso do Upload/IA */}
            {(status === 'uploading' || status === 'processing') && (
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-body">
                  <span className="text-brand-white-muted flex items-center gap-2">
                    {status === 'uploading' ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-petroleo-light" />
                        Carregando arquivo localmente...
                      </>
                    ) : (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-petroleo-light" />
                        IA Transcrevendo áudio...
                      </>
                    )}
                  </span>
                  <span className="font-mono text-white font-semibold">
                    {status === 'uploading' ? `${progress}%` : 'Processando'}
                  </span>
                </div>
                
                {/* Track da Barra de Progresso */}
                <div className="h-2 w-full bg-white/5 rounded-full overflow-hidden border border-white/10">
                  <div 
                    className={`h-full bg-brand-petroleo rounded-full transition-all duration-300`} 
                    style={{ width: `${status === 'uploading' ? progress : 90}%` }}
                  />
                </div>
              </div>
            )}

            {/* Concluído */}
            {status === 'completed' && (
              <div className="p-4 rounded-2xl bg-green-500/10 border border-green-500/30 text-green-400 text-sm font-semibold font-body animate-fade-in flex items-center gap-3">
                <CheckCircle2 className="w-5 h-5 flex-shrink-0" />
                <span>Transcrição finalizada com sucesso! A reunião foi adicionada à sua biblioteca.</span>
              </div>
            )}

            {/* Erro */}
            {error && (
              <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30 text-red-400 text-sm font-semibold font-body animate-fade-in flex items-center gap-3">
                <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

          </div>
        )}

        {/* Dicas adicionais */}
        <div className="pt-6 border-t border-brand-petroleo-border/40 text-center text-xs text-brand-white-muted font-body leading-relaxed max-w-md mx-auto">
          Os formatos recomendados são MP3 e WAV para transcrição rápida. Certifique-se de que a voz está nítida no arquivo de origem.
        </div>

      </div>

    </div>
  );
};
