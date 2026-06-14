import React, { useState } from 'react';
import { 
  Upload, 
  Sparkles, 
  Building2, 
  Check, 
  RefreshCw,
  Eye
} from 'lucide-react';
import type { BrandConfig } from '../types';

interface BrandCustomizerProps {
  brandConfig: BrandConfig;
  setBrandConfig: (config: BrandConfig) => void;
}

export const BrandCustomizer: React.FC<BrandCustomizerProps> = ({
  brandConfig,
  setBrandConfig
}) => {
  const [companyName, setCompanyName] = useState(brandConfig.companyName);
  const [accentColor, setAccentColor] = useState(brandConfig.accentColor);
  const [logoPreview, setLogoPreview] = useState<string | undefined>(brandConfig.logoUrl);
  const [heroPreview, setHeroPreview] = useState<string | undefined>(brandConfig.heroImageUrl);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Manipular upload de arquivos em Base64 para persistência local
  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setLogoPreview(base64String);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleHeroUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64String = reader.result as string;
        setHeroPreview(base64String);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const updatedConfig: BrandConfig = {
      companyName,
      accentColor,
      logoUrl: logoPreview,
      heroImageUrl: heroPreview,
    };
    setBrandConfig(updatedConfig);
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  const handleReset = () => {
    setCompanyName('Sonara AI');
    setAccentColor('petroleo');
    setLogoPreview(undefined);
    setHeroPreview(undefined);
    setBrandConfig({
      companyName: 'Sonara AI',
      accentColor: 'petroleo',
    });
  };

  const getSimAccentClass = () => {
    switch (accentColor) {
      case 'gold': return 'bg-brand-gold/40 border-brand-gold-border text-brand-gold-light';
      case 'ocean': return 'bg-blue-600/40 border-blue-500/30 text-blue-400';
      case 'emerald': return 'bg-emerald-600/40 border-emerald-500/30 text-emerald-400';
      default: return 'bg-brand-petroleo/40 border-brand-petroleo-border text-brand-petroleo-light';
    }
  };

  const colors: { id: string; name: string; class: string; hoverClass: string }[] = [
    { id: 'petroleo', name: 'Azul Petróleo', class: 'bg-[#164E63]', hoverClass: 'ring-cyan-400' },
    { id: 'gold', name: 'Dourado Champagne', class: 'bg-[#CA8A04]', hoverClass: 'ring-yellow-400' },
    { id: 'ocean', name: 'Azul Ocean', class: 'bg-blue-500', hoverClass: 'ring-blue-400' },
    { id: 'emerald', name: 'Verde Esmeralda', class: 'bg-emerald-500', hoverClass: 'ring-emerald-400' },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      
      {/* Mesh de fundo decorativo */}
      <div className="relative">
        <div className="absolute -top-12 -left-12 w-64 h-64 bg-brand-petroleo/10 rounded-full blur-[80px] pointer-events-none" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Formulário de Configuração (Col 7) */}
        <div className="lg:col-span-7 space-y-6">
          <div className="glass-panel rounded-3xl p-6 md:p-8 space-y-6 border border-brand-petroleo-border/60">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-xl bg-brand-petroleo/10 border border-brand-petroleo/20 text-brand-petroleo-light">
                <Building2 className="w-5 h-5" />
              </div>
              <div>
                <h2 className="font-display font-bold text-lg md:text-xl text-white">Configurar Identidade</h2>
                <p className="text-xs text-brand-white-muted font-body">Personalize o logotipo, cores e marca para seus colaboradores.</p>
              </div>
            </div>

            <form onSubmit={handleSave} className="space-y-6">
              
              {/* Nome da Empresa */}
              <div className="space-y-2">
                <label className="text-sm font-semibold text-white/90 block">Nome da Empresa</label>
                <input
                  type="text"
                  value={companyName}
                  onChange={(e) => setCompanyName(e.target.value)}
                  className="w-full bg-white/5 border border-brand-petroleo-border rounded-2xl px-4 py-3 text-white focus:outline-none focus:border-brand-petroleo-light focus:ring-2 focus:ring-brand-petroleo/20 transition-all font-body text-sm"
                  placeholder="Ex: Minha Empresa S/A"
                  required
                />
              </div>

              {/* Seletor de Cores de Acento */}
              <div className="space-y-3">
                <label className="text-sm font-semibold text-white/90 block">Cor Principal de Destaque</label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {colors.map((color) => (
                    <button
                      key={color.id}
                      type="button"
                      onClick={() => setAccentColor(color.id)}
                      className={`
                        flex items-center gap-2 px-3 py-2.5 rounded-xl border text-xs font-semibold font-body transition-all text-left
                        ${accentColor === color.id 
                          ? 'border-brand-petroleo-light bg-brand-petroleo/10 text-white' 
                          : 'border-white/5 bg-white/5 text-white/70 hover:bg-white/10 hover:text-white'
                        }
                      `}
                    >
                      <span className={`w-3 h-3 rounded-full ${color.class}`} />
                      <span>{color.name}</span>
                      {accentColor === color.id && <Check className="w-3.5 h-3.5 ml-auto text-brand-petroleo-light" />}
                    </button>
                  ))}
                </div>
              </div>

              {/* Upload do Logotipo */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                
                {/* Upload de Logo */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-white/90 block">Logotipo (PNG / SVG)</label>
                  <div className="relative group flex flex-col items-center justify-center border border-dashed border-brand-petroleo-border/80 hover:border-brand-petroleo-light/50 rounded-2xl p-4 bg-white/5 transition-all text-center">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoUpload}
                      className="absolute inset-0 opacity-0 cursor-pointer z-10"
                    />
                    <Upload className="w-6 h-6 text-brand-white-muted group-hover:text-brand-petroleo-light transition-colors mb-2" />
                    <span className="text-xs font-semibold text-white/80">Selecionar Imagem</span>
                    <span className="text-[10px] text-brand-white-muted mt-1 block">Tamanho ideal: 120x36px</span>
                  </div>
                </div>

                {/* Upload de Capa Corporativa */}
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-white/90 block">Imagem de Capa (Opcional)</label>
                  <div className="relative group flex flex-col items-center justify-center border border-dashed border-brand-petroleo-border/80 hover:border-brand-petroleo-light/50 rounded-2xl p-4 bg-white/5 transition-all text-center">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleHeroUpload}
                      className="absolute inset-0 opacity-0 cursor-pointer z-10"
                    />
                    <Upload className="w-6 h-6 text-brand-white-muted group-hover:text-brand-petroleo-light transition-colors mb-2" />
                    <span className="text-xs font-semibold text-white/80">Selecionar Capa</span>
                    <span className="text-[10px] text-brand-white-muted mt-1 block">Para banner do dashboard</span>
                  </div>
                </div>

              </div>

              {/* Ações */}
              <div className="flex items-center gap-4 pt-4 border-t border-brand-petroleo-border/60">
                <button
                  type="submit"
                  className="flex-1 md:flex-initial relative flex items-center justify-center gap-2 bg-gradient-to-r from-brand-petroleo to-brand-petroleo-dark text-white px-6 py-3.5 rounded-2xl font-bold font-body text-sm shadow-[0_4px_20px_rgba(22,78,99,0.3)] hover:shadow-[0_4px_25px_rgba(8,145,178,0.45)] transition-all hover:-translate-y-0.5"
                >
                  <Check className="w-4 h-4" />
                  <span>Salvar Alterações</span>
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  className="flex items-center justify-center gap-2 border border-white/10 hover:bg-white/10 text-white/70 hover:text-white px-5 py-3.5 rounded-2xl font-semibold font-body text-sm transition-all"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>Restaurar Padrão</span>
                </button>
              </div>

            </form>
            
            {saveSuccess && (
              <div className="p-4 rounded-2xl bg-green-500/10 border border-green-500/30 text-green-400 text-sm font-semibold font-body animate-pulse flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                Identidade visual atualizada com sucesso no painel local!
              </div>
            )}
          </div>
        </div>

        {/* Simulador da Marca (Col 5) */}
        <div className="lg:col-span-5 space-y-6">
          <div className="glass-panel rounded-3xl p-6 border border-brand-petroleo-border/60 flex flex-col h-full justify-between">
            <div>
              <div className="flex items-center gap-2 mb-6">
                <Eye className="w-4 h-4 text-brand-petroleo-light" />
                <span className="text-xs font-mono font-semibold tracking-wider text-brand-white-muted uppercase">Prévia em Tempo Real</span>
              </div>

              {/* Card de Simulação */}
              <div className="rounded-2xl overflow-hidden bg-brand-black-pure border border-white/5 shadow-2xl relative">
                
                {/* Hero Banner Simulado */}
                <div className="h-28 relative bg-gradient-to-br from-brand-petroleo/20 to-black overflow-hidden flex items-center justify-center border-b border-white/5">
                  {heroPreview ? (
                    <img 
                      src={heroPreview} 
                      alt="Capa Empresa" 
                      className="absolute inset-0 w-full h-full object-cover opacity-60"
                    />
                  ) : (
                    <div className="absolute inset-0 bg-grid-pattern opacity-40" />
                  )}
                  <div className="relative z-10 text-center px-4">
                    <span className="text-[10px] font-mono tracking-widest text-brand-petroleo-light bg-brand-petroleo/10 px-2 py-0.5 rounded-full border border-brand-petroleo-border uppercase">
                      Sala Executiva 01
                    </span>
                    <h3 className="font-display font-bold text-sm text-white mt-1">Sala Presencial de Reuniões</h3>
                  </div>
                </div>

                {/* Dashboard Header Simulado */}
                <div className="p-4 flex items-center justify-between border-b border-white/5 bg-white/5">
                  <div className="flex items-center gap-2">
                    {logoPreview ? (
                      <img 
                        src={logoPreview} 
                        alt="Logo Simulado" 
                        className="h-6 w-auto object-contain rounded"
                      />
                    ) : (
                      <div className="w-6 h-6 rounded bg-brand-petroleo/10 border border-brand-petroleo-border flex items-center justify-center font-display font-bold text-[10px] text-brand-petroleo-light">
                        VT
                      </div>
                    )}
                    <span className="text-xs font-semibold text-white font-display">
                      {companyName}
                    </span>
                  </div>
                  <div className="flex gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                    <span className="text-[9px] font-mono text-white/50">Gravação Ativa</span>
                  </div>
                </div>

                {/* Corpo do Conteúdo Simulado */}
                <div className="p-4 space-y-3">
                  <div className="h-3 w-1/3 bg-white/10 rounded" />
                  
                  {/* Bloco de Balão de Transcrição Simulado */}
                  <div className="p-3 rounded-xl bg-white/5 border border-white/10 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-semibold text-brand-petroleo-light">Carlos Lead (01:22)</span>
                      <span className="text-[8px] font-mono text-white/40">Timestamp</span>
                    </div>
                    <div className="space-y-1">
                      <div className="h-2 w-full bg-white/10 rounded" />
                      <div className="h-2 w-4/5 bg-white/10 rounded" />
                    </div>
                  </div>

                  {/* Botões Simulados */}
                  <div className="flex gap-2 pt-1">
                    <div className={`h-8 flex-1 rounded-xl flex items-center justify-center gap-1.5 text-[10px] font-semibold text-white border ${getSimAccentClass()}`}>
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                      <span>Transcrever IA</span>
                    </div>
                    <div className="h-8 w-8 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center">
                      <div className="w-2.5 h-2.5 rounded bg-white/40" />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-8 pt-4 border-t border-brand-petroleo-border/40 text-[11px] text-brand-white-muted font-body leading-relaxed">
              * Nota: O logotipo e a imagem de capa são armazenados localmente no cache do seu navegador (`localStorage`). Ao integrar um banco de dados real no futuro, estes arquivos serão movidos para um bucket de arquivos (Supabase Storage ou AWS S3).
            </div>
          </div>
        </div>

      </div>

    </div>
  );
};
