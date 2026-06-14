import type { Utterance } from '../types';

/**
 * Decodifica o arquivo de áudio carregado em um AudioBuffer
 */
export async function decodeAudioFile(file: Blob): Promise<AudioBuffer> {
  const arrayBuffer = await file.arrayBuffer();
  // Criar AudioContext temporário para decodificação
  const audioCtx = new (window.AudioContext || (window as any).webkitAudioContext)();
  try {
    return await audioCtx.decodeAudioData(arrayBuffer);
  } finally {
    await audioCtx.close();
  }
}

/**
 * Faz o downsample do AudioBuffer original para 16kHz Mono (ideal para Whisper)
 * de forma muito rápida e otimizada via OfflineAudioContext.
 */
export async function downsampleTo16kHzMono(audioBuffer: AudioBuffer): Promise<AudioBuffer> {
  const targetSampleRate = 16000;
  const targetChannels = 1;
  const duration = audioBuffer.duration;
  const targetLength = Math.floor(duration * targetSampleRate);

  const offlineCtx = new OfflineAudioContext(
    targetChannels,
    targetLength,
    targetSampleRate
  );

  // Criar nó de fonte de áudio
  const sourceNode = offlineCtx.createBufferSource();
  sourceNode.buffer = audioBuffer;
  sourceNode.connect(offlineCtx.destination);
  sourceNode.start(0);

  // Iniciar renderização offline (em software, super rápido)
  const renderedBuffer = await offlineCtx.startRendering();
  return renderedBuffer;
}

/**
 * Converte um Float32Array de amostras em um Blob formato WAV de 16-bit PCM
 */
export function convertToWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // Escrever cabeçalho RIFF WAV
  /* RIFF identifier */
  writeString(view, 0, 'RIFF');
  /* file length */
  view.setUint32(4, 36 + samples.length * 2, true);
  /* RIFF type */
  writeString(view, 8, 'WAVE');
  
  /* format chunk identifier */
  writeString(view, 12, 'fmt ');
  /* format chunk length */
  view.setUint32(16, 16, true);
  /* sample format (1 = PCM) */
  view.setUint16(20, 1, true);
  /* channel count (1 = mono) */
  view.setUint16(22, 1, true);
  /* sample rate */
  view.setUint32(24, sampleRate, true);
  /* byte rate (sampleRate * blockAlign) */
  view.setUint32(28, sampleRate * 2, true);
  /* block align (channels * bytes/sample = 1 * 2 = 2) */
  view.setUint16(32, 2, true);
  /* bits per sample (16-bit) */
  view.setUint16(34, 16, true);
  
  /* data chunk identifier */
  writeString(view, 36, 'data');
  /* data chunk length */
  view.setUint32(40, samples.length * 2, true);

  // Escrever amostras convertendo de Float32 [-1, 1] para Int16 [-32768, 32767]
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return new Blob([view], { type: 'audio/wav' });
}

function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

/**
 * Divide o AudioBuffer de 16kHz em chunks de WAV de duração fixa (ex: 10 minutos)
 */
export function sliceAudioBufferToChunks(
  audioBuffer: AudioBuffer,
  chunkDurationSeconds: number
): { blob: Blob; startOffset: number; endOffset: number }[] {
  const sampleRate = audioBuffer.sampleRate;
  const totalLength = audioBuffer.length;
  const channelData = audioBuffer.getChannelData(0); // Canal mono

  const chunkSamples = chunkDurationSeconds * sampleRate;
  const totalChunks = Math.ceil(totalLength / chunkSamples);
  const chunks: { blob: Blob; startOffset: number; endOffset: number }[] = [];

  for (let i = 0; i < totalChunks; i++) {
    const startSample = i * chunkSamples;
    const endSample = Math.min((i + 1) * chunkSamples, totalLength);
    
    // Obter subarray correspondente ao chunk
    const subSamples = channelData.subarray(startSample, endSample);
    const wavBlob = convertToWavBlob(subSamples, sampleRate);

    chunks.push({
      blob: wavBlob,
      startOffset: startSample / sampleRate,
      endOffset: endSample / sampleRate
    });
  }

  return chunks;
}

/**
 * Converte timestamp (ex: "00:15" ou "01:10:05") para segundos
 */
export function parseTimestamp(ts: string): number {
  const parts = ts.split(':').map(Number);
  if (parts.length === 3) {
    // HH:MM:SS
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  // MM:SS
  return parts[0] * 60 + parts[1];
}

/**
 * Converte segundos para string de timestamp (ex: "15:42" ou "01:10:05")
 */
export function formatTimestamp(secs: number): string {
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

/**
 * Ajusta os timestamps dos segmentos retornados de um chunk de transcrição
 * somando o offset inicial do chunk em segundos.
 */
export function adjustChunkTranscriptTimestamps(
  transcript: Utterance[],
  offsetSeconds: number
): Utterance[] {
  return transcript.map(item => {
    const currentSecs = parseTimestamp(item.timestamp);
    const adjustedSecs = currentSecs + offsetSeconds;
    return {
      ...item,
      timestamp: formatTimestamp(adjustedSecs)
    };
  });
}

/**
 * Gera um título automático e inteligente usando data, hora atual e duração formatada
 */
export function generateAutoTitle(type: 'recording' | 'upload', durationStr: string): string {
  const dateObj = new Date();
  const dateStr = dateObj.toLocaleDateString('pt-BR');
  const timeStr = dateObj.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
  const prefix = type === 'recording' ? 'Gravação' : 'Reunião';
  return `${prefix} - ${dateStr} às ${timeStr} (${durationStr})`;
}
