export interface BrandConfig {
  companyName: string;
  logoUrl?: string;
  accentColor: string; // 'petroleo' | 'gold' | 'ocean' | 'emerald'
  heroImageUrl?: string;
}

export interface Utterance {
  speaker: string;
  text: string;
  timestamp: string; // ex: "00:15"
}

export interface Meeting {
  id: string;
  title: string;
  date: string;
  duration: string; // ex: "15:42"
  type: 'recording' | 'upload';
  status: 'processing' | 'completed';
  audioUrl?: string;
  fileSize?: string;
  favorite?: boolean;
  tags?: string[];
}

export interface MeetingDetail extends Meeting {
  transcript: Utterance[];
  summary: string;
  keyPoints: string[];
  actionItems: string[];
  cliente?: string;
  participantes?: string[];
  objetivo?: string;
  decisoes?: string[];
  pendencias?: string[];
  responsaveis?: string[];
  prazos?: string[];
  riscos?: string[];
  conclusao?: string;
  favorite?: boolean;
  tags?: string[];
}

export interface JobChunk {
  index: number;
  status: 'pending' | 'uploading' | 'transcribing' | 'completed' | 'failed';
  progress: number; // 0 a 100% de upload
  text?: string;
  transcript?: Utterance[];
}

export interface TranscriptionJob {
  id: string;
  title: string;
  date: string;
  duration: string; // ex: "15:42" ou "01:10:05"
  durationSeconds: number;
  fileSize: string;
  type: 'recording' | 'upload';
  status: 'idle' | 'decoding' | 'compressing' | 'uploading' | 'transcribing' | 'waiting_rate_limit' | 'paused_rate_limit' | 'generating_summary' | 'generating_ata' | 'completed' | 'failed';
  currentChunkIndex: number;
  totalChunks: number;
  chunks: JobChunk[];
  error?: string;
  errorStage?: 'decoding' | 'compressing' | 'uploading' | 'transcribing' | 'summarizing' | 'consolidating';
  errorDetails?: string;
  audioBlob?: Blob; // Opcional no estado em memória do React, obrigatório no IndexedDB
  rateLimitResumeTime?: number;
  nextAttemptTime?: string;
  currentSummaryIndex?: number;
  totalSummaries?: number;
  logs?: string[];
  rateLimitAttempts?: number;
}
