import type { Meeting, MeetingDetail } from '../types';

export const mockMeetings: Meeting[] = [];

export const mockMeetingDetails: Record<string, MeetingDetail> = {};

// Gerador dinâmico de transcrições mockadas para novas gravações ou uploads
export const generateMockMeeting = (title: string, type: 'recording' | 'upload', duration: string, fileSize?: string): MeetingDetail => {
  const id = `meet-${Date.now()}`;
  const now = new Date();
  const dateOptions: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'long', year: 'numeric' };
  const formattedDate = now.toLocaleDateString('pt-BR', dateOptions);

  const mockConversations = [
    { speaker: 'Moderador', text: 'Sejam bem-vindos a esta reunião presencial. Vamos debater as atualizações mais importantes do nosso cronograma de entregas.', timestamp: '00:02' },
    { speaker: 'Apresentador 1', text: 'Eu fiz uma análise preliminar e os dados indicam um aumento substancial no engajamento dos usuários mobile após o ajuste do design fluido.', timestamp: '00:15' },
    { speaker: 'Participante A', text: 'Isso é excelente! No entanto, temos que monitorar se o uso do MediaRecorder API no Safari de iPhones antigos apresenta algum lag de áudio.', timestamp: '00:45' },
    { speaker: 'Apresentador 1', text: 'Já testamos em dois aparelhos iOS antigos e o consumo de memória se manteve estável. A compilação local rodou lisa.', timestamp: '01:10' },
    { speaker: 'Moderador', text: 'Ótimo, isso valida o nosso plano de testes. Podemos dar esse item como concluído e prosseguir para os próximos tópicos da sprint.', timestamp: '01:45' }
  ];

  return {
    id,
    title: title || (type === 'recording' ? 'Gravação Presencial de Reunião' : 'Upload de Áudio Importado'),
    date: formattedDate,
    duration: duration || '01:50',
    type,
    status: 'completed',
    fileSize: fileSize || '1.2 MB',
    summary: `Transcrição automática gerada a partir da gravação/upload de áudio corporativo. Reunião realizada em ${formattedDate} focando em alinhamento de equipe e status do projeto.`,
    keyPoints: [
      'Verificação do comportamento das APIs de áudio nativas em dispositivos móveis.',
      'Validação de carregamento estável e sem vazamentos de memória no Safari e Chrome.',
      'Aprovação da nova interface com estilo premium e gradientes escuros.'
    ],
    actionItems: [
      'Equipe: Executar novos testes integrados com áudios de maior duração (acima de 1 hora).',
      'Infra: Preparar o ambiente para o pipeline de processamento em nuvem no futuro.'
    ],
    transcript: mockConversations
  };
};
