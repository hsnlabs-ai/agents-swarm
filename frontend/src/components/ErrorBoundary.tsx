import React from "react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: null };
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const errorMessage =
      error instanceof Error ? error.message : "Unexpected application rendering error.";
    return { hasError: true, errorMessage };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    console.error("[HiveErrorBoundary] Uncaught rendering error:", error, errorInfo);
  }

  private handleRecoverToQueen = (): void => {
    window.history.pushState(null, "", "/hive/queen");
    this.setState({ hasError: false, errorMessage: null }, () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
  };

  private handleHardReload = (): void => {
    window.location.assign("/hive/queen");
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="hf-error-boundary-shell">
          <div role="alert" className="hf-error-boundary-card">
            <div className="hf-error-boundary-eyebrow">HIVE WORKSPACE RECOVERY</div>
            <h1 className="hf-error-boundary-title">A chamber rendering fault occurred</h1>
            <p className="hf-error-boundary-desc">
              The interface encountered an unexpected rendering exception. Your active honeycomb
              ledger and garden state on the local server remain intact.
            </p>
            {this.state.errorMessage && (
              <pre className="hf-error-boundary-code">{this.state.errorMessage}</pre>
            )}
            <div className="hf-error-boundary-actions">
              <button
                type="button"
                className="hf-btn primary"
                onClick={this.handleRecoverToQueen}
              >
                Return to Queen&apos;s Chamber
              </button>
              <button
                type="button"
                className="hf-btn"
                onClick={this.handleHardReload}
              >
                Reload Application
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
