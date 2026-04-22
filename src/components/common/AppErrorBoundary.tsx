import { Component, type ReactNode } from 'react';
import Button from '../ui/Button';

type Props = {
    children: ReactNode;
};

type State = {
    hasError: boolean;
    message: string;
};

export default class AppErrorBoundary extends Component<Props, State> {
    state: State = {
        hasError: false,
        message: ''
    };

    static getDerivedStateFromError(error: Error): State {
        return {
            hasError: true,
            message: error?.message || 'Unexpected runtime error'
        };
    }

    componentDidCatch(error: Error, errorInfo: any) {
        console.error('AppErrorBoundary caught an error:', error, errorInfo);
    }

    private reloadApp = () => {
        window.location.reload();
    };

    render() {
        if (!this.state.hasError) return this.props.children;

        return (
            <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
                <div className="max-w-xl w-full rounded-2xl border border-rose-200 bg-white shadow-lg p-6">
                    <div className="flex items-center gap-3 mb-3">
                        <span className="material-icons-outlined text-rose-600">error</span>
                        <h1 className="text-lg font-black text-slate-900">Workspace Recovered From Crash</h1>
                    </div>
                    <p className="text-sm text-slate-600 mb-2">
                        A runtime error was caught and isolated so the whole app does not break.
                    </p>
                    <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2 mb-4">
                        {this.state.message}
                    </p>
                    <Button onClick={this.reloadApp} size="sm">
                        Reload Workspace
                    </Button>
                </div>
            </div>
        );
    }
}
