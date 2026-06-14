import { Component } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
  errorInfo: ErrorInfo | null;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    error: null,
    errorInfo: null
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, errorInfo: null };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error caught by ErrorBoundary:', error, errorInfo);
    this.setState({ errorInfo });
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleResetCache = () => {
    if (confirm('Deseja realmente resetar o cache do aplicativo? Isso apagará as configurações locais de identidade visual. As reuniões salvas no LocalStorage não serão alteradas.')) {
      localStorage.removeItem('vorin_brand_config');
      localStorage.removeItem('vorin_meetings_list');
      localStorage.removeItem('vorin_meetings_details');
      window.location.reload();
    }
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-brand-black-pure text-white flex flex-col items-center justify-center p-6 relative overflow-hidden font-body">
          {/* Background effects */}
          <div className="absolute top-[20%] right-[10%] w-[400px] h-[400px] bg-brand-petroleo/10 rounded-full blur-[100px] pointer-events-none" aria-hidden="true" />
          <div className="absolute bottom-[10%] left-[5%] w-[350px] h-[350px] bg-brand-petroleo/5 rounded-full blur-[120px] pointer-events-none" aria-hidden="true" />
          
          <div className="max-w-xl w-full glass-panel rounded-3xl p-8 border border-red-500/20 text-center space-y-6 relative z-10 shadow-2xl bg-red-500/[0.01]">
            <div className="p-4 rounded-full bg-red-500/10 border border-red-500/20 text-red-400 w-fit mx-auto animate-pulse">
              <AlertTriangle className="w-12 h-12" />
            </div>
            
            <div className="space-y-2">
              <h1 className="font-display font-bold text-2xl tracking-tight text-white font-sans">Oops! Algo deu errado.</h1>
              <p className="text-sm text-brand-white-muted">
                O aplicativo encontrou um erro inesperado no navegador. Detalhes técnicos estão descritos abaixo.
              </p>
            </div>

            {/* Error Logs */}
            <div className="text-left bg-black/60 border border-white/5 p-4 rounded-2xl max-h-48 overflow-y-auto text-xs font-mono text-red-300 space-y-2 leading-relaxed select-text">
              <p className="font-bold text-red-400">Erro: {this.state.error?.message || String(this.state.error)}</p>
              {this.state.error?.stack && (
                <pre className="whitespace-pre-wrap text-[10px] opacity-80">{this.state.error.stack}</pre>
              )}
              {this.state.errorInfo?.componentStack && (
                <pre className="whitespace-pre-wrap text-[10px] opacity-60 mt-2">Component stack: {this.state.errorInfo.componentStack}</pre>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
              <button
                onClick={this.handleReload}
                className="w-full sm:w-auto flex items-center justify-center gap-2 bg-gradient-to-r from-brand-petroleo to-brand-petroleo-dark hover:shadow-[0_0_20px_rgba(22,78,99,0.3)] text-white px-6 py-3 rounded-2xl font-bold text-sm transition-all hover:-translate-y-0.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Recarregar Aplicativo</span>
              </button>
              <button
                onClick={this.handleResetCache}
                className="w-full sm:w-auto flex items-center justify-center gap-2 border border-white/10 hover:bg-white/10 text-brand-white-muted hover:text-white px-6 py-3 rounded-2xl font-semibold text-sm transition-all cursor-pointer"
              >
                <Trash2 className="w-4 h-4 text-red-400" />
                <span>Resetar Cache</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
