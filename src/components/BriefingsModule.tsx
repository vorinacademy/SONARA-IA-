import React, { useState, useEffect, useRef } from 'react';
import { 
  FileText, 
  Loader2, 
  Plus, 
  Search, 
  Trash2, 
  Copy, 
  Upload, 
  AlertCircle, 
  ArrowLeft, 
  Save, 
  Sparkles, 
  Check, 
  Eye,
  FileCheck,
  X,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import type { BrandConfig } from '../types';
import * as briefingService from '../utils/briefingService';
import type { Briefing, BriefingJob } from '../utils/briefingService';

const GEMINI_MODEL = 'gemini-2.5-flash';

interface BriefingsModuleProps {
  brandConfig: BrandConfig;
}

export const BriefingsModule: React.FC<BriefingsModuleProps> = ({ brandConfig }) => {
  // Estados para o Painel de Diagnóstico da Geração (Persistente)
  interface DiagnosticEntry {
    timestamp: string;
    message: string;
    status: 'info' | 'success' | 'failed' | 'warning' | 'running' | 'pending';
  }
  interface DiagnosticError {
    etapa: string;
    endpoint: string;
    status: number;
    message: string;
    stack?: string;
  }
  const [diagnostics, setDiagnostics] = useState<DiagnosticEntry[]>([]);
  const [diagError, setDiagError] = useState<DiagnosticError | null>(null);
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const activeJobIdRef = useRef<string | null>(null);

  // Estados de Visualização
  const [view, setView] = useState<'list' | 'create' | 'editor'>('list');
  const [briefings, setBriefings] = useState<Briefing[]>([]);
  const [selectedBriefing, setSelectedBriefing] = useState<Briefing | null>(null);
  
  // Estados de Carregamento e Erros da Biblioteca
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filterModel, setFilterModel] = useState<string>('all');

  // Estados de Tarefas em Background (Jobs)
  const [jobs, setJobs] = useState<BriefingJob[]>([]);
  const jobsRef = useRef<BriefingJob[]>([]);
  useEffect(() => {
    jobsRef.current = jobs;
  }, [jobs]);
  const [expandedJobIds, setExpandedJobIds] = useState<Record<string, boolean>>({});
  const [notification, setNotification] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Estados do Editor
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('preview');
  const [editName, setEditName] = useState('');
  const [editClient, setEditClient] = useState('');
  const [editContent, setEditContent] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Estados de Criação de Novo Briefing
  const [file, setFile] = useState<File | null>(null);
  const [customName, setCustomName] = useState('');
  const [customClient, setCustomClient] = useState('');
  const [selectedModels, setSelectedModels] = useState<string[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [models, setModels] = useState<any[]>([]);

  useEffect(() => {
    const fetchModels = async () => {
      try {
        const data = await briefingService.getBriefingModels();
        const sorted = data.sort((a, b) => a.order - b.order);
        const list: any[] = [];
        
        sorted.forEach(m => {
          if (m.id !== 'dossier') {
            const paddedOrder = String(m.order).padStart(2, '0');
            list.push({
              id: m.id,
              name: `${paddedOrder} - ${m.name}`,
              desc: m.desc
            });
          }
        });
        
        list.push({
          id: 'all',
          name: 'Gerar Todos',
          desc: 'Gera individualmente todos os briefings estratégicos ativos acima'
        });
        
        const dossierModel = sorted.find(m => m.id === 'dossier');
        if (dossierModel) {
          list.push({
            id: 'dossier',
            name: 'Gerar Dossiê Completo',
            desc: dossierModel.desc
          });
        }
        
        setModels(list);
        if (list.length > 0) {
          setSelectedModels([list[0].name]);
        }
      } catch (err) {
        console.error('[Frontend] Falha ao carregar modelos de briefings:', err);
      }
    };
    fetchModels();
  }, []);

  const handleModelToggle = (modelName: string) => {
    if (modelName === 'Gerar Todos' || modelName === 'Gerar Dossiê Completo') {
      setSelectedModels([modelName]);
      return;
    }

    setSelectedModels(prev => {
      const filtered = prev.filter(m => m !== 'Gerar Todos' && m !== 'Gerar Dossiê Completo');
      if (filtered.includes(modelName)) {
        if (filtered.length === 1) return prev;
        return filtered.filter(m => m !== modelName);
      } else {
        return [...filtered, modelName];
      }
    });
  };

  // Referência para acompanhar a biblioteca re-carregável
  const loadBriefingsRef = useRef<(silent?: boolean) => Promise<void>>(async () => {});

  // Carregar biblioteca de briefings
  const loadBriefings = async (silent = false) => {
    console.log('[Frontend] Atualizando biblioteca');
    try {
      if (!silent) setLoading(true);
      setError(null);
      const data = await briefingService.getBriefings();
      setBriefings(data.sort((a, b) => b.id.localeCompare(a.id)));
    } catch (err: any) {
      setError(err.message || 'Falha ao carregar biblioteca de briefings.');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // Guardar ref para recarregar a partir do loop do useEffect
  useEffect(() => {
    loadBriefingsRef.current = loadBriefings;
  }, [briefings]);

  useEffect(() => {
    loadBriefings();
  }, []);

  // Exibir notificação Toast temporária
  const showNotification = (type: 'success' | 'error', message: string) => {
    setNotification({ type, message });
    setTimeout(() => {
      setNotification(prev => prev?.message === message ? null : prev);
    }, 5000);
  };

  // Loop de polling de logs e progresso de tarefas (Jobs) em background com backoff exponencial sob erro
  useEffect(() => {
    let timerId: any = null;
    let consecutiveFailures = 0;

    const pollJobs = async () => {
      try {
        const data = await briefingService.getBriefingJobs();
        consecutiveFailures = 0; // Resetar contador sob sucesso
        
        // Recarregar biblioteca silenciosamente enquanto houver tarefas ativas em processamento
        if (data.some(j => j.status === 'processing' || j.status === 'waiting_quota' || j.status === 'queued')) {
          loadBriefingsRef.current(true);
        }

        // Sincronizar e monitorar mudanças de status para diagnóstico e Toast notifications
        const currentJobId = activeJobIdRef.current;
        if (currentJobId) {
          const activeJob = data.find(j => j.id === currentJobId);
          if (activeJob) {
            if (activeJob.status === 'failed') {
              let failedStep = 'Processamento do Briefing';
              let statusCode = 500;
              let message = activeJob.error || 'Erro interno no processamento.';
              
              if (activeJob.validationFailed) {
                failedStep = 'Validação de Qualidade';
                message = `Validação falhou devido a informações insuficientes: ${activeJob.missingInfo?.join(', ')}`;
              } else {
                const failedLog = activeJob.logs?.find(l => l.status === 'failed' && l.message.includes('etapa:'));
                if (failedLog) {
                  failedStep = failedLog.message.replace('Falhou na etapa:', '').trim();
                }
                
                if (activeJob.error) {
                  const errorLines = activeJob.error.split('\n');
                  const statusLine = errorLines[0] || 'HTTP 500';
                  const statusMatch = statusLine.match(/\d+/);
                  statusCode = statusMatch ? parseInt(statusMatch[0]) : 500;
                  message = errorLines.slice(1).join('\n') || errorLines[0];
                }
              }

              setDiagError({
                etapa: failedStep,
                endpoint: 'Background Worker (Gemini API)',
                status: statusCode,
                message: message,
                stack: activeJob.errorDetails || undefined
              });
            } else {
              setDiagError(null);
            }
          }
        } else {
          // Monitora automaticamente o job mais recente (ativo ou concluído/falho) caso recarregue a página
          const mostRecentJob = data.sort((a, b) => b.id.localeCompare(a.id))[0];
          if (mostRecentJob) {
            setActiveJobId(mostRecentJob.id);
            activeJobIdRef.current = mostRecentJob.id;
          }
        }

        console.log('[Frontend] Atualizando painel');

        // Mover efeitos colaterais e notificações para fora do setJobs callback
        const prevJobs = jobsRef.current;
        data.forEach(newJob => {
          const oldJob = prevJobs.find(oj => oj.id === newJob.id);
          if (oldJob && (oldJob.status === 'processing' || oldJob.status === 'waiting_quota' || oldJob.status === 'queued')) {
            if (newJob.status === 'completed') {
              showNotification('success', `Briefings de "${newJob.name}" gerados com sucesso.`);
              loadBriefingsRef.current(false);
            } else if (newJob.status === 'failed') {
              if (newJob.validationFailed) {
                showNotification('error', `Falha de validação em "${newJob.name}": Dados insuficientes.`);
              } else {
                showNotification('error', `Erro ao processar "${newJob.name}": ${newJob.error || 'Falha de API'}`);
              }
              loadBriefingsRef.current(false);
            }
          }
        });

        setJobs(data.sort((a, b) => b.id.localeCompare(a.id)));
      } catch (err: any) {
        consecutiveFailures++;
        console.error('[Briefing Polling] Erro ao consultar jobs no backend:', err);
        setDiagError({
          etapa: 'Polling de Jobs',
          endpoint: 'GET /api/briefings/jobs',
          status: err.status || 500,
          message: err.message || String(err)
        });
      }

      // Agendar a próxima execução: 1.5s padrão ou backoff exponencial se houver falhas consecutivas
      const nextDelay = consecutiveFailures > 0 
        ? Math.min(30000, 1500 * Math.pow(2, consecutiveFailures)) 
        : 1500;
      timerId = setTimeout(pollJobs, nextDelay);
    };

    pollJobs(); // Executar imediatamente no mount

    return () => {
      if (timerId) clearTimeout(timerId);
    };
  }, []);

  // Obter cor de destaque para os ícones baseada nas configurações de marca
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

  const getAccentButton = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'from-brand-gold to-brand-gold-dark hover:shadow-[0_0_20px_rgba(202,138,4,0.3)]';
      case 'ocean': return 'from-blue-600 to-blue-700 hover:shadow-[0_0_20px_rgba(37,99,235,0.3)]';
      case 'emerald': return 'from-emerald-600 to-emerald-700 hover:shadow-[0_0_20px_rgba(5,150,105,0.3)]';
      default: return 'from-brand-petroleo to-brand-petroleo-dark hover:shadow-[0_0_20px_rgba(22,78,99,0.3)]';
    }
  };

  const getAccentBorder = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'border-brand-gold/30 focus:border-brand-gold';
      case 'ocean': return 'border-blue-500/30 focus:border-blue-500';
      case 'emerald': return 'border-emerald-500/30 focus:border-emerald-500';
      default: return 'border-brand-petroleo-border focus:border-brand-petroleo-light';
    }
  };

  const getAccentRing = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'focus:ring-brand-gold/20';
      case 'ocean': return 'focus:ring-blue-500/20';
      case 'emerald': return 'focus:ring-emerald-500/20';
      default: return 'focus:ring-brand-petroleo/20';
    }
  };

  const getAccentCardSelected = (selected: boolean) => {
    if (!selected) return 'border-white/10 hover:border-white/20 bg-white/[0.02]';
    switch (brandConfig.accentColor) {
      case 'gold': return 'border-brand-gold bg-brand-gold/5 shadow-[0_0_15px_rgba(202,138,4,0.1)]';
      case 'ocean': return 'border-blue-500 bg-blue-500/5 shadow-[0_0_15px_rgba(59,130,246,0.1)]';
      case 'emerald': return 'border-emerald-500 bg-emerald-500/5 shadow-[0_0_15px_rgba(16,185,129,0.1)]';
      default: return 'border-brand-petroleo bg-brand-petroleo/5 shadow-[0_0_15px_rgba(22,78,99,0.1)]';
    }
  };

  // Funções de manipulação do upload e processamento
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const selectedFile = e.target.files[0];
      setFile(selectedFile);
      const cleanName = selectedFile.name.replace(/\.[^/.]+$/, "");
      setCustomName(cleanName);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const selectedFile = e.dataTransfer.files[0];
      const allowedExts = ['.pdf', '.docx', '.txt', '.md'];
      const ext = selectedFile.name.slice(selectedFile.name.lastIndexOf('.')).toLowerCase();
      if (allowedExts.includes(ext)) {
        setFile(selectedFile);
        const cleanName = selectedFile.name.replace(/\.[^/.]+$/, "");
        setCustomName(cleanName);
      } else {
        alert('Formato de arquivo não suportado. Formatos aceitos: PDF, DOCX, TXT, MD.');
      }
    }
  };

  // Iniciar geração de briefing em background
  const handleGenerateBriefing = async (e: React.FormEvent) => {
    e.preventDefault();
    console.log('[Frontend] Botão clicado');
    if (!file || !customName.trim()) {
      alert('Por favor, selecione um arquivo e insira o nome do briefing.');
      return;
    }

    // Inicializar logs e diagnósticos
    setDiagnostics([]);
    setDiagError(null);
    setActiveJobId(null);
    activeJobIdRef.current = null;

    const timeStr = () => new Date().toLocaleTimeString('pt-BR');
    const addLog = (msg: string, status: 'info' | 'success' | 'failed' | 'warning' | 'running' | 'pending') => {
      setDiagnostics(prev => [...prev, { timestamp: timeStr(), message: msg, status }]);
    };

    try {
      setIsUploading(true);
      setError(null);

      console.log('[Frontend] Iniciando geração');
      addLog('Botão clicado', 'success');
      addLog('Upload iniciado', 'running');

      // 1. Enviar arquivo físico para o backend e extrair texto
      let uploadRes;
      try {
        uploadRes = await briefingService.uploadDocument(file);
      } catch (err: any) {
        addLog('Upload falhou', 'failed');
        const status = err.status || 500;
        const msg = err.message || 'Falha no envio e extração do documento.';
        setDiagError({
          etapa: 'Upload do Documento',
          endpoint: 'POST /api/briefings/upload',
          status,
          message: msg
        });
        throw err; // Repassar erro para não silenciar
      }

      addLog('Arquivo recebido', 'success');
      addLog('Extração de texto iniciada', 'running');
      addLog('Texto extraído', 'success');

      console.log('[Frontend] Enviando requisição');
      addLog('Disparando criação do Job', 'running');

      // 2. Disparar a tarefa assíncrona de geração no backend
      let jobRes;
      try {
        jobRes = await briefingService.startBriefingJob({
          uploadId: uploadRes.uploadId,
          modelType: selectedModels.join(','),
          name: customName,
          client: customClient || 'Interno',
          originalFilename: file.name
        });
      } catch (err: any) {
        addLog('Criação do Job falhou', 'failed');
        const status = err.status || 500;
        const msg = err.message || 'Falha ao iniciar processamento do briefing no backend.';
        setDiagError({
          etapa: 'Criação do Job',
          endpoint: 'POST /api/briefings/jobs',
          status,
          message: msg
        });
        throw err; // Repassar erro para não silenciar
      }

      addLog('Job criado', 'success');

      // Registrar o jobId ativo
      setActiveJobId(jobRes.jobId);
      activeJobIdRef.current = jobRes.jobId;

      // 3. Sucesso! Limpar estados e redirecionar imediatamente para a listagem
      setFile(null);
      setCustomName('');
      setCustomClient('');
      setIsUploading(false);
      setView('list');

      showNotification('success', 'Processamento de briefing iniciado em background.');

    } catch (err: any) {
      console.error(err);
      setError(err.message || 'Falha ao iniciar processamento do documento.');
      setIsUploading(false);
    }
  };

  // Funções do Editor
  const openBriefingInEditor = (briefing: Briefing) => {
    setSelectedBriefing(briefing);
    setEditName(briefing.name);
    setEditClient(briefing.client);
    setEditContent(briefing.content);
    setEditorTab('preview');
    setView('editor');
  };

  const handleSaveBriefing = async () => {
    if (!selectedBriefing) return;
    try {
      setIsSaving(true);
      const updated = await briefingService.updateBriefing(selectedBriefing.id, {
        name: editName,
        client: editClient,
        content: editContent
      });

      setSelectedBriefing(updated);
      setBriefings(prev => prev.map(b => b.id === updated.id ? updated : b));
      alert('Briefing salvo com sucesso!');
    } catch (err: any) {
      alert('Falha ao salvar briefing: ' + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  // Duplicar briefing
  const handleDuplicate = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    try {
      const duplicated = await briefingService.duplicateBriefing(id);
      setBriefings(prev => [duplicated, ...prev]);
      alert('Briefing duplicado com sucesso!');
    } catch (err: any) {
      alert('Falha ao duplicar: ' + err.message);
    }
  };

  // Excluir briefing
  const handleDelete = async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Deseja realmente excluir este briefing de forma permanente?')) return;
    try {
      await briefingService.deleteBriefing(id);
      setBriefings(prev => prev.filter(b => b.id !== id));
      if (selectedBriefing && selectedBriefing.id === id) {
        setView('list');
        setSelectedBriefing(null);
      }
    } catch (err: any) {
      alert('Falha ao excluir briefing: ' + err.message);
    }
  };

  // Excluir log de job do histórico
  const handleDeleteJobLog = async (jobId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await briefingService.deleteBriefingJob(jobId);
      setJobs(prev => prev.filter(j => j.id !== jobId));
    } catch (err: any) {
      alert('Falha ao remover log da tarefa: ' + err.message);
    }
  };

  // Limpar histórico de jobs finalizados
  const handleClearFinishedJobs = async () => {
    try {
      await briefingService.clearBriefingJobs();
      setJobs(prev => prev.filter(j => j.status === 'processing' || j.status === 'waiting_quota' || j.status === 'queued'));
    } catch (err: any) {
      alert('Falha ao limpar histórico: ' + err.message);
    }
  };

  // Alternar visualização sanfonada dos logs do pipeline do Job
  const toggleJobExpansion = (jobId: string) => {
    setExpandedJobIds(prev => ({
      ...prev,
      [jobId]: !prev[jobId]
    }));
  };

  // Filtrar e pesquisar briefings
  const filteredBriefings = briefings.filter(b => {
    const matchesSearch = b.name.toLowerCase().includes(search.toLowerCase()) || 
                          b.client.toLowerCase().includes(search.toLowerCase());
    const matchesModel = filterModel === 'all' || b.modelUsed === filterModel || (filterModel === 'Dossiê Completo' && b.modelUsed === 'Dossiê Completo');
    return matchesSearch && matchesModel;
  });

  // Renderizar o HTML do Markdown para visualização no Editor
  const renderMarkdown = (text: string) => {
    if (!text) return <p className="text-brand-white-muted italic">Sem conteúdo.</p>;
    
    const lines = text.split('\n');
    return (
      <div className="space-y-4 text-white leading-relaxed font-body">
        {lines.map((line, idx) => {
          const trimmed = line.trim();
          
          if (trimmed.startsWith('###')) {
            return <h4 key={idx} className="text-md font-display font-bold text-brand-petroleo-light mt-6 mb-2">{trimmed.replace('###', '')}</h4>;
          }
          if (trimmed.startsWith('##')) {
            return <h3 key={idx} className="text-lg font-display font-bold text-white mt-8 border-b border-white/5 pb-2 mb-3">{trimmed.replace('##', '')}</h3>;
          }
          if (trimmed.startsWith('#')) {
            return <h2 key={idx} className="text-xl font-display font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-brand-petroleo-light to-brand-gold-light mt-10 mb-4 pb-3 border-b border-brand-petroleo-border/40">{trimmed.replace('#', '')}</h2>;
          }
          if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
            return (
              <ul key={idx} className="list-disc pl-5 my-2 space-y-1">
                <li>{trimmed.substring(1).trim()}</li>
              </ul>
            );
          }
          if (/^\d+\./.test(trimmed)) {
            return (
              <ol key={idx} className="list-decimal pl-5 my-2 space-y-1">
                <li>{trimmed.substring(trimmed.indexOf('.') + 1).trim()}</li>
              </ol>
            );
          }
          if (trimmed === '') {
            return <div key={idx} className="h-2" />;
          }
          
          const formattedLine = line.split('**').map((part, i) => {
            return i % 2 === 1 ? <strong key={i} className="text-brand-gold-light font-semibold">{part}</strong> : part;
          });

          return <p key={idx} className="text-sm text-brand-white-pearl/90">{formattedLine}</p>;
        })}
      </div>
    );
  };



  // Formatar tamanho do arquivo
  const formatBytes = (bytes: number, decimals = 1) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
  };

  const getBriefingFilename = (modelUsed: string) => {
    const cleanModel = modelUsed.replace(/^\d+\s*-\s*Briefing\s*/, '').trim();
    switch (cleanModel) {
      case 'Briefing Comercial':
      case 'Comercial':
        return '01-Briefing-Comercial';
      case 'Briefing Marketing':
      case 'Marketing':
        return '02-Briefing-Marketing';
      case 'Briefing Branding':
      case 'Branding':
        return '03-Briefing-Branding';
      case 'Briefing Tráfego Pago':
      case 'Briefing Tráfego':
      case 'Tráfego':
      case 'Tráfego Pago':
        return '04-Briefing-Trafego';
      case 'Briefing Website':
      case 'Website':
        return '05-Briefing-Website';
      case 'Dossiê Completo':
      case 'Dossiê':
      case 'Gerar Dossiê Completo':
        return 'Dossie-Completo';
      default:
        return 'Briefing-Corporativo';
    }
  };

  const convertMarkdownToHtml = (markdown: string) => {
    if (!markdown) return '';
    const lines = markdown.split('\n');
    let inList = false;
    let inOrderedList = false;
    let html = '';

    const closeLists = () => {
      if (inList) {
        html += '</ul>';
        inList = false;
      }
      if (inOrderedList) {
        html += '</ol>';
        inOrderedList = false;
      }
    };

    for (let line of lines) {
      let trimmed = line.trim();
      
      trimmed = trimmed.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      
      if (trimmed.startsWith('###')) {
        closeLists();
        html += `<h3>${trimmed.replace('###', '').trim()}</h3>`;
      } else if (trimmed.startsWith('##')) {
        closeLists();
        html += `<h2>${trimmed.replace('##', '').trim()}</h2>`;
      } else if (trimmed.startsWith('#')) {
        closeLists();
        html += `<h1>${trimmed.replace('#', '').trim()}</h1>`;
      } else if (trimmed.startsWith('-') || trimmed.startsWith('*')) {
        if (inOrderedList) closeLists();
        if (!inList) {
          html += '<ul>';
          inList = true;
        }
        html += `<li>${trimmed.substring(1).trim()}</li>`;
      } else if (/^\d+\./.test(trimmed)) {
        if (inList) closeLists();
        if (!inOrderedList) {
          html += '<ol>';
          inOrderedList = true;
        }
        const text = trimmed.substring(trimmed.indexOf('.') + 1).trim();
        html += `<li>${text}</li>`;
      } else if (trimmed === '') {
        closeLists();
        html += '<div class="space"></div>';
      } else {
        closeLists();
        html += `<p>${trimmed}</p>`;
      }
    }
    closeLists();
    return html;
  };

  const downloadAsPdf = (briefing: Briefing) => {
    const filename = getBriefingFilename(briefing.modelUsed);
    const printWindow = window.open('', '_blank');
    if (printWindow) {
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>${filename}</title>
            <style>
              body { font-family: 'Inter', -apple-system, sans-serif; padding: 40px; color: #1e293b; background-color: #ffffff; line-height: 1.6; }
              .header-banner { border-bottom: 3px solid #164e63; padding-bottom: 20px; margin-bottom: 30px; }
              h1 { font-size: 22px; font-weight: 800; color: #164e63; margin: 0 0 5px 0; letter-spacing: -0.02em; }
              h2 { font-size: 16px; font-weight: 800; margin-top: 30px; margin-bottom: 12px; text-transform: uppercase; color: #164e63; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 5px; letter-spacing: 0.05em; page-break-after: avoid; }
              h3 { font-size: 13px; font-weight: 700; margin-top: 20px; margin-bottom: 8px; color: #0891b2; page-break-after: avoid; }
              p { font-size: 13px; color: #334155; margin-bottom: 12px; text-align: justify; }
              ul, ol { padding-left: 20px; margin: 0 0 16px 0; font-size: 13px; color: #334155; }
              li { margin-bottom: 6px; }
              .meta-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; background: #f8fafc; border: 1px solid #e2e8f0; padding: 15px; border-radius: 12px; margin-bottom: 25px; }
              .meta-field { font-size: 12px; color: #334155; }
              .meta-field strong { color: #1e293b; font-weight: 600; text-transform: uppercase; font-size: 10px; tracking: 0.05em; display: block; margin-bottom: 2px; }
              .space { height: 10px; }
              @media print {
                body { padding: 0; }
                .meta-grid { background: #ffffff !important; }
              }
            </style>
          </head>
          <body>
            <div class="header-banner">
              <h1>${briefing.name}</h1>
              <div style="font-size: 11px; color: #64748b; font-weight: 600; text-transform: uppercase; letter-spacing: 0.1em;">
                Briefing Estratégico &bull; ${briefing.modelUsed}
              </div>
            </div>
            
            <div class="meta-grid">
              <div class="meta-field"><strong>Cliente / Empresa</strong>${briefing.client}</div>
              <div class="meta-field"><strong>Data de Geração</strong>${briefing.date}</div>
              <div class="meta-field"><strong>Documento Origem</strong>${briefing.documentOriginal}</div>
              <div class="meta-field"><strong>Modelo Utilizado</strong>${briefing.modelUsed}</div>
            </div>
            
            <div class="content">
              ${convertMarkdownToHtml(briefing.content)}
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

  const downloadAsDocx = (briefing: Briefing) => {
    const filename = getBriefingFilename(briefing.modelUsed);
    const htmlContent = `
      <html xmlns:o='urn:schemas-microsoft-com:office:office' xmlns:w='urn:schemas-microsoft-com:office:word' xmlns='http://www.w3.org/TR/REC-html40'>
        <head>
          <title>${briefing.name}</title>
          <style>
            body { font-family: 'Arial', sans-serif; line-height: 1.6; }
            h1 { font-size: 20pt; color: #164e63; margin-bottom: 5px; }
            h2 { font-size: 14pt; color: #164e63; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-top: 20pt; }
            h3 { font-size: 12pt; color: #0891b2; margin-top: 15pt; }
            p { font-size: 11pt; color: #334155; margin-bottom: 10pt; }
            ul, ol { margin-bottom: 10pt; }
            li { font-size: 11pt; color: #334155; }
            .meta-table { border: 1px solid #e2e8f0; border-collapse: collapse; width: 100%; margin-bottom: 20pt; background: #f8fafc; }
            .meta-table td { border: 1px solid #e2e8f0; padding: 8px; font-size: 10pt; color: #334155; }
            .meta-table td strong { color: #1e293b; font-size: 8pt; text-transform: uppercase; }
          </style>
        </head>
        <body>
          <h1>${briefing.name}</h1>
          <p style="font-size: 10pt; color: #64748b; text-transform: uppercase; margin-bottom: 20pt;">Briefing Estratégico &bull; ${briefing.modelUsed}</p>
          
          <table class="meta-table">
            <tr>
              <td><strong>Cliente / Empresa</strong><br/>${briefing.client}</td>
              <td><strong>Data de Geração</strong><br/>${briefing.date}</td>
            </tr>
            <tr>
              <td><strong>Documento Origem</strong><br/>${briefing.documentOriginal}</td>
              <td><strong>Modelo Utilizado</strong><br/>${briefing.modelUsed}</td>
            </tr>
          </table>
          
          ${convertMarkdownToHtml(briefing.content)}
        </body>
      </html>
    `;

    const blob = new Blob(['\\ufeff' + htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.docx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const getUnifiedLogs = () => {
    const activeJob = jobs.find(j => j.id === activeJobId);
    if (!activeJob) return diagnostics;
    
    const backendLogs = activeJob.logs || [];
    const filteredBackend = backendLogs.filter(bLog => {
      const msg = bLog.message.toLowerCase();
      return !msg.includes('documento recebido') && !msg.includes('texto extraído') && !msg.includes('upload concluído');
    });
    
    const mappedBackend = filteredBackend.map(bLog => ({
      timestamp: bLog.timestamp,
      message: bLog.message,
      status: bLog.status as 'info' | 'success' | 'failed' | 'warning' | 'running' | 'pending'
    }));

    return [...diagnostics, ...mappedBackend];
  };

  const formatLogMessage = (msg: string) => {
    if (msg.includes('Conectando ao Gemini para')) {
      return 'Conectando Gemini';
    }
    if (msg.includes('Resposta recebida do Gemini para')) {
      return 'Resposta Gemini recebida';
    }
    if (msg.includes('concluído') && msg.includes('Briefing')) {
      return msg.replace('concluído', 'gerado');
    }
    return msg;
  };

  const renderChecklist = () => {
    const activeJob = jobs.find(j => j.id === activeJobId);
    
    const defaultSteps: {
      id: string;
      label: string;
      status: 'pending' | 'running' | 'success' | 'failed' | 'warning';
    }[] = [
      { id: 'doc_received', label: 'Documento recebido', status: 'pending' },
      { id: 'doc_validated', label: 'Documento validado', status: 'pending' },
      { id: 'text_extracted', label: 'Texto extraído', status: 'pending' },
      { id: 'job_created', label: 'Job criado', status: 'pending' },
      { id: 'job_saved', label: 'Job salvo', status: 'pending' },
      { id: 'master_analysis', label: 'Análise Mestre iniciada', status: 'pending' },
      { id: 'knowledge_structure', label: 'Estrutura de conhecimento criada', status: 'pending' },
      { id: 'gemini_called', label: 'Gemini acionado', status: 'pending' },
      { id: 'briefing_commercial', label: 'Briefing Comercial', status: 'pending' },
      { id: 'briefing_marketing', label: 'Briefing Marketing', status: 'pending' },
      { id: 'briefing_branding', label: 'Briefing Branding', status: 'pending' },
      { id: 'briefing_traffic', label: 'Briefing Tráfego', status: 'pending' },
      { id: 'briefing_website', label: 'Briefing Website', status: 'pending' },
      { id: 'library_updated', label: 'Biblioteca atualizada', status: 'pending' }
    ];

    let stepsToRender = defaultSteps;

    if (activeJob && activeJob.steps) {
      stepsToRender = activeJob.steps.map(s => ({
        id: s.id,
        label: s.label,
        status: s.status as 'pending' | 'running' | 'success' | 'failed' | 'warning'
      }));
    } else {
      // Map based on local diagnostics while uploading/creating job
      const hasClicked = diagnostics.some(d => d.message === 'Botão clicado');
      const hasUploaded = diagnostics.some(d => d.message === 'Arquivo recebido');
      const hasExtracted = diagnostics.some(d => d.message === 'Texto extraído');
      const isCreatingJob = diagnostics.some(d => d.message === 'Disparando criação do Job');

      stepsToRender = defaultSteps.map(s => {
        let status: 'pending' | 'running' | 'success' | 'failed' | 'warning' = 'pending';
        if (s.id === 'doc_received') {
          if (hasUploaded) status = 'success';
          else if (hasClicked) status = 'running';
          if (diagError && diagError.etapa === 'Upload do Documento') status = 'failed';
        } else if (s.id === 'doc_validated') {
          if (hasUploaded) status = 'success';
          else if (hasClicked) status = 'running';
          if (diagError && diagError.etapa === 'Upload do Documento') status = 'failed';
        } else if (s.id === 'text_extracted') {
          if (hasExtracted) status = 'success';
          else if (hasUploaded) status = 'running';
          if (diagError && diagError.etapa === 'Upload do Documento') status = 'failed';
        } else if (s.id === 'job_created') {
          if (isCreatingJob) status = 'running';
          if (diagError && diagError.etapa === 'Criação do Job') status = 'failed';
        }
        return { ...s, status };
      });
    }

    const getStatusIconAndStyle = (state: string) => {
      switch (state) {
        case 'success':
          return { icon: <span className="text-green-400 font-bold text-sm">✓</span>, style: "text-green-400 font-semibold" };
        case 'failed':
          return { icon: <span className="text-red-500 font-bold text-sm">✗</span>, style: "text-red-400 font-semibold" };
        case 'warning':
          return { icon: <span className="text-amber-500 font-bold text-sm">⚠</span>, style: "text-amber-400 font-semibold" };
        case 'running':
          return { icon: <Loader2 className="w-3.5 h-3.5 animate-spin text-brand-petroleo-light" />, style: "text-brand-petroleo-light animate-pulse" };
        default:
          return { icon: <div className="w-3 h-3 rounded-full border border-white/20" />, style: "text-brand-white-muted/40 font-normal" };
      }
    };

    return (
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4 p-4 bg-white/[0.02] border border-white/5 rounded-2xl">
        {stepsToRender.map((step, idx) => {
          const { icon, style } = getStatusIconAndStyle(step.status);
          return (
            <div key={idx} className="flex items-center gap-2.5 px-2 py-1.5 rounded-xl bg-white/[0.01]">
              <span className="flex-shrink-0 flex items-center justify-center w-5 h-5">{icon}</span>
              <span className={`text-[11px] truncate uppercase font-mono tracking-wider ${style}`} title={step.label}>
                {step.label}
              </span>
            </div>
          );
        })}
      </div>
    );
  };

  const activeJob = jobs.find(j => j.id === activeJobId);
  const unifiedLogs = getUnifiedLogs();

  return (
    <div className="space-y-8 animate-fade-in relative z-20">
      
      {/* ── BANNER DE NOTIFICAÇÃO FLUTUANTE (TOAST) ── */}
      {notification && (
        <div className="fixed top-6 right-6 z-50 animate-slide-in max-w-sm w-full">
          <div className={`glass-panel border p-4 rounded-2xl flex items-start gap-3 shadow-2xl ${
            notification.type === 'success' ? 'border-green-500/30 bg-green-950/20' : 'border-red-500/30 bg-red-950/20'
          }`}>
            {notification.type === 'success' ? (
              <Check className="w-5 h-5 text-green-400 mt-0.5 flex-shrink-0" />
            ) : (
              <AlertCircle className="w-5 h-5 text-red-400 mt-0.5 flex-shrink-0" />
            )}
            <div className="flex-1">
              <span className="text-xs font-semibold text-white font-body block">
                {notification.type === 'success' ? 'Sucesso' : 'Erro no Processamento'}
              </span>
              <p className="text-[11px] text-brand-white-pearl/80 leading-relaxed mt-0.5 select-text">
                {notification.message}
              </p>
            </div>
            <button onClick={() => setNotification(null)} className="text-white/40 hover:text-white transition-colors cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* ── 1. TELA DE LISTAGEM (BIBLIOTECA) ── */}
      {view === 'list' && (
        <div className="space-y-6">
          {/* Header e Ações */}
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h2 className="font-display font-bold text-2xl md:text-3xl text-white tracking-tight flex items-center gap-3">
                <FileText className={`w-8 h-8 ${getAccentText()}`} />
                <span>Central de Briefings</span>
              </h2>
              <p className="text-sm text-brand-white-muted font-body mt-1">
                Gere e gerencie briefings empresariais táticos e dossiês corporativos com inteligência de consultoria.
              </p>
            </div>

            <button
              onClick={() => setView('create')}
              className={`flex items-center gap-2 bg-gradient-to-r ${getAccentButton()} text-white px-5 py-3 rounded-2xl font-bold font-body text-sm transition-all hover:-translate-y-0.5 cursor-pointer`}
            >
              <Plus className="w-4 h-4" />
              <span>Novo Briefing</span>
            </button>
          </div>

          {/* ── FILA DE PROCESSAMENTO PERMANENTE ── */}
          {jobs.length > 0 && (
            <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-4">
              <div className="flex items-center justify-between border-b border-white/5 pb-2">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-brand-petroleo-light animate-pulse-live" />
                  <h3 className="font-display font-bold text-sm text-white uppercase tracking-wider">
                    Fila de Processamento em Background ({jobs.filter(j => j.status === 'processing' || j.status === 'waiting_quota' || j.status === 'queued').length} ativas)
                  </h3>
                </div>
                {jobs.some(j => j.status !== 'processing' && j.status !== 'waiting_quota' && j.status !== 'queued') && (
                  <button
                    onClick={handleClearFinishedJobs}
                    className="text-[10px] font-mono font-bold text-brand-white-muted hover:text-white hover:underline transition-all cursor-pointer"
                  >
                    Limpar Concluídas
                  </button>
                )}
              </div>

              {/* Grid de Jobs */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {jobs.map(job => {
                  const isExpanded = !!expandedJobIds[job.id];
                  return (
                    <div 
                      key={job.id} 
                      className={`p-4 bg-white/[0.02] border rounded-2xl flex flex-col justify-between space-y-3 transition-all relative overflow-hidden ${
                        job.status === 'failed' 
                          ? 'border-red-500/30 bg-red-500/[0.01]' 
                          : job.status === 'completed'
                            ? 'border-green-500/20 bg-green-500/[0.01]'
                            : job.status === 'waiting_quota'
                              ? 'border-amber-500/30 bg-amber-500/[0.01]'
                              : 'border-brand-petroleo-border/40'
                      }`}
                    >
                      {/* Header do Job Card */}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="text-xs font-bold text-white truncate block select-text">
                            {job.name}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                            <span className="text-[10px] text-brand-white-muted font-mono">
                              Cliente: {job.client} • {job.modelType}
                            </span>
                          </div>
                        </div>

                        {/* Controles de exclusão */}
                        {job.status !== 'processing' && job.status !== 'waiting_quota' && job.status !== 'queued' && (
                          <button
                            onClick={(e) => handleDeleteJobLog(job.id, e)}
                            className="p-1.5 rounded-lg bg-white/5 border border-white/10 hover:bg-red-500/10 text-brand-white-muted hover:text-red-400 transition-colors cursor-pointer"
                            title="Remover da fila"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>

                      {/* Progresso e status */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[10px]">
                          <span className={`font-semibold font-body truncate max-w-[80%] ${
                            job.status === 'failed' 
                              ? 'text-red-400' 
                              : job.status === 'completed'
                                ? 'text-green-400'
                                : job.status === 'waiting_quota'
                                  ? 'text-amber-400 animate-pulse'
                                  : 'text-brand-petroleo-light'
                          }`}>
                            {job.status === 'failed' 
                              ? (job.validationFailed ? '⚠ Informações Insuficientes' : `FALHOU: ${job.error || 'Erro na API'}`) 
                              : job.status === 'completed' 
                                ? '✓ Concluído com sucesso' 
                                : job.status === 'waiting_quota'
                                  ? (job.quotaType === 'daily' || job.blockType === 'DAILY_QUOTA_EXCEEDED' ? '⏳ Quota diária Gemini esgotada' : '⏳ Rate Limit Temporário')
                                  : `Processando (${job.progress}%)`
                            }
                          </span>
                          <span className="font-mono text-white font-semibold">
                            {job.progress}%
                          </span>
                        </div>

                        {/* Barra de progresso */}
                        <div className="h-1.5 w-full bg-white/5 rounded-full overflow-hidden border border-white/5">
                          <div 
                            className={`h-full rounded-full transition-all duration-300 ${
                              job.status === 'failed' 
                                ? 'bg-red-500' 
                                : job.status === 'completed'
                                  ? 'bg-green-500'
                                  : job.status === 'waiting_quota'
                                    ? 'bg-amber-500 animate-pulse-live'
                                    : 'bg-brand-petroleo animate-pulse-live'
                            }`}
                            style={{ width: `${job.progress}%` }}
                          />
                        </div>
                      </div>

                      {/* Alerta de Quota do Gemini (Countdown ou Quota Diária) */}
                      {(job.status === 'waiting_quota' || (job.quotaWait && job.quotaWait.waiting)) && (
                        <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-1.5">
                          <div className="flex items-center gap-1.5 text-amber-400 font-semibold font-body text-[10px] uppercase tracking-wider select-none">
                            <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping" />
                            <span>
                              {job.quotaType === 'daily' || job.blockType === 'DAILY_QUOTA_EXCEEDED' ? '⏳ Quota diária Gemini esgotada' : '⏳ Rate Limit Temporário'}
                            </span>
                          </div>
                          <div className="text-[11px] text-amber-300 font-mono space-y-1.5 leading-relaxed pl-3.5">
                            {job.quotaType === 'daily' || job.blockType === 'DAILY_QUOTA_EXCEEDED' ? (
                              <>
                                <div className="font-semibold text-white">Processamento pausado</div>
                                {job.resumeAfter && (
                                  <div>
                                    Retomada prevista:{' '}
                                    <span className="font-bold text-white">
                                      {new Date(job.resumeAfter).toLocaleString('pt-BR', {
                                        day: '2-digit',
                                        month: '2-digit',
                                        year: 'numeric',
                                        hour: '2-digit',
                                        minute: '2-digit'
                                      })}
                                    </span>
                                  </div>
                                )}
                                <div className="mt-2 text-[10px] text-amber-400/80 space-y-0.5 border-t border-amber-500/10 pt-1.5">
                                  <div>
                                    <span className="opacity-60">Status:</span> <span className="font-semibold text-white">waiting_quota</span>
                                  </div>
                                  {job.currentStage && (
                                    <div>
                                      <span className="opacity-60">Etapa atual:</span> <span className="font-semibold text-white">{job.currentStage}</span>
                                    </div>
                                  )}
                                  {job.pendingBriefingType && (
                                    <div>
                                      <span className="opacity-60">Briefing pendente:</span> <span className="font-semibold text-white">{job.pendingBriefingType}</span>
                                    </div>
                                  )}
                                </div>
                              </>
                            ) : (
                              <>
                                <div>O processamento foi pausado temporariamente devido ao limite de requisições.</div>
                                {job.quotaWait && job.quotaWait.waiting && (
                                  <>
                                    <div className="mt-1">Tempo restante: <span className="font-bold text-white">{job.quotaWait.secondsRemaining} segundos</span></div>
                                    <div>Nova tentativa em: <span className="font-bold text-white">{job.quotaWait.nextAttemptTime}</span></div>
                                    <div>⏳ Retentativa <span className="font-bold text-white">{job.quotaWait.attempt}/3</span></div>
                                  </>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Painel de Diagnóstico do Job (Métricas) */}
                      {(job.estimatedTokens !== undefined || job.totalChunks !== undefined || job.totalJobTime || (job.briefingDurations && Object.keys(job.briefingDurations).length > 0)) && (
                        <div className="p-3.5 bg-white/[0.01] border border-white/5 rounded-2xl space-y-2 text-xs select-text">
                          <div className="flex items-center gap-1.5 text-brand-petroleo-light font-bold uppercase tracking-wider text-[9.5px] font-mono select-none">
                            <Sparkles className="w-3.5 h-3.5 flex-shrink-0 text-brand-gold-light" />
                            <span>Métricas & Diagnóstico</span>
                          </div>
                          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[10px] text-brand-white-pearl/90 leading-relaxed">
                            {job.estimatedTokens !== undefined && (
                              <div>
                                <span className="text-white/40 select-none">Tokens Estimados:</span>{' '}
                                <span className="text-white font-semibold">{job.estimatedTokens.toLocaleString('pt-BR')}</span>
                              </div>
                            )}
                            {job.geminiCalls !== undefined && (
                              <div>
                                <span className="text-white/40 select-none">Chamadas Gemini:</span>{' '}
                                <span className="text-white font-semibold">{job.geminiCalls}</span>
                              </div>
                            )}
                            {job.totalChunks !== undefined && (
                              <div>
                                <span className="text-white/40 select-none">Total de Chunks:</span>{' '}
                                <span className="text-white font-semibold">{job.totalChunks}</span>
                              </div>
                            )}
                            {job.totalJobTime && (
                              <div>
                                <span className="text-white/40 select-none">Tempo Total Job:</span>{' '}
                                <span className="text-white font-semibold">{job.totalJobTime}</span>
                              </div>
                            )}
                            {job.consolidationDuration && (
                              <div>
                                <span className="text-white/40 select-none">Consolidação:</span>{' '}
                                <span className="text-white font-semibold">{job.consolidationDuration}</span>
                              </div>
                            )}
                            {job.masterAnalysisDuration && (
                              <div>
                                <span className="text-white/40 select-none">Análise Mestre:</span>{' '}
                                <span className="text-white font-semibold">{job.masterAnalysisDuration}</span>
                              </div>
                            )}
                            {job.retriesCount !== undefined && job.retriesCount > 0 && (
                              <div>
                                <span className="text-white/40 select-none">Retentativas:</span>{' '}
                                <span className="text-amber-400 font-semibold">{job.retriesCount}</span>
                              </div>
                            )}
                            {job.workerStatus !== undefined && (
                              <div>
                                <span className="text-white/40 select-none">Status Worker:</span>{' '}
                                <span className="text-white font-semibold">{job.workerStatus}</span>
                              </div>
                            )}
                            {job.resumesCount !== undefined && job.resumesCount > 0 && (
                              <div>
                                <span className="text-white/40 select-none">Retomadas (Resume):</span>{' '}
                                <span className="text-amber-400 font-semibold">{job.resumesCount}</span>
                              </div>
                            )}
                          </div>
                          {job.chunkDurations && Object.keys(job.chunkDurations).length > 0 && (
                            <div className="pt-2 border-t border-white/5 space-y-1.5">
                              <span className="text-[9px] uppercase font-mono tracking-wider text-brand-white-muted/60 block select-none">Tempo por Chunk:</span>
                              <div className="grid grid-cols-3 gap-x-3 gap-y-1.5 font-mono text-[9.5px] leading-relaxed">
                                {Object.entries(job.chunkDurations).map(([cKey, cDuration]) => (
                                  <div key={cKey} className="flex justify-between border-b border-white/[0.02] pb-0.5">
                                    <span className="text-white/45">{cKey.replace('chunk_', 'Chunk ')}:</span>
                                    <span className="text-white font-semibold">{cDuration}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {job.briefingDurations && Object.keys(job.briefingDurations).length > 0 && (
                            <div className="pt-2 border-t border-white/5 space-y-1.5">
                              <span className="text-[9px] uppercase font-mono tracking-wider text-brand-white-muted/60 block select-none">Tempo por Briefing:</span>
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[9.5px] leading-relaxed">
                                {Object.entries(job.briefingDurations).map(([bKey, bDuration]) => (
                                  <div key={bKey} className="flex justify-between border-b border-white/[0.02] pb-0.5">
                                    <span className="text-white/45">{bKey}:</span>
                                    <span className="text-brand-gold-light font-semibold">{bDuration}</span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Grid de Status dos Briefings Individuais */}
                      {job.briefingStatus && Object.keys(job.briefingStatus).length > 0 && (
                        <div className="space-y-1.5 p-3 bg-white/[0.01] border border-white/5 rounded-2xl">
                          <span className="text-[9px] uppercase font-mono tracking-wider text-brand-white-muted/80 block select-none">
                            Status de Geração por Briefing:
                          </span>
                          <div className="grid grid-cols-2 gap-2">
                            {Object.entries(job.briefingStatus).map(([bName, bStatus]) => {
                              let statusColor = 'bg-white/5 border-white/5 text-brand-white-muted/60';
                              let statusIcon = '⏳';
                              
                              if (bStatus === 'Concluído') {
                                statusColor = 'bg-green-500/10 border-green-500/20 text-green-400';
                                statusIcon = '✓';
                              } else if (bStatus === 'Processando') {
                                statusColor = 'bg-blue-500/10 border-blue-500/20 text-blue-400 animate-pulse';
                                statusIcon = '⏳';
                              } else if (bStatus === 'Falhou') {
                                statusColor = 'bg-red-500/10 border-red-500/20 text-red-400';
                                statusIcon = '✗';
                              } else if (bStatus === 'Aguardando Quota') {
                                statusColor = 'bg-amber-500/10 border-amber-500/20 text-amber-400 animate-pulse';
                                statusIcon = '⏳';
                              }
                              
                              return (
                                <div 
                                  key={bName} 
                                  className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border text-[9px] font-medium transition-colors ${statusColor}`}
                                >
                                  <span className="truncate pr-1.5 font-body" title={bName}>{bName}</span>
                                  <span className="font-mono flex-shrink-0 font-semibold">{statusIcon} {bStatus}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Validação de Qualidade Reprovada */}
                      {job.status === 'failed' && job.validationFailed && (
                        <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-2xl space-y-1.5">
                          <div className="flex items-center gap-1.5 text-amber-400 font-semibold font-body text-[10px] uppercase tracking-wider select-none">
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>Dados Faltantes no Documento</span>
                          </div>
                          <ul className="list-disc pl-4 text-[10px] text-amber-300/80 font-mono space-y-0.5 leading-relaxed select-text">
                            {job.missingInfo.map((info, i) => (
                              <li key={i}>{info}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {/* Erro crítico detalhado do Gemini (ex: chave inválida ou quota) */}
                      {job.status === 'failed' && !job.validationFailed && job.error && (
                        <div className="p-3.5 bg-red-950/40 border border-red-500/40 rounded-2xl space-y-2 select-text text-xs">
                          <div className="flex items-center gap-1.5 text-red-400 font-bold uppercase tracking-wider text-[9px] font-mono select-none">
                            <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" />
                            <span>Falha no Processamento (Modo Diagnóstico)</span>
                          </div>
                          <div className="grid grid-cols-1 gap-1 font-mono text-[10px] text-red-300 leading-normal">
                            <div>
                              <span className="text-white/40 select-none">Etapa da Falha:</span>{' '}
                              <span className="text-white font-semibold">
                                {job.logs?.filter(l => l.status === 'failed' && l.message.includes('etapa:'))[0]?.message.replace('Falhou na etapa:', '').trim() || 
                                 job.logs?.filter(l => l.status === 'failed')[0]?.message || 
                                 'Desconhecida'}
                              </span>
                            </div>
                            <div>
                              <span className="text-white/40 select-none">Código de Erro:</span>{' '}
                              <span className="text-rose-400 font-bold">
                                {job.error?.split('\n')[0] || 'HTTP 500'}
                              </span>
                            </div>
                            <div>
                              <span className="text-white/40 select-none">Mensagem da API:</span>{' '}
                              <span className="text-red-200">
                                {job.error?.split('\n').slice(1).join('\n') || job.error || 'Erro interno no processamento.'}
                              </span>
                            </div>
                            {job.errorDetails && (
                              <div className="mt-2 pt-2 border-t border-red-500/10 text-[9px] text-red-400/80 overflow-x-auto max-h-24 leading-normal whitespace-pre-wrap select-all">
                                <span className="font-semibold block text-red-300/60 mb-0.5 select-none">Detalhes Técnicos / Stack Trace:</span>
                                {job.errorDetails}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Accordion para exibir os logs do pipeline */}
                      <div className="border-t border-white/5 pt-2">
                        <button
                          type="button"
                          onClick={() => toggleJobExpansion(job.id)}
                          className="flex items-center gap-1 text-[9px] font-mono text-brand-white-muted hover:text-white cursor-pointer select-none"
                        >
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          <span>{isExpanded ? 'Ocultar Diagnósticos' : 'Ver logs e detalhes do pipeline'}</span>
                        </button>

                        {isExpanded && (
                          <div className="mt-3 space-y-3">
                            {/* Passos do Pipeline */}
                            <div className="p-3 bg-white/[0.01] rounded-2xl border border-white/5 space-y-1.5">
                              <span className="text-[9px] uppercase font-mono tracking-wider text-brand-white-muted/60 block select-none">Passos do Pipeline:</span>
                              <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 font-mono text-[10px]">
                                {job.steps && job.steps.map(step => (
                                  <div key={step.id} className="flex items-center gap-1.5 truncate">
                                    {step.status === 'success' && <span className="text-green-400">✓</span>}
                                    {step.status === 'running' && <Loader2 className="w-2.5 h-2.5 text-brand-petroleo-light animate-spin flex-shrink-0" />}
                                    {step.status === 'pending' && <span className="text-white/20">⏳</span>}
                                    {step.status === 'warning' && <span className="text-amber-500 font-bold">⚠</span>}
                                    {step.status === 'failed' && <span className="text-red-500 font-bold">✗</span>}
                                    <span className={step.status === 'success' ? 'text-white' : 'text-brand-white-muted/50'}>
                                      {step.label}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>

                            {/* Console Terminal Logs */}
                            {job.logs && job.logs.length > 0 && (
                              <div className="space-y-1.5">
                                <span className="text-[9px] uppercase font-mono tracking-wider text-brand-white-muted/60 block select-none">Console de Diagnóstico (Real-time):</span>
                                <div className="p-3 bg-black/60 border border-white/10 rounded-2xl font-mono text-[10px] text-brand-white-pearl/90 max-h-48 overflow-y-auto scrollbar-thin space-y-1 select-text font-semibold">
                                  {job.logs.map((log, i) => {
                                    let logColor = 'text-brand-white-pearl/70';
                                    let logIcon = 'ℹ';
                                    if (log.status === 'success') {
                                      logColor = 'text-green-400';
                                      logIcon = '✔';
                                    } else if (log.status === 'failed') {
                                      logColor = 'text-red-400';
                                      logIcon = '✘';
                                    } else if (log.status === 'warning') {
                                      logColor = 'text-amber-400';
                                      logIcon = '⚠';
                                    } else if (log.status === 'running' || log.status === 'pending') {
                                      logColor = 'text-blue-400';
                                      logIcon = '⚙';
                                    }
                                    return (
                                      <div key={i} className={`flex items-start gap-1.5 leading-normal ${logColor}`}>
                                        <span className="text-white/30 flex-shrink-0 select-none font-semibold">[{log.timestamp}]</span>
                                        <span className="flex-shrink-0 select-none font-bold">[{logIcon}]</span>
                                        <span className="flex-1 whitespace-pre-wrap">{log.message}</span>
                                        {log.duration && (
                                          <span className="text-[9px] opacity-60 flex-shrink-0 font-semibold select-none">({log.duration})</span>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Ações de Sucesso (Visualizar/Exportar resultados gerados) */}
                      {job.resultIds && job.resultIds.length > 0 && (
                        <div className="pt-2 border-t border-white/5 flex flex-col gap-1.5 w-full select-none">
                          <span className="text-[9px] font-mono text-brand-white-muted uppercase tracking-wider block select-none">
                            Documentos Gerados ({job.resultIds.length}):
                          </span>
                          <div className="flex flex-col gap-1.5 w-full">
                            {job.resultIds.map(id => {
                              const bObj = briefings.find(b => b.id === id);
                              if (!bObj) return null;
                              return (
                                <div key={id} className="flex items-center justify-between gap-2 bg-white/[0.01] border border-white/5 p-2 rounded-xl text-[11px] font-body">
                                  <span className="truncate text-white font-medium max-w-[50%]" title={bObj.name}>
                                    {bObj.name.replace(` - ${job.name}`, '')}
                                  </span>
                                  <div className="flex items-center gap-1.5 flex-shrink-0">
                                    <button
                                      onClick={() => openBriefingInEditor(bObj)}
                                      className="text-[10px] font-semibold bg-brand-petroleo/20 border border-brand-petroleo-border px-2 py-0.5 rounded text-brand-petroleo-light hover:text-white hover:bg-brand-petroleo transition-all cursor-pointer font-mono"
                                    >
                                      Editar
                                    </button>
                                    <button
                                      onClick={() => downloadAsPdf(bObj)}
                                      className="text-[10px] font-semibold bg-red-500/10 border border-red-500/20 px-2 py-0.5 rounded text-red-400 hover:text-white hover:bg-red-500 transition-all cursor-pointer font-mono"
                                    >
                                      PDF
                                    </button>
                                    <button
                                      onClick={() => downloadAsDocx(bObj)}
                                      className="text-[10px] font-semibold bg-blue-500/10 border border-blue-500/20 px-2 py-0.5 rounded text-blue-400 hover:text-white hover:bg-blue-500 transition-all cursor-pointer font-mono"
                                    >
                                      DOCX
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Barra de Filtros / Busca */}
          <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="relative flex-1 max-w-md">
                <Search className="w-4 h-4 text-brand-white-muted absolute left-4 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Pesquisar briefing por nome ou cliente..."
                  className={`w-full bg-white/5 border border-white/10 rounded-2xl pl-11 pr-4 py-3 text-white placeholder-brand-white-muted/60 focus:outline-none focus:ring-1 ${getAccentBorder()} ${getAccentRing()} transition-all font-body text-sm`}
                />
              </div>

              {/* Filtro de Modelo */}
              <div className="flex items-center gap-2 bg-white/5 border border-white/10 p-1.5 rounded-2xl w-fit overflow-x-auto">
                <button
                  onClick={() => setFilterModel('all')}
                  className={`px-4 py-2 rounded-xl text-xs font-semibold font-body transition-all cursor-pointer whitespace-nowrap ${filterModel === 'all' ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
                >
                  Todos
                </button>
                {models.filter(m => m.name !== 'Gerar Todos').map(m => {
                  const label = m.name === 'Gerar Dossiê Completo' ? 'Dossiê' : m.name.replace(/^\d+\s*-\s*Briefing\s*/, '');
                  const lookupName = m.name === 'Gerar Dossiê Completo' ? 'Dossiê Completo' : m.name;
                  return (
                    <button
                      key={m.name}
                      onClick={() => setFilterModel(lookupName)}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold font-body transition-all cursor-pointer whitespace-nowrap ${filterModel === lookupName ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Listagem */}
            {loading ? (
              <div className="py-16 text-center space-y-3">
                <Loader2 className={`w-8 h-8 animate-spin mx-auto ${getAccentText()}`} />
                <p className="text-sm text-brand-white-muted font-body">Carregando biblioteca...</p>
              </div>
            ) : error ? (
              <div className="py-12 text-center text-red-400 font-body space-y-3 border border-red-500/20 bg-red-500/[0.02] rounded-2xl">
                <AlertCircle className="w-10 h-10 mx-auto" />
                <p>{error}</p>
                <button onClick={() => loadBriefings()} className="text-xs font-bold underline hover:text-red-300">Tentar novamente</button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-brand-petroleo-border/40 text-brand-white-muted text-[11px] font-mono uppercase tracking-wider">
                      <th className="pb-4 font-semibold">Nome do Briefing</th>
                      <th className="pb-4 font-semibold">Cliente</th>
                      <th className="pb-4 font-semibold">Data</th>
                      <th className="pb-4 font-semibold">Modelo</th>
                      <th className="pb-4 font-semibold">Origem</th>
                      <th className="pb-4 font-semibold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-brand-petroleo-border/30">
                    {filteredBriefings.length > 0 ? (
                      filteredBriefings.map((briefing) => (
                        <tr 
                          key={briefing.id} 
                          className="group hover:bg-white/[0.02] transition-all cursor-pointer"
                          onClick={() => openBriefingInEditor(briefing)}
                        >
                          {/* Nome */}
                          <td className="py-4 pr-4">
                            <div className="flex items-center gap-3">
                              <div className={`p-2.5 rounded-xl border ${getAccentBg()} ${getAccentText()}`}>
                                <FileCheck className="w-4 h-4" />
                              </div>
                              <div>
                                <span className="text-sm font-semibold text-white group-hover:text-brand-petroleo-light transition-colors block">
                                  {briefing.name}
                                </span>
                                <span className="text-[10px] text-brand-white-muted font-mono block mt-0.5">ID: {briefing.id}</span>
                              </div>
                            </div>
                          </td>
                          
                          {/* Cliente */}
                          <td className="py-4 text-xs font-body text-brand-white-muted font-medium">{briefing.client}</td>

                          {/* Data */}
                          <td className="py-4 text-xs font-body text-brand-white-muted">{briefing.date}</td>
                          
                          {/* Modelo */}
                          <td className="py-4">
                            <span className="text-[10px] font-semibold bg-brand-petroleo/15 border border-brand-petroleo-border px-2 py-0.5 rounded-md text-brand-petroleo-light font-mono">
                              {briefing.modelUsed}
                            </span>
                          </td>

                          {/* Origem */}
                          <td className="py-4 text-xs font-body text-brand-white-muted truncate max-w-[120px]" title={briefing.documentOriginal}>
                            {briefing.documentOriginal}
                          </td>

                          {/* Ações */}
                          <td className="py-4 text-right">
                            <div className="flex items-center justify-end gap-2" onClick={e => e.stopPropagation()}>
                              <button
                                onClick={() => openBriefingInEditor(briefing)}
                                className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                                title="Visualizar / Editar"
                              >
                                <Eye className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => handleDuplicate(briefing.id, e)}
                                className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors"
                                title="Duplicar"
                              >
                                <Copy className="w-4 h-4" />
                              </button>
                              <button
                                onClick={(e) => handleDelete(briefing.id, e)}
                                className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-red-500/10 text-brand-white-muted hover:text-red-400 transition-colors"
                                title="Excluir"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={6} className="py-12 text-center text-brand-white-muted font-body italic text-sm">
                          Nenhum briefing gerado ou encontrado. Crie um novo briefing acima!
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── 2. TELA DE CRIAÇÃO (UPLOAD E MODELOS) ── */}
      {view === 'create' && (
        <div className="space-y-6">
          <div className="flex items-center gap-3">
            <button 
              onClick={() => setView('list')}
              className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div>
              <h2 className="font-display font-bold text-xl md:text-2xl text-white tracking-tight">Criar Novo Briefing</h2>
              <p className="text-xs text-brand-white-muted">O documento passará por Correção Contextual, Validação de Qualidade e Análise Mestre.</p>
            </div>
          </div>

          <form onSubmit={handleGenerateBriefing} className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            
            {/* LADO ESQUERDO: Form e Modelos */}
            <div className="lg:col-span-2 space-y-6">
              
              {/* Form Input Básicos */}
              <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-4">
                <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2">Detalhes de Identificação</h3>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-brand-white-muted font-body">Nome do Briefing / Projeto *</label>
                    <input
                      type="text"
                      required
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      placeholder="Ex: Escopo da Campanha de Lançamento"
                      className={`w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-white placeholder-brand-white-muted/40 focus:outline-none focus:ring-1 ${getAccentBorder()} ${getAccentRing()} transition-all font-body text-sm`}
                    />
                  </div>
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-brand-white-muted font-body">Nome do Cliente / Empresa</label>
                    <input
                      type="text"
                      value={customClient}
                      onChange={(e) => setCustomClient(e.target.value)}
                      placeholder="Ex: Coca Cola Brasil (Vazio preenche via IA)"
                      className={`w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-white placeholder-brand-white-muted/40 focus:outline-none focus:ring-1 ${getAccentBorder()} ${getAccentRing()} transition-all font-body text-sm`}
                    />
                  </div>
                </div>
              </div>

              {/* Grid de Seleção de Modelos */}
              <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-4">
                <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2">Selecione a Estrutura do Briefing</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {models.map(m => {
                    const isSelected = selectedModels.includes(m.name);
                    return (
                      <button
                        key={m.name}
                        type="button"
                        onClick={() => handleModelToggle(m.name)}
                        className={`p-4 rounded-2xl border text-left flex flex-col justify-between space-y-2 transition-all cursor-pointer group ${getAccentCardSelected(isSelected)}`}
                      >
                        <div className="flex items-center justify-between w-full">
                          <span className={`text-sm font-bold font-body ${isSelected ? getAccentText() : 'text-white'}`}>
                            {m.name}
                          </span>
                          <div className={`w-5 h-5 rounded-md border flex items-center justify-center transition-all ${
                            isSelected 
                              ? `${getAccentBg()} border-transparent text-white` 
                              : 'border-white/10 text-transparent'
                          }`}>
                            <Check className="w-3.5 h-3.5" />
                          </div>
                        </div>
                        <p className="text-xs text-brand-white-muted font-body leading-relaxed group-hover:text-brand-white-pearl transition-colors">
                          {m.desc}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>

            </div>

            {/* LADO DIREITO: Upload Zone */}
            <div className="space-y-6">
              
              {/* Box de Upload */}
              <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 flex flex-col justify-between h-full space-y-6">
                <div>
                  <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2 mb-4">Documento de Contexto</h3>
                  
                  <div
                    onDragOver={handleDragOver}
                    onDrop={handleDrop}
                    onClick={() => document.getElementById('briefing-file-input')?.click()}
                    className="border-2 border-dashed border-white/10 hover:border-brand-petroleo-light/30 rounded-2xl p-6 text-center cursor-pointer hover:bg-white/[0.01] transition-all flex flex-col items-center justify-center space-y-3 py-10"
                  >
                    <input
                      id="briefing-file-input"
                      type="file"
                      accept=".pdf,.docx,.txt,.md"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    
                    <div className={`p-3 rounded-full ${getAccentBg()} ${getAccentText()}`}>
                      <Upload className="w-6 h-6" />
                    </div>
                    
                    <div>
                      <p className="text-sm text-white font-semibold font-body">Selecione ou Arraste o arquivo</p>
                      <p className="text-[11px] text-brand-white-muted mt-1 font-body">Suporta formatos PDF, DOCX, TXT e MD</p>
                    </div>
                  </div>
                </div>

                {/* Exibição do Arquivo Carregado */}
                {file && (
                  <div className="p-4 bg-white/5 border border-white/10 rounded-2xl space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className={`w-5 h-5 flex-shrink-0 ${getAccentText()}`} />
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate font-body">{file.name}</p>
                          <p className="text-[10px] text-brand-white-muted font-mono">{formatBytes(file.size)}</p>
                        </div>
                      </div>
                      <button 
                        type="button"
                        onClick={() => setFile(null)} 
                        className="text-xs text-red-400 font-semibold font-body hover:underline cursor-pointer"
                      >
                        Remover
                      </button>
                    </div>
                  </div>
                )}

                {/* Botão de Submeter */}
                <button
                  type="submit"
                  disabled={!file || !customName.trim() || isUploading}
                  className={`w-full flex items-center justify-center gap-2 bg-gradient-to-r ${getAccentButton()} text-white py-3.5 rounded-2xl font-bold font-body text-sm transition-all hover:-translate-y-0.5 cursor-pointer disabled:opacity-50 disabled:transform-none disabled:hover:shadow-none`}
                >
                  {isUploading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Enviando documento...</span>
                    </>
                  ) : (
                    <>
                      <Sparkles className="w-4 h-4" />
                      <span>Gerar Briefings em Background</span>
                    </>
                  )}
                </button>
              </div>

            </div>

          </form>

        </div>
      )}

      {/* ── 3. TELA DO EDITOR INTEGRADO DE BRIEFINGS ── */}
      {view === 'editor' && selectedBriefing && (
        <div className="space-y-6">
          
          {/* Header do Editor */}
          <div className="flex flex-col md:flex-row md:items-start justify-between gap-4 border-b border-brand-petroleo-border/30 pb-4">
            <div className="flex items-center gap-3">
              <button 
                onClick={() => setView('list')}
                className="p-2 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-display font-bold text-lg md:text-xl text-white tracking-tight">{editName}</h2>
                  <span className="text-[10px] font-semibold bg-brand-petroleo/15 border border-brand-petroleo-border px-2 py-0.5 rounded-md text-brand-petroleo-light font-mono">
                    {selectedBriefing.modelUsed}
                  </span>
                </div>
                <p className="text-xs text-brand-white-muted font-body mt-0.5">Cliente: <span className="text-white font-medium">{editClient}</span> • Criado em: {selectedBriefing.date}</p>
              </div>
            </div>

            {/* Ações do Editor */}
            <div className="flex items-center gap-2 self-end md:self-start">
              
              {/* Abas Editor/Visualizador */}
              <div className="flex items-center gap-1 bg-white/5 border border-white/10 p-1 rounded-xl">
                <button
                  onClick={() => setEditorTab('preview')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-body transition-all cursor-pointer ${editorTab === 'preview' ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
                >
                  Visualizar
                </button>
                <button
                  onClick={() => setEditorTab('edit')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold font-body transition-all cursor-pointer ${editorTab === 'edit' ? 'bg-brand-petroleo text-white' : 'text-brand-white-muted hover:text-white'}`}
                >
                  Editar
                </button>
              </div>

              {/* Botão de Salvar */}
              <button
                onClick={handleSaveBriefing}
                disabled={isSaving}
                className={`flex items-center gap-1.5 bg-gradient-to-r ${getAccentButton()} text-white px-4 py-2.5 rounded-xl font-bold font-body text-xs transition-all hover:-translate-y-0.5 cursor-pointer disabled:opacity-50`}
              >
                {isSaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>Salvar</span>
              </button>

              <button
                onClick={() => handleDuplicate(selectedBriefing.id)}
                className="p-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white transition-colors cursor-pointer"
                title="Duplicar"
              >
                <Copy className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={(e) => handleDelete(selectedBriefing.id, e)}
                className="p-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-red-500/10 text-brand-white-muted hover:text-red-400 transition-colors cursor-pointer"
                title="Deletar"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>

              {/* Botões de Exportação PDF e DOCX Ativados */}
              <div className="flex items-center gap-1 bg-white/5 border border-white/10 p-1 rounded-xl">
                <button
                  onClick={() => downloadAsPdf(selectedBriefing)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold font-mono text-red-400 hover:text-white hover:bg-red-500/20 transition-all cursor-pointer"
                  title="Exportar para PDF"
                >
                  PDF
                </button>
                <button
                  onClick={() => downloadAsDocx(selectedBriefing)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold font-mono text-blue-400 hover:text-white hover:bg-blue-500/20 transition-all cursor-pointer border-l border-white/10"
                  title="Exportar para DOCX"
                >
                  DOCX
                </button>
              </div>

            </div>
          </div>

          {/* Área Principal de Trabalho do Editor */}
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
            
            {/* LADO ESQUERDO: Corpo do documento */}
            <div className="lg:col-span-3">
              {editorTab === 'edit' ? (
                <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-4">
                  <div className="flex items-center justify-between border-b border-white/5 pb-2">
                    <span className="text-xs text-brand-white-muted font-mono">Editor de Texto Puro (Suporta formatação em Markdown)</span>
                  </div>
                  <textarea
                    value={editContent}
                    onChange={(e) => setEditContent(e.target.value)}
                    className="w-full min-h-[500px] bg-black/20 border border-white/5 rounded-2xl p-6 text-brand-white-pearl/90 font-mono text-sm leading-relaxed focus:outline-none focus:border-brand-petroleo-light focus:ring-1 focus:ring-brand-petroleo/20 transition-all resize-y select-text"
                  />
                </div>
              ) : (
                <div className="glass-panel rounded-3xl p-8 md:p-10 border border-brand-petroleo-border/60 bg-brand-black-card/40 select-text overflow-y-auto min-h-[500px]">
                  {renderMarkdown(editContent)}
                </div>
              )}
            </div>

            {/* LADO DIREITO: Metadados / Detalhes */}
            <div className="space-y-6">
              <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-5">
                <h3 className="text-sm font-display font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2">Metadados Corporativos</h3>
                
                <div className="space-y-4 font-body">
                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-mono tracking-wider text-brand-white-muted">Nome do Briefing</label>
                    <input 
                      type="text" 
                      value={editName} 
                      onChange={e => setEditName(e.target.value)} 
                      className={`w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none ${getAccentBorder()} transition-all`}
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] uppercase font-mono tracking-wider text-brand-white-muted">Cliente</label>
                    <input 
                      type="text" 
                      value={editClient} 
                      onChange={e => setEditClient(e.target.value)} 
                      className={`w-full bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none ${getAccentBorder()} transition-all`}
                    />
                  </div>

                  <div className="pt-2 border-t border-white/5 space-y-2.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-brand-white-muted">Data de Criação</span>
                      <span className="text-white font-mono">{selectedBriefing.date}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-brand-white-muted">Inteligência Utilizada</span>
                      <span className="text-white font-mono bg-brand-petroleo/20 px-2 py-0.5 rounded text-[10px]">{GEMINI_MODEL}</span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-brand-white-muted">Documento Origem</span>
                      <span className="text-white font-mono truncate max-w-[120px]" title={selectedBriefing.documentOriginal}>{selectedBriefing.documentOriginal}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

          </div>

        </div>
      )}

      {/* ── PAINEL DE DIAGNÓSTICO DA GERAÇÃO (PERSISTENTE E OBRIGATÓRIO) ── */}
      <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 space-y-6 mt-8">
        <div className="flex items-center justify-between border-b border-white/5 pb-3">
          <div className="flex items-center gap-2.5">
            <span className="relative flex h-2.5 w-2.5">
              <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${
                diagError ? 'bg-red-400 animate-ping' : activeJob && activeJob.status === 'processing' ? 'bg-brand-petroleo-light animate-ping' : 'bg-green-400'
              }`}></span>
              <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${
                diagError ? 'bg-red-500' : activeJob && activeJob.status === 'processing' ? 'bg-brand-petroleo-light animate-pulse-live' : 'bg-green-500'
              }`}></span>
            </span>
            <h3 className="font-display font-bold text-base text-white tracking-tight">
              Diagnóstico da Geração
            </h3>
          </div>
          <span className="text-[10px] font-mono text-brand-white-muted uppercase tracking-wider">
            Monitor de Fluxo Ativo
          </span>
        </div>

        {/* 1. VERIFICAÇÃO OBRIGATÓRIA */}
        <div className="space-y-2">
          <span className="text-[10px] uppercase font-mono tracking-wider text-brand-white-muted block select-none">
            Etapas Obrigatórias de Validação:
          </span>
          {renderChecklist()}
        </div>

        {/* 2. ERRO VISUAL OBRIGATÓRIO */}
        {diagError && (
          <div className="p-4 bg-red-950/40 border border-red-500/40 rounded-2xl space-y-3 animate-fade-in select-text">
            <div className="flex items-center gap-2 text-red-400 font-bold uppercase tracking-wider text-xs font-mono">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>Erro Detectado no Fluxo</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 font-mono text-xs text-red-200">
              <div className="space-y-1">
                <span className="text-white/40 block select-none">Etapa da Falha:</span>
                <span className="text-white font-bold bg-red-500/10 px-2 py-1 rounded border border-red-500/20 block">
                  {diagError.etapa}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-white/40 block select-none">Endpoint Chamado:</span>
                <span className="text-white font-bold bg-red-500/10 px-2 py-1 rounded border border-red-500/20 block truncate" title={diagError.endpoint}>
                  {diagError.endpoint}
                </span>
              </div>
              <div className="space-y-1">
                <span className="text-white/40 block select-none">Status HTTP:</span>
                <span className="text-rose-400 font-bold bg-red-500/10 px-2 py-1 rounded border border-red-500/20 block">
                  {diagError.status}
                </span>
              </div>
              <div className="space-y-1 md:col-span-2">
                <span className="text-white/40 block select-none font-semibold">Mensagem Completa do Erro:</span>
                <div className="text-red-200 bg-red-950/60 p-3 rounded-xl border border-red-500/10 max-h-36 overflow-y-auto whitespace-pre-wrap select-all font-semibold leading-relaxed">
                  {diagError.message}
                </div>
              </div>
              {diagError.stack && (
                <div className="space-y-1 md:col-span-2 pt-2 border-t border-red-500/10">
                  <span className="text-white/40 block select-none font-semibold">Detalhes Técnicos / Stack Trace:</span>
                  <div className="text-red-400/80 bg-red-950/60 p-3 rounded-xl border border-red-500/10 max-h-48 overflow-y-auto whitespace-pre-wrap select-all font-mono text-[10px] leading-normal">
                    {diagError.stack}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* 3. LOG OBRIGATÓRIO (CONSOLE) */}
        <div className="space-y-2">
          <span className="text-[10px] uppercase font-mono tracking-wider text-brand-white-muted block select-none">
            Console de Execução Detalhado:
          </span>
          <div className="p-4 bg-black/60 border border-white/10 rounded-2xl font-mono text-xs text-brand-white-pearl/90 max-h-60 overflow-y-auto scrollbar-thin space-y-1.5 select-text font-semibold">
            {unifiedLogs.length > 0 ? (
              unifiedLogs.map((log, i) => {
                let logColor = 'text-brand-white-pearl/70';
                let logIcon = 'ℹ';
                if (log.status === 'success') {
                  logColor = 'text-green-400';
                  logIcon = '✔';
                } else if (log.status === 'failed') {
                  logColor = 'text-red-400';
                  logIcon = '✘';
                } else if (log.status === 'warning') {
                  logColor = 'text-amber-400';
                  logIcon = '⚠';
                } else if (log.status === 'running' || log.status === 'pending') {
                  logColor = 'text-blue-400';
                  logIcon = '⚙';
                }
                return (
                  <div key={i} className={`flex items-start gap-2 leading-relaxed ${logColor}`}>
                    <span className="text-white/30 flex-shrink-0 select-none">[{log.timestamp}]</span>
                    <span className="flex-shrink-0 select-none font-bold">[{logIcon}]</span>
                    <span className="flex-1 whitespace-pre-wrap">{formatLogMessage(log.message)}</span>
                  </div>
                );
              })
            ) : (
              <div className="text-white/30 italic text-center py-4 select-none">
                Aguardando início de processo...
              </div>
            )}
          </div>
        </div>
      </div>

    </div>
  );
};
export default BriefingsModule;
