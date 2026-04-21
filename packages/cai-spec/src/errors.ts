/**
 * CAI error taxonomy. Every error thrown by a compliant adapter inherits
 * from `CaiError` and carries a stable `code` + the originating `op`.
 */

export type CaiErrorCode =
  | 'INIT_FAILED'
  | 'SHUTDOWN_FAILED'
  | 'INVOKE_FAILED'
  | 'STREAM_FAILED'
  | 'RUN_FAILED'
  | 'RUN_NOT_FOUND'
  | 'MEMORY_READ_FAILED'
  | 'MEMORY_WRITE_FAILED'
  | 'TOOL_REGISTRATION_FAILED'
  | 'WEBHOOK_EMIT_FAILED'
  | 'ADAPTER_TIMEOUT'
  | 'ADAPTER_UNSUPPORTED'
  | 'INVALID_HANDLE'
  | 'INVALID_INPUT';

export class CaiError extends Error {
  readonly code: CaiErrorCode;
  readonly op: string;
  readonly details: Record<string, unknown> | undefined;

  constructor(
    code: CaiErrorCode,
    op: string,
    message: string,
    details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'CaiError';
    this.code = code;
    this.op = op;
    this.details = details;
  }
}

export class InitError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('INIT_FAILED', 'runtime.init', message, details);
    this.name = 'InitError';
  }
}

export class ShutdownError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('SHUTDOWN_FAILED', 'runtime.shutdown', message, details);
    this.name = 'ShutdownError';
  }
}

export class InvokeError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('INVOKE_FAILED', 'agent.invoke', message, details);
    this.name = 'InvokeError';
  }
}

export class StreamError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('STREAM_FAILED', 'agent.stream', message, details);
    this.name = 'StreamError';
  }
}

export class RunFailedError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('RUN_FAILED', 'agent.run', message, details);
    this.name = 'RunFailedError';
  }
}

export class RunNotFoundError extends CaiError {
  constructor(runId: string, details?: Record<string, unknown>) {
    super('RUN_NOT_FOUND', 'run.status', `Run not found: ${runId}`, { ...details, runId });
    this.name = 'RunNotFoundError';
  }
}

export class MemoryError extends CaiError {
  constructor(op: 'memory.get' | 'memory.set', message: string, details?: Record<string, unknown>) {
    super(op === 'memory.get' ? 'MEMORY_READ_FAILED' : 'MEMORY_WRITE_FAILED', op, message, details);
    this.name = 'MemoryError';
  }
}

export class ToolRegistrationError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('TOOL_REGISTRATION_FAILED', 'tool.register', message, details);
    this.name = 'ToolRegistrationError';
  }
}

export class WebhookEmitError extends CaiError {
  constructor(message: string, details?: Record<string, unknown>) {
    super('WEBHOOK_EMIT_FAILED', 'webhook.emit', message, details);
    this.name = 'WebhookEmitError';
  }
}

export class AdapterTimeoutError extends CaiError {
  constructor(op: string, timeoutMs: number, details?: Record<string, unknown>) {
    super(
      'ADAPTER_TIMEOUT',
      op,
      `${op} exceeded ${timeoutMs}ms timeout`,
      { ...details, timeoutMs },
    );
    this.name = 'AdapterTimeoutError';
  }
}

export class AdapterUnsupportedError extends CaiError {
  constructor(op: string, reason: string, details?: Record<string, unknown>) {
    super('ADAPTER_UNSUPPORTED', op, `${op} unsupported on this adapter: ${reason}`, details);
    this.name = 'AdapterUnsupportedError';
  }
}

export class InvalidHandleError extends CaiError {
  constructor(op: string, details?: Record<string, unknown>) {
    super('INVALID_HANDLE', op, `Invalid or stale runtime handle`, details);
    this.name = 'InvalidHandleError';
  }
}

export class InvalidInputError extends CaiError {
  constructor(op: string, message: string, details?: Record<string, unknown>) {
    super('INVALID_INPUT', op, message, details);
    this.name = 'InvalidInputError';
  }
}
