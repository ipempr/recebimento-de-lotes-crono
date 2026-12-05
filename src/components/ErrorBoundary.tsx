import React, { ErrorInfo, ReactNode } from 'react';
import { AlertCircle, RefreshCw, Sparkles } from 'lucide-react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends React.Component<Props, State> {
  override state: State = {
    hasError: false,
    error: null,
  };

  constructor(props: Props) {
    super(props);
  }

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error };
  }

  public componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Uncaught error in application:', error, errorInfo);
  }

  private handleResetLocal = () => {
    try {
      localStorage.setItem('lotes_isLocalMode', 'true');
    } catch (e) {
      // ignore
    }
    window.location.reload();
  };

  private handleReload = () => {
    window.location.reload();
  };

  public render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6 text-[#0F172A] font-sans">
          <div className="max-w-lg w-full bg-white rounded-xl p-8 border border-red-200 shadow-sm text-center space-y-4">
            <div className="w-12 h-12 bg-red-50 border border-red-200 rounded-xl flex items-center justify-center text-red-700 mx-auto">
              <AlertCircle size={24} />
            </div>

            <h2 className="text-xl font-display font-bold tracking-tight text-slate-900">
              Ocorreu um erro no aplicativo
            </h2>

            <p className="text-xs text-slate-600 leading-relaxed">
              Foi detectada uma falha durante o processamento da interface. Você pode recarregar a página ou iniciar no modo local seguro para restaurar a visualização.
            </p>

            {this.state.error && (
              <div className="p-3 bg-red-50 rounded-lg border border-red-200 text-[11px] font-mono text-red-800 text-left overflow-auto max-h-32">
                {this.state.error.message || String(this.state.error)}
              </div>
            )}

            <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
              <button
                onClick={this.handleReload}
                className="flex-1 py-2.5 px-4 bg-[#0F4C5C] text-white font-medium text-xs rounded-lg hover:bg-[#0B3B48] transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <RefreshCw size={14} /> Recarregar Página
              </button>
              <button
                onClick={this.handleResetLocal}
                className="flex-1 py-2.5 px-4 bg-amber-700 text-white font-medium text-xs rounded-lg hover:bg-amber-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <Sparkles size={14} /> Iniciar no Modo Local
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
