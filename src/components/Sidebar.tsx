import React from 'react';
import { 
  LayoutDashboard, 
  Mic, 
  Upload, 
  Palette, 
  X,
  FileText
} from 'lucide-react';
import type { BrandConfig } from '../types';

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  isOpenMobile: boolean;
  setIsOpenMobile: (open: boolean) => void;
  brandConfig: BrandConfig;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  isOpenMobile,
  setIsOpenMobile,
  brandConfig
}) => {
  const ENABLE_BRIEFINGS = false;
  const menuItems = [
    { id: 'dashboard', label: 'Painel Geral', icon: LayoutDashboard },
    { id: 'record', label: 'Gravar Reunião', icon: Mic },
    { id: 'upload', label: 'Subir Áudio', icon: Upload },
    ...(ENABLE_BRIEFINGS ? [{ id: 'briefings', label: 'Briefings Estratégicos', icon: FileText }] : []),
    { id: 'brand', label: 'Marca do Cliente', icon: Palette },
  ];

  const getAccentBgClass = (active: boolean) => {
    if (!active) return 'text-white/60 hover:text-white hover:bg-white/5';
    switch (brandConfig.accentColor) {
      case 'gold': return 'bg-gradient-to-r from-brand-gold/30 to-brand-gold-dark/10 text-brand-gold border border-brand-gold/30 shadow-[0_0_15px_rgba(202,138,4,0.15)]';
      case 'ocean': return 'bg-gradient-to-r from-blue-600/30 to-blue-900/10 text-blue-400 border border-blue-500/30 shadow-[0_0_15px_rgba(59,130,246,0.15)]';
      case 'emerald': return 'bg-gradient-to-r from-emerald-600/30 to-emerald-900/10 text-emerald-400 border border-emerald-500/30 shadow-[0_0_15px_rgba(16,185,129,0.15)]';
      default: return 'bg-gradient-to-r from-brand-petroleo-dark/40 to-brand-petroleo-deep/20 text-brand-petroleo-light border border-brand-petroleo-border shadow-[0_0_15px_rgba(8,145,178,0.15)]';
    }
  };

  return (
    <>
      {/* Backdrop Mobile */}
      {isOpenMobile && (
        <div 
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm lg:hidden transition-opacity duration-300"
          onClick={() => setIsOpenMobile(false)}
        />
      )}

      {/* Sidebar Container */}
      <aside className={`
        fixed inset-y-0 left-0 z-50 flex flex-col w-72 h-full transition-transform duration-300 transform 
        lg:translate-x-0 lg:static lg:z-auto glass-panel border-r border-brand-petroleo-border
        ${isOpenMobile ? 'translate-x-0' : '-translate-x-full'}
      `}>
        {/* Header/Logo */}
        <div className="flex items-center justify-between px-6 py-6 border-b border-brand-petroleo-border">
          <div className="flex items-center gap-3">
            {brandConfig.logoUrl && (
              <img 
                src={brandConfig.logoUrl} 
                alt="Logo Cliente" 
                className="h-9 w-auto rounded-lg object-contain max-w-[120px]"
              />
            )}
            <span className="font-display font-bold text-xl tracking-tight bg-gradient-to-r from-white via-white to-brand-white-muted bg-clip-text text-transparent">
              {brandConfig.companyName}
            </span>
          </div>
          {/* Botão de Fechar no Mobile */}
          <button 
            onClick={() => setIsOpenMobile(false)}
            className="p-1 rounded-full bg-white/5 border border-white/10 hover:bg-white/10 hover:text-red-400 transition-colors lg:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Menu Items */}
        <nav className="flex-1 px-4 py-8 space-y-3 overflow-y-auto">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setCurrentTab(item.id);
                  setIsOpenMobile(false);
                }}
                className={`
                  flex items-center w-full gap-4 px-4 py-3.5 rounded-xl font-medium font-body text-[15px]
                  transition-all duration-300 leading-none group
                  ${getAccentBgClass(active)}
                `}
              >
                <Icon className={`w-5 h-5 transition-transform duration-300 group-hover:scale-110 ${active ? '' : 'text-white/40 group-hover:text-white'}`} />
                <span>{item.label}</span>
                {active && (
                  <div className="ml-auto w-1.5 h-1.5 rounded-full bg-current animate-pulse" />
                )}
              </button>
            );
          })}
        </nav>

        {/* Footer/Brand Metadata */}
        <div className="px-6 py-6 border-t border-brand-petroleo-border/60 bg-brand-black-pure/20">
          <div className="flex items-center gap-3">
            <div className="w-2.5 h-2.5 rounded-full bg-green-500 animate-pulse-live" />
            <div className="flex flex-col">
              <span className="text-xs font-mono font-semibold tracking-wider text-brand-white-muted uppercase">Serviço Local</span>
              <span className="text-[11px] text-green-400 font-mono">Motor de IA Ativo</span>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
};
