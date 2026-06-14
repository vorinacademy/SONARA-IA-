import React, { useEffect, useState } from 'react';
import { 
  Menu, 
  Mic, 
  Database
} from 'lucide-react';
import type { BrandConfig } from '../types';

interface HeaderProps {
  currentTab: string;
  setIsOpenMobile: (open: boolean) => void;
  brandConfig: BrandConfig;
  meetingCount: number;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  setIsOpenMobile,
  brandConfig,
  meetingCount
}) => {
  const [micPermission, setMicPermission] = useState<'prompt' | 'granted' | 'denied'>('prompt');
  
  useEffect(() => {
    // Tenta checar a permissão de microfone se a API de permissões estiver disponível
    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'microphone' as PermissionName })
        .then((permissionStatus) => {
          setMicPermission(permissionStatus.state);
          permissionStatus.onchange = () => {
            setMicPermission(permissionStatus.state);
          };
        })
        .catch(() => {});
    }
  }, []);

  const getTitle = () => {
    switch (currentTab) {
      case 'dashboard': return 'Painel de Reuniões';
      case 'record': return 'Gravador de Áudio';
      case 'upload': return 'Importador de Áudio';
      case 'brand': return 'Identidade Visual';
      default: return 'Transcrição';
    }
  };

  const getAccentColor = () => {
    switch (brandConfig.accentColor) {
      case 'gold': return 'text-brand-gold border-brand-gold/30';
      case 'ocean': return 'text-blue-400 border-blue-500/30';
      case 'emerald': return 'text-emerald-400 border-emerald-500/30';
      default: return 'text-brand-petroleo-light border-brand-petroleo-border';
    }
  };

  return (
    <header className="flex items-center justify-between px-6 py-5 border-b border-brand-petroleo-border/60 glass-panel bg-brand-black-pure/10 relative z-30">
      {/* Esquerda: Menu Mobile e Título da Tela */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => setIsOpenMobile(true)}
          className="p-2.5 rounded-xl bg-white/5 border border-white/10 hover:bg-white/10 text-white lg:hidden transition-colors"
          aria-label="Abrir menu"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div>
          <h1 className="font-display font-bold text-xl md:text-2xl text-white tracking-tight flex items-center gap-2.5">
            {getTitle()}
            <span className="hidden md:inline text-xs font-mono px-2 py-0.5 rounded-full bg-brand-petroleo/10 border border-brand-petroleo/20 text-brand-petroleo-light uppercase">
              v1.0.0
            </span>
          </h1>
          <p className="hidden md:block text-xs text-brand-white-muted font-body mt-0.5">
            Gerencie e extraia insights estratégicos de suas reuniões presenciais.
          </p>
        </div>
      </div>

      {/* Direita: Metadados, Status da IA e Logo Customizada */}
      <div className="flex items-center gap-3 md:gap-5">
        
        {/* Status do Microfone */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono">
          <Mic className={`w-3.5 h-3.5 ${micPermission === 'granted' ? 'text-green-400' : 'text-yellow-400 animate-pulse'}`} />
          <span className="text-white/60">Mic:</span>
          <span className={micPermission === 'granted' ? 'text-green-400' : 'text-yellow-400'}>
            {micPermission === 'granted' ? 'Ativo' : 'Aguardando'}
          </span>
        </div>

        {/* Status de Armazenamento Local */}
        <div className="hidden sm:flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white/5 border border-white/10 text-xs font-mono">
          <Database className="w-3.5 h-3.5 text-brand-petroleo-light" />
          <span className="text-white/60">Local:</span>
          <span className="text-brand-petroleo-light font-semibold">{meetingCount} Salvos</span>
        </div>

        {/* Empresa Customizada Visual */}
        <div className="flex items-center gap-3 pl-3 border-l border-white/10">
          <div className="text-right hidden md:block">
            <span className="text-xs font-body font-semibold text-white block">
              {brandConfig.companyName}
            </span>
            <span className="text-[10px] font-mono text-brand-white-muted block">
              Conta Administrador
            </span>
          </div>

          {/* Logo da Empresa ou Iniciais */}
          {brandConfig.logoUrl ? (
            <div className="h-10 w-10 rounded-xl bg-white/5 border border-white/10 p-1 flex items-center justify-center overflow-hidden">
              <img 
                src={brandConfig.logoUrl} 
                alt="Logo do cabeçalho" 
                className="h-full w-full object-contain"
              />
            </div>
          ) : (
            <div className={`h-10 w-10 rounded-xl bg-brand-petroleo/10 border ${getAccentColor()} flex items-center justify-center font-display font-bold text-sm`}>
              {brandConfig.companyName.substring(0, 2).toUpperCase()}
            </div>
          )}
        </div>
      </div>
    </header>
  );
};
