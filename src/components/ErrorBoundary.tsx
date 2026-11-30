import {AlertTriangle, RotateCcw} from 'lucide-react';
import {Component, type ErrorInfo, type ReactNode} from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: '',
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Terjadi kesalahan aplikasi yang tidak terduga.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error('ErrorBoundary caught error:', error, errorInfo);
  }

  private handleReload = () => {
    window.location.reload();
  };

  render(): ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    let friendlyDetail = this.state.errorMessage;
    try {
      const parsed = JSON.parse(this.state.errorMessage) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && typeof parsed.error === 'string') {
        friendlyDetail = `${parsed.error}${parsed.path ? ` (${parsed.operationType ?? 'op'}: ${parsed.path})` : ''}`;
      }
    } catch {
      // Keep plain message
    }

    return (
      <div className="flex min-h-dvh w-full items-center justify-center bg-[#F6F7F9] p-4 sm:p-6 text-slate-900 dark:bg-[#080A0F] dark:text-[#F3F4F6]">
        <div className="w-full max-w-md rounded-2xl border border-rose-500/30 bg-white p-6 shadow-xl dark:border-rose-500/25 dark:bg-[#0B1221]">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <div>
              <h1 className="font-display text-base font-bold text-slate-900 dark:text-slate-100">
                Terjadi Gangguan Koneksi Data
              </h1>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                BossX Master Access Validator
              </p>
            </div>
          </div>

          <p className="mt-4 rounded-xl border border-slate-200/80 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-700 break-words dark:border-[#1E293B] dark:bg-[#0E1729] dark:text-slate-300">
            {friendlyDetail}
          </p>

          <button
            type="button"
            onClick={this.handleReload}
            className="mt-5 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-4 text-xs font-semibold text-white hover:bg-cyan-500 dark:bg-[#00E5FF] dark:text-slate-950 dark:hover:bg-[#33ECFF] transition-colors"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Muat Ulang Aplikasi</span>
          </button>
        </div>
      </div>
    );
  }
}
