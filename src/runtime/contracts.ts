export type ExecutionPhase = 'idle' | 'loading' | 'running' | 'success' | 'error' | 'stopped' | 'timeout';

export interface ConsoleExecution {
  backend?: 'browser' | 'server';
  status: 'success' | 'error' | 'stopped' | 'timeout';
  stdout: string;
  stderr: string;
  error?: string;
  durationMs: number;
}

export interface ExecutionSession<Input, Output> {
  run: (input: Input, onPhase: (phase: ExecutionPhase) => void) => Promise<Output>;
  stop: () => void;
  dispose: () => void;
}
