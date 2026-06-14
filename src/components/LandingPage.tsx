import React from 'react';
import { Sparkles, ArrowRight, Mic, FileText, Cpu, CheckCircle } from 'lucide-react';

interface LandingPageProps {
  onEnter: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({ onEnter }) => {
  return (
    <div className="min-h-screen bg-brand-black-pure text-white flex flex-col items-center justify-center p-4 md:p-8 relative overflow-hidden font-body">
      
      {/* ── DESIGN SYSTEM BACKGROUNDS ── */}
      {/* Mesh animado de fundo (definido no design system) */}
      <div className="bg-mesh-petroleo opacity-60 absolute inset-0 pointer-events-none" aria-hidden="true" />
      
      {/* Efeito de grade sutil */}
      <div className="absolute inset-0 bg-grid-pattern opacity-40 pointer-events-none" aria-hidden="true" />
      
      {/* Orbs de luz decorativas para profundidade visual */}
      <div 
        className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] rounded-full bg-brand-petroleo/15 blur-[150px] pointer-events-none animate-orb-float-1" 
        aria-hidden="true" 
      />
      <div 
        className="absolute bottom-[-15%] left-[-10%] w-[500px] h-[500px] rounded-full bg-brand-gold/10 blur-[150px] pointer-events-none animate-orb-float-2" 
        aria-hidden="true" 
      />

      {/* ── CONTEÚDO PRINCIPAL ── */}
      <div className="max-w-3xl w-full text-center space-y-8 md:space-y-12 relative z-10 px-2">
        
        {/* Logo corporativa e Tagline Superior */}
        <div className="space-y-6 flex flex-col items-center">
          
          {/* Badge superior indicando IA */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-brand-petroleo/10 border border-brand-petroleo-border/60 text-brand-petroleo-light font-mono text-[11px] uppercase tracking-widest animate-pulse-live shadow-[0_0_15px_rgba(8,145,178,0.1)]">
            <Sparkles className="w-3.5 h-3.5 text-brand-gold" />
            <span>Inteligência Conversacional Premium</span>
          </div>

          {/* Logo do Sonara AI em Moldura Circular com Efeito de Glow */}
          <div className="relative group">
            <div className="absolute inset-0 rounded-full bg-gradient-to-tr from-brand-petroleo to-brand-gold opacity-30 blur-xl group-hover:opacity-50 transition-opacity duration-700" />
            <div className="relative w-36 h-36 md:w-44 md:h-44 rounded-full bg-brand-black-surface/90 border-2 border-brand-petroleo-border/80 flex items-center justify-center p-3 shadow-[0_12px_40px_rgba(0,0,0,0.5)] transition-transform duration-500 hover:scale-105">
              <img 
                src="/logo.jpg" 
                alt="Sonara AI Logo" 
                className="w-full h-full rounded-full object-cover"
              />
            </div>
          </div>

          {/* Título Principal */}
          <div className="space-y-3">
            <h1 className="font-display font-extrabold text-5xl md:text-7xl text-white tracking-tight select-none">
              Sonara <span className="bg-gradient-to-r from-brand-gold-light via-brand-gold to-brand-gold-dark bg-clip-text text-transparent">AI</span>
            </h1>
            
            {/* Tagline Oficial */}
            <p className="font-display font-semibold text-lg md:text-2xl text-brand-white-pearl/90 tracking-wide">
              Transformando conversas em estratégias.
            </p>
          </div>
        </div>

        {/* Card Principal de Introdução (Glassmorphism) */}
        <div className="glass-panel rounded-3xl p-6 md:p-8 border border-brand-petroleo-border/40 shadow-2xl relative bg-brand-black-card/40 backdrop-blur-2xl max-w-2xl mx-auto space-y-6">
          
          {/* Texto de Apoio Corporativo */}
          <p className="text-sm md:text-base text-brand-white-muted leading-relaxed font-body">
            O <strong className="text-white font-semibold">Sonara AI</strong> transforma reuniões, gravações e conversas informais em conhecimento estruturado e acionável. A nossa plataforma corporativa gera instantaneamente transcrições de alta fidelidade, resumos executivos consolidados, atas automáticas detalhadas e briefings de negócios direcionados.
          </p>

          {/* Grid de Recursos / Diferenciais */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/[0.02] border border-white/5 text-left transition-colors hover:bg-white/[0.04]">
              <div className="p-1.5 rounded-lg bg-brand-petroleo/20 border border-brand-petroleo-border/50 text-brand-petroleo-light">
                <Mic className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white/90">Transcrições</span>
            </div>
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/[0.02] border border-white/5 text-left transition-colors hover:bg-white/[0.04]">
              <div className="p-1.5 rounded-lg bg-brand-gold/15 border border-brand-gold-border/40 text-brand-gold-light">
                <FileText className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white/90">Atas & Resumos</span>
            </div>
            <div className="flex items-center gap-2.5 px-4 py-3 rounded-2xl bg-white/[0.02] border border-white/5 text-left transition-colors hover:bg-white/[0.04]">
              <div className="p-1.5 rounded-lg bg-green-500/10 border border-green-500/20 text-green-400">
                <Cpu className="w-4 h-4" />
              </div>
              <span className="text-xs font-semibold text-white/90">Insights com IA</span>
            </div>
          </div>
        </div>

        {/* Botão de Ação Premium */}
        <div className="flex flex-col items-center gap-4">
          <button
            onClick={onEnter}
            className="group relative cursor-pointer flex items-center justify-center gap-3.5 px-8 py-4.5 rounded-full font-bold font-body text-base md:text-lg text-white border-0 overflow-hidden transition-all duration-300 shadow-[0_4px_30px_rgba(202,138,4,0.3)] hover:shadow-[0_4px_40px_rgba(202,138,4,0.55),0_0_20px_rgba(8,145,178,0.25)] hover:-translate-y-1 active:translate-y-0 active:scale-98"
            style={{
              background: 'linear-gradient(135deg, #92400E 0%, #CA8A04 60%, #FDE047 100%)'
            }}
          >
            {/* Shimmer Effect */}
            <div className="absolute top-0 left-[-100%] w-3/5 h-full bg-gradient-to-r from-transparent via-white/20 to-transparent skew-x-[-25deg] animate-shimmer pointer-events-none" />

            <span>Entrar no Sonara AI</span>
            <ArrowRight className="w-5 h-5 transition-transform duration-300 group-hover:translate-x-1.5" />
          </button>

          {/* Termo de Consentimento / Acesso Rápido */}
          <div className="flex items-center gap-2 text-[11px] text-brand-white-muted/80 tracking-wide font-mono">
            <CheckCircle className="w-3.5 h-3.5 text-green-500" />
            <span>Acesso livre instantâneo • Sem necessidade de cadastro</span>
          </div>
        </div>

      </div>

      {/* Footer minimalista */}
      <footer className="absolute bottom-4 left-0 right-0 text-center text-[10px] text-brand-white-muted/40 font-mono tracking-wider">
        Sonara AI &copy; {new Date().getFullYear()} • Inteligência em Negócios
      </footer>

    </div>
  );
};
