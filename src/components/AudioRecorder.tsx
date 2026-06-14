import React, { useState, useEffect, useRef } from 'react';
import { 
  Mic, 
  Square, 
  Play, 
  Pause, 
  AlertCircle, 
  Clock,
  Loader2,
  Terminal,
  Download,
  PlayCircle
} from 'lucide-react';
import type { BrandConfig } from '../types';
import { generateAutoTitle } from '../utils/audioProcessor';
import { fixWebmDuration } from '../utils/fixWebmDuration';

interface AudioRecorderProps {
  brandConfig: BrandConfig;
  onStartTranscriptionJob: (file: File, title: string, type: 'recording' | 'upload') => void;
  onRecordingStateChange?: (isRecording: boolean) => void;
}

export const AudioRecorder: React.FC<AudioRecorderProps> = ({
  brandConfig,
  onStartTranscriptionJob,
  onRecordingStateChange
}) => {
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [meetingTitle, setMeetingTitle] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [permissionError, setPermissionError] = useState<string | null>(null);
  const [transcriptionError, setTranscriptionError] = useState<string | null>(null);

  // Estados de Diagnóstico e Prévia
  const [diagnosticLogs, setDiagnosticLogs] = useState<string[]>([]);
  const [showDiagnostics, setShowDiagnostics] = useState(true);
  const [lastRecordedUrl, setLastRecordedUrl] = useState<string | null>(null);
  const [lastRecordedSize, setLastRecordedSize] = useState<number | null>(null);
  const [lastRecordedMime, setLastRecordedMime] = useState<string | null>(null);
  
  // Gravador de Mídia
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startTimeRef = useRef<number>(0);
  
  // Reconhecimento de Fala (Web Speech API)
  const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
  const recognitionRef = useRef<any>(null);
  const recognitionTranscriptRef = useRef<{ speaker: string, text: string, timestamp: string }[]>([]);
  
  // Refs de Sincronização para evitar Closures obsoletas nos Eventos
  const isRecordingRef = useRef(false);
  const isPausedRef = useRef(false);
  const secondsRef = useRef(0);

  useEffect(() => {
    isRecordingRef.current = isRecording;
  }, [isRecording]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    secondsRef.current = seconds;
  }, [seconds]);
  
  // Visualizador do Canvas
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const dataArrayRef = useRef<Uint8Array | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Helper de log do console diagnóstico
  const addLog = (message: string) => {
    const timestamp = new Date().toLocaleTimeString('pt-BR');
    setDiagnosticLogs(prev => [`[${timestamp}] ${message}`, ...prev.slice(0, 49)]);
    console.log(`[AudioRecorder] ${message}`);
  };

  // Determinar cores dinâmicas da marca
  const getAccentBgClass = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'from-brand-gold to-brand-gold-dark hover:shadow-[0_0_30px_rgba(202,138,4,0.5)]';
      case 'ocean': return 'from-blue-600 to-blue-800 hover:shadow-[0_0_30px_rgba(59,130,246,0.5)]';
      case 'emerald': return 'from-emerald-600 to-emerald-800 hover:shadow-[0_0_30px_rgba(16,185,129,0.5)]';
      default: return 'from-brand-petroleo to-brand-petroleo-dark hover:shadow-[0_0_30px_rgba(22,78,99,0.5)]';
    }
  };

  // Cronômetro
  useEffect(() => {
    if (isRecording && !isPaused) {
      timerRef.current = window.setInterval(() => {
        setSeconds((prev) => prev + 1);
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
    }
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, isPaused]);

  // Cleanup geral de gravação ao desmontar o componente para evitar vazamento de memória e microfone travado
  useEffect(() => {
    return () => {
      console.log('[AudioRecorder] Executando cleanup ao desmontar...');
      onRecordingStateChange?.(false);
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch (e) {}
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch (e) {}
      }
      if (audioContextRef.current) {
        try {
          audioContextRef.current.close();
        } catch (e) {}
      }
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (streamRef.current) {
        try {
          streamRef.current.getTracks().forEach(track => track.stop());
        } catch (e) {}
      }
    };
  }, [onRecordingStateChange]);

  // Prevenir fechamento acidental da página se estiver gravando
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (isRecordingRef.current) {
        e.preventDefault();
        e.returnValue = 'Uma gravação de áudio está ativa no momento. Se você recarregar ou sair da página, a gravação será permanentemente perdida.';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, []);

  // Formatar tempo em HH:MM:SS
  const formatTime = (totalSecs: number) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return [
      hrs > 0 ? String(hrs).padStart(2, '0') : null,
      String(mins).padStart(2, '0'),
      String(secs).padStart(2, '0'),
    ].filter(Boolean).join(':');
  };

  // Processar o áudio gravado e chamar a API do Groq em background
  const handleRecordingStop = async (audioBlob: Blob) => {
    try {
      addLog(`handleRecordingStop: Iniciando validação. MimeType inicial: ${audioBlob.type}, tamanho = ${audioBlob.size} bytes`);
      
      // Validação do tamanho do arquivo antes de iniciar o upload
      if (!audioBlob || audioBlob.size === 0) {
        throw new Error('A gravação de áudio falhou ou gerou um arquivo vazio (0 bytes). Verifique se o microfone está funcionando e se a permissão foi dada.');
      }

      let processedBlob = audioBlob;
      const durationMs = Date.now() - startTimeRef.current;
      addLog(`handleRecordingStop: Duração calculada via timestamps = ${durationMs}ms`);

      if (audioBlob.type.toLowerCase().includes('webm')) {
        addLog(`handleRecordingStop: Tipo de contêiner WebM detectado. Iniciando correção de metadados de duração...`);
        try {
          processedBlob = await fixWebmDuration(audioBlob, durationMs, {
            logger: (msg) => addLog(`[fix-webm-duration] ${msg}`)
          });
          addLog(`handleRecordingStop: Correção de metadados WebM finalizada. Novo tamanho: ${processedBlob.size} bytes`);
        } catch (fixErr: any) {
          addLog(`handleRecordingStop: Erro ao aplicar correção no WebM: ${fixErr.message || fixErr}`);
        }
      } else {
        addLog(`handleRecordingStop: Contêiner não WebM (${audioBlob.type}). Omitindo patch de duração.`);
      }

      // Validação final do blob
      if (!processedBlob || processedBlob.size === 0) {
        throw new Error('O arquivo de gravação está vazio (0 bytes). Gravação inválida.');
      }
      if (processedBlob.size < 1000) {
        addLog(`WARNING: Tamanho do áudio muito curto (${processedBlob.size} bytes). O áudio pode conter apenas cabeçalho ou estar corrompido.`);
      }

      // Salvar a URL local para teste de reprodução no navegador
      const localUrl = URL.createObjectURL(processedBlob);
      setLastRecordedUrl(localUrl);
      setLastRecordedSize(processedBlob.size);
      setLastRecordedMime(processedBlob.type);
      addLog(`handleRecordingStop: Prévia local disponível para teste.`);

      // Determinar a extensão correta com base no mimeType do blob
      let extension = 'webm';
      const mime = processedBlob.type.toLowerCase();
      if (mime.includes('ogg')) {
        extension = 'ogg';
      } else if (mime.includes('mp4') || mime.includes('m4a') || mime.includes('aac')) {
        extension = 'm4a';
      } else if (mime.includes('wav')) {
        extension = 'wav';
      } else if (mime.includes('mpeg') || mime.includes('mp3')) {
        extension = 'mp3';
      }

      // Criar arquivo a partir do Blob com a extensão correta correspondente ao container real
      const filename = `gravacao-${Date.now()}.${extension}`;
      const file = new File([processedBlob], filename, { type: processedBlob.type });

      addLog(`handleRecordingStop: Arquivo de upload criado. Nome: ${filename}, Tipo: ${file.type}`);

      // Iniciar a transcrição em background
      const finalTitle = meetingTitle.trim() || generateAutoTitle('recording', formatTime(seconds));
      onStartTranscriptionJob(file, finalTitle, 'recording');
      addLog(`handleRecordingStop: Upload e job de transcrição iniciados no backend.`);

      // Resetar os estados locais do gravador
      setIsRecording(false);
      setIsPaused(false);
      onRecordingStateChange?.(false);
      setSeconds(0);
      setMeetingTitle('');
    } catch (err: any) {
      console.error('Erro ao iniciar processamento da gravação:', err);
      addLog(`ERRO: ${err.message || String(err)}`);
      setTranscriptionError(err.message || 'Falha ao processar arquivo de áudio gravado.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Iniciar Gravação
  const startRecording = async () => {
    setPermissionError(null);
    setTranscriptionError(null);
    audioChunksRef.current = [];
    recognitionTranscriptRef.current = [];
    startTimeRef.current = Date.now();
    addLog('startRecording: Iniciando captura de áudio...');

    try {
      // Obter permissão do microfone
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Configurar analisador de áudio real
      setupAudioAnalyser(stream);

      // Iniciar SpeechRecognition
      if (SpeechRecognition) {
        const recognition = new SpeechRecognition();
        recognition.continuous = true;
        recognition.interimResults = false;
        recognition.lang = 'pt-BR';

        recognition.onresult = (event: any) => {
          const latestResultIndex = event.resultIndex;
          const result = event.results[latestResultIndex];
          if (result.isFinal) {
            const text = result[0].transcript.trim();
            if (text) {
              const currentSecs = secondsRef.current;
              const min = Math.floor(currentSecs / 60);
              const sec = currentSecs % 60;
              const timestampStr = `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
              
              recognitionTranscriptRef.current.push({
                speaker: 'Minha Voz',
                text: text,
                timestamp: timestampStr
              });
              addLog(`SpeechRecognition: "${text}"`);
            }
          }
        };

        recognition.onerror = (e: any) => {
          console.error('Speech recognition error:', e);
          addLog(`SpeechRecognition ERRO: ${e.error}`);
        };

        recognition.onend = () => {
          // Reinicia automaticamente se ainda estivermos gravando e não pausado
          if (isRecordingRef.current && !isPausedRef.current) {
            try {
              recognitionRef.current.start();
            } catch (err) {}
          }
        };

        recognitionRef.current = recognition;
        recognition.start();
        addLog('SpeechRecognition iniciado.');
      }

      // Escolher o melhor mimeType compatível com o navegador
      let options = {};
      const mimeTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/ogg;codecs=opus',
        'audio/ogg',
        'audio/mp4',
        'audio/aac'
      ];
      
      let selectedMimeType = '';
      for (const mime of mimeTypes) {
        if (MediaRecorder.isTypeSupported(mime)) {
          selectedMimeType = mime;
          options = { mimeType: mime };
          break;
        }
      }
      
      addLog(`MediaRecorder: mimeType suportado selecionado: ${selectedMimeType || 'Padrão do navegador'}`);
      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
          addLog(`ondataavailable: Chunk recebido de ${event.data.size} bytes. Total chunks = ${audioChunksRef.current.length}`);
        }
      };

      mediaRecorder.onstop = async () => {
        addLog('MediaRecorder.onstop disparado. Finalizando trilhas de mídia...');
        // Encerrar faixas do stream
        stream.getTracks().forEach(track => track.stop());
        
        // Criar blob e finalizar
        const recordedMimeType = mediaRecorder.mimeType || 'audio/webm';
        const audioBlob = new Blob(audioChunksRef.current, { type: recordedMimeType });

        addLog(`MediaRecorder.onstop: Finalizado. Chunks = ${audioChunksRef.current.length}, MimeType real = ${audioBlob.type}, tamanho = ${audioBlob.size} bytes`);

        // Parar SpeechRecognition
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch (e) {}
        }

        // Chamar manipulador assíncrono para transcrição via Groq Whisper API
        await handleRecordingStop(audioBlob);
      };

      mediaRecorder.start(1000); // chunk por segundo
      addLog('MediaRecorder iniciado com timeslice = 1000ms (start).');
      setIsRecording(true);
      setIsPaused(false);
      onRecordingStateChange?.(true);
    } catch (err: any) {
      console.error('Erro ao acessar microfone:', err);
      addLog(`Erro ao acessar microfone: ${err.message || String(err)}`);
      setPermissionError('Microfone bloqueado ou indisponível. Conceda permissão nas configurações do navegador.');
      onRecordingStateChange?.(false);
    }
  };

  // Configurar Analisador de Áudio real ou fallbacks
  const setupAudioAnalyser = (stream: MediaStream) => {
    try {
      const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
      audioContextRef.current = audioCtx;

      const source = audioCtx.createMediaStreamSource(stream);
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 256;
      
      const bufferLength = analyser.frequencyBinCount;
      const dataArray = new Uint8Array(bufferLength);
      
      source.connect(analyser);
      
      analyserRef.current = analyser;
      dataArrayRef.current = dataArray;
      addLog('setupAudioAnalyser: Analisador de áudio Web Audio API configurado.');
    } catch (e) {
      addLog('setupAudioAnalyser: Web Audio API não suportada. Fallback visual ativado.');
      console.warn("Web Audio API analisador não pôde ser iniciado. Caindo no visualizador procedural.");
    }
  };

  // Pausar Gravação
  const pauseRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      if (isPaused) {
        addLog('pauseRecording: Retomando gravação...');
        mediaRecorderRef.current.resume();
        setIsPaused(false);
        if (recognitionRef.current) {
          try {
            recognitionRef.current.start();
          } catch (e) {}
        }
      } else {
        addLog('pauseRecording: Pausando gravação...');
        mediaRecorderRef.current.pause();
        setIsPaused(true);
        if (recognitionRef.current) {
          try {
            recognitionRef.current.stop();
          } catch (e) {}
        }
      }
    }
  };

  // Parar Gravação
  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording && !isSubmitting) {
      addLog('stopRecording: Parando gravação...');
      setIsSubmitting(true);
      mediaRecorderRef.current.stop();
      // Parar animação de desenho do canvas
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (audioContextRef.current) {
        audioContextRef.current.close();
      }
    }
  };

  // Efeito para desenhar a onda no canvas (microfone real ou simulação)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    canvas.width = canvas.offsetWidth * window.devicePixelRatio;
    canvas.height = canvas.offsetHeight * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);

    const draw = () => {
      // Loop de renderização
      animationFrameRef.current = requestAnimationFrame(draw);
      
      const logicalWidth = canvas.width / window.devicePixelRatio;
      const logicalHeight = canvas.height / window.devicePixelRatio;

      // Limpar tela com leve rastro transparente
      ctx.fillStyle = 'rgba(6, 14, 22, 0.2)';
      ctx.fillRect(0, 0, logicalWidth, logicalHeight);

      // Linha central
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#0891b2'; // Azul Petróleo padrão

      // Aplicar cor customizada
      if (brandConfig.accentColor === 'gold') ctx.strokeStyle = '#ca8a04';
      if (brandConfig.accentColor === 'ocean') ctx.strokeStyle = '#3b82f6';
      if (brandConfig.accentColor === 'emerald') ctx.strokeStyle = '#10b981';

      // Desenhar
      ctx.beginPath();
      
      const points = 60;
      const sliceWidth = logicalWidth / points;
      let x = 0;

      // Se estiver gravando e não pausado
      if (isRecording && !isPaused) {
        const values: number[] = [];

        // Ler dados do analisador real se disponível
        if (analyserRef.current && dataArrayRef.current) {
          analyserRef.current.getByteFrequencyData(dataArrayRef.current as any);
          // Converter frequências em alturas de onda
          for (let i = 0; i < points; i++) {
            const dataIndex = Math.floor((i / points) * dataArrayRef.current.length);
            const val = dataArrayRef.current[dataIndex] / 255;
            values.push(val);
          }
        } else {
          // Fallback procedural baseada em senos e cossenos para simular onda premium
          const time = Date.now() * 0.006;
          for (let i = 0; i < points; i++) {
            const angle = (i / points) * Math.PI * 4;
            const sineVal = Math.sin(angle + time) * Math.cos(angle * 0.5 - time * 0.3);
            values.push(Math.abs(sineVal) * 0.7); // amplitude
          }
        }

        // Desenhar a onda simétrica ou dupla
        for (let i = 0; i < points; i++) {
          const amplitude = values[i] * (logicalHeight * 0.4);
          const y = (logicalHeight / 2) + (i % 2 === 0 ? amplitude : -amplitude) * Math.sin((i / points) * Math.PI);
          
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }
      } else {
        // Linha reta em silêncio com leve tremor procedural
        const time = Date.now() * 0.002;
        for (let i = 0; i < points; i++) {
          const y = (logicalHeight / 2) + Math.sin((i / points) * Math.PI + time) * 1.5;
          if (i === 0) {
            ctx.moveTo(x, y);
          } else {
            ctx.lineTo(x, y);
          }
          x += sliceWidth;
        }
      }

      ctx.stroke();
    };

    draw();

    // Redimensionar no resize do navegador
    const handleResize = () => {
      if (!canvasRef.current) return;
      canvas.width = canvasRef.current.offsetWidth * window.devicePixelRatio;
      canvas.height = canvasRef.current.offsetHeight * window.devicePixelRatio;
      const ctx2 = canvas.getContext('2d');
      if (ctx2) ctx2.scale(window.devicePixelRatio, window.devicePixelRatio);
    };

    window.addEventListener('resize', handleResize);
    
    return () => {
      window.removeEventListener('resize', handleResize);
      if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [isRecording, isPaused, brandConfig]);

  return (
    <div className="space-y-8 animate-fade-in relative z-20">
      
      {/* Informações da gravação */}
      <div className="max-w-3xl mx-auto text-center space-y-3">
        <span className="text-xs font-mono font-bold uppercase tracking-widest text-brand-petroleo-light bg-brand-petroleo/10 px-3 py-1 rounded-full border border-brand-petroleo-border">
          Gravação Presencial Local
        </span>
        <h2 className="font-display font-bold text-2xl md:text-3xl text-white tracking-tight">
          Grave sua Reunião em Tempo Real
        </h2>
        <p className="text-sm text-brand-white-muted font-body max-w-xl mx-auto">
          Utilize o microfone integrado do celular ou computador. Toda a gravação e processamento ocorrem localmente no navegador, de forma 100% segura.
        </p>
      </div>

      <div className="max-w-2xl mx-auto glass-panel rounded-3xl p-6 md:p-8 border border-brand-petroleo-border/60 shadow-2xl space-y-8 relative overflow-hidden">
        
        {/* Spot de luz decorativa de gravação */}
        {isRecording && (
          <div className="absolute top-0 right-0 w-24 h-24 bg-red-500/10 rounded-full blur-2xl animate-pulse" />
        )}

        {/* Input de Título da Reunião */}
        <div className="space-y-2">
          <label className="text-xs font-semibold text-brand-white-muted font-body uppercase tracking-wider">
            Título da Reunião (Opcional)
          </label>
          <input
            type="text"
            value={meetingTitle}
            onChange={(e) => setMeetingTitle(e.target.value)}
            disabled={isRecording}
            placeholder="Ex: Alinhamento Geral de TI / Reunião com Cliente"
            className="w-full bg-white/5 border border-brand-petroleo-border/80 rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-brand-petroleo-light focus:ring-1 focus:ring-brand-petroleo/20 transition-all font-body text-sm disabled:opacity-50 disabled:cursor-not-allowed"
          />
        </div>

        {/* Exibição da Onda no Canvas */}
        <div className="relative rounded-2xl overflow-hidden bg-brand-black-pure border border-white/5 h-40 flex items-center justify-center">
          <canvas 
            ref={canvasRef} 
            className="absolute inset-0 w-full h-full"
          />

          {/* Status Overlay */}
          <div className="absolute top-4 left-4 flex items-center gap-2 px-2.5 py-1 rounded-full bg-black/50 border border-white/10 backdrop-blur-md">
            <span className={`w-2 h-2 rounded-full ${isRecording ? (isPaused ? 'bg-yellow-400' : 'bg-red-500 animate-pulse') : 'bg-white/40'}`} />
            <span className="text-[10px] font-mono uppercase tracking-wider text-white/80">
              {!isRecording ? 'Aguardando' : (isPaused ? 'Pausado' : 'Gravando')}
            </span>
          </div>

          {/* Cronômetro Centralizado */}
          <div className="relative z-10 flex flex-col items-center justify-center">
            <span className="text-4xl md:text-5xl font-mono font-bold tracking-tight text-white drop-shadow-[0_2px_8px_rgba(0,0,0,0.8)]">
              {formatTime(seconds)}
            </span>
            {isRecording && (
              <span className="text-[10px] text-brand-white-muted font-mono tracking-wider mt-1 uppercase">
                {isPaused ? 'Clique em Retomar' : 'Áudio Sendo Captado'}
              </span>
            )}
          </div>
        </div>

        {/* Controles do Gravador */}
        <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
          {!isRecording ? (
            <button
              onClick={startRecording}
              disabled={isSubmitting}
              className={`
                w-full sm:w-auto relative flex items-center justify-center gap-3 bg-gradient-to-r ${getAccentBgClass()} text-white px-8 py-4.5 rounded-2xl font-bold font-body text-sm shadow-xl transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed
              `}
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Enviando áudio...</span>
                </>
              ) : (
                <>
                  <Mic className="w-5 h-5 animate-pulse" />
                  <span>Iniciar Nova Gravação</span>
                </>
              )}
            </button>
          ) : (
            <div className="flex flex-wrap items-center justify-center gap-4 w-full">
              {/* Botão Pausar / Retomar */}
              <button
                onClick={pauseRecording}
                disabled={isSubmitting}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 border border-white/15 bg-white/5 hover:bg-white/10 text-white px-6 py-4 rounded-2xl font-semibold font-body text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isPaused ? <Play className="w-4 h-4 text-green-400" /> : <Pause className="w-4 h-4 text-yellow-400" />}
                <span>{isPaused ? 'Retomar Gravação' : 'Pausar'}</span>
              </button>

              {/* Botão Finalizar / Salvar */}
              <button
                onClick={stopRecording}
                disabled={isSubmitting}
                className="flex-1 sm:flex-none flex items-center justify-center gap-2 bg-red-600 hover:bg-red-500 text-white px-6 py-4 rounded-2xl font-bold font-body text-sm shadow-[0_4px_15px_rgba(239,68,68,0.3)] transition-all hover:-translate-y-0.5 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Enviando...</span>
                  </>
                ) : (
                  <>
                    <Square className="w-4 h-4" />
                    <span>Finalizar & Transcrever</span>
                  </>
                )}
              </button>
            </div>
          )}
        </div>

        {/* Mensagens de Erro */}
        {permissionError && (
          <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold font-body flex items-start gap-3">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{permissionError}</span>
          </div>
        )}

        {transcriptionError && (
          <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-red-400 text-xs font-semibold font-body flex items-start gap-3">
            <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
            <span>{transcriptionError}</span>
          </div>
        )}

        {/* Prévia de Áudio (Local Audio Player para teste no Navegador) */}
        {lastRecordedUrl && (
          <div className="p-5 rounded-2xl bg-white/5 border border-brand-petroleo-border/60 backdrop-blur-md space-y-4">
            <div className="flex items-center gap-2 text-brand-petroleo-light font-body font-bold text-sm">
              <PlayCircle className="w-4 h-4 text-cyan-400" />
              <span>Última Gravação Realizada (Prévia Local)</span>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-4">
              <audio 
                src={lastRecordedUrl} 
                controls 
                className="w-full h-10 accent-brand-petroleo-light rounded-lg bg-white/5 px-2"
              />
              <a 
                href={lastRecordedUrl} 
                download={`gravacao-teste-${Date.now()}.${lastRecordedMime?.includes('ogg') ? 'ogg' : (lastRecordedMime?.includes('mp4') || lastRecordedMime?.includes('aac') ? 'm4a' : 'webm')}`}
                className="flex items-center justify-center gap-2 bg-brand-petroleo hover:bg-brand-petroleo-dark text-white px-4 py-2 rounded-xl text-xs font-semibold font-body transition-all hover:scale-[1.02] active:scale-[0.98] w-full sm:w-auto"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Baixar</span>
              </a>
            </div>
            <div className="text-[10px] font-mono text-brand-white-muted flex flex-wrap gap-x-4">
              <span>Tamanho: {(lastRecordedSize! / 1024).toFixed(1)} KB</span>
              <span>Formato: {lastRecordedMime}</span>
            </div>
          </div>
        )}

        {/* Painel de Diagnóstico em Tempo Real */}
        <div className="rounded-2xl border border-brand-petroleo-border/30 bg-black/40 overflow-hidden">
          <button 
            type="button"
            onClick={() => setShowDiagnostics(!showDiagnostics)}
            className="w-full flex items-center justify-between px-4 py-3 bg-brand-petroleo/10 hover:bg-brand-petroleo/20 border-b border-brand-petroleo-border/20 text-xs font-bold font-mono text-cyan-400 transition-all cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 animate-pulse" />
              <span>LOGS DE DIAGNÓSTICO DO MICROFONE</span>
            </div>
            <span className="text-[10px] text-white/50">{showDiagnostics ? 'Ocultar' : 'Mostrar'}</span>
          </button>
          {showDiagnostics && (
            <div className="p-4 font-mono text-[10px] text-emerald-400/90 space-y-1.5 max-h-40 overflow-y-auto scrollbar-thin select-text">
              {diagnosticLogs.length === 0 ? (
                <div className="text-white/40 italic">Nenhum evento registrado ainda. Inicie a gravação para ver os logs do MediaRecorder.</div>
              ) : (
                diagnosticLogs.map((log, idx) => (
                  <div key={idx} className="whitespace-pre-wrap leading-relaxed border-b border-white/5 pb-1 last:border-0 last:pb-0">
                    {log}
                  </div>
                ))
              )}
            </div>
          )}
        </div>

        {/* Dica de Microfone */}
        <div className="pt-6 border-t border-brand-petroleo-border/40 flex items-center gap-3 justify-center text-xs text-brand-white-muted font-body">
          <Clock className="w-3.5 h-3.5" />
          <span>O navegador solicitará permissão de uso do seu microfone.</span>
        </div>

      </div>

    </div>
  );
};
