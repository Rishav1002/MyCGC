import { ErpError } from '@/lib/erp/client';
import type { SyncModuleStatus } from '@/types/portal';

export type ErpErrorCode =
  | 'AUTH_REDIRECT'
  | 'TIMEOUT'
  | 'UPSTREAM_5XX'
  | 'PARSER_EMPTY'
  | 'RATE_LIMITED'
  | 'BAD_REQUEST'
  | 'SIZE_EXCEEDED'
  | 'REDIS_FALLBACK'
  | 'SESSION_STORE_UNAVAILABLE'
  | 'UNKNOWN';

export type CoreErpModule = 'dashboard' | 'attendance' | 'timetable';

export interface ErpTelemetryEvent {
  route: string;
  status: number;
  durationMs: number;
  syncMode?: 'quick' | 'full';
  errorCode?: ErpErrorCode;
  moduleStatus?: Partial<SyncModuleStatus>;
  emptyModule?: CoreErpModule;
}

export function classifyErpError(err: unknown): ErpErrorCode {
  if (err instanceof ErpError) {
    if (err.status === 401 || err.status === 403) return 'AUTH_REDIRECT';
    if (err.status === 504) return 'TIMEOUT';
    if (err.status === 413) return 'SIZE_EXCEEDED';
    if (err.status === 400 || err.status === 422) return 'BAD_REQUEST';
    if (err.status >= 500) return 'UPSTREAM_5XX';
  }
  return 'UNKNOWN';
}

/**
 * Emits strictly non-PII structured JSON telemetry for server API routes.
 * Never logs usernames, studentIds, passwords, cookies, HTML bodies, or IP addresses.
 */
export function logErpEvent(event: ErpTelemetryEvent): void {
  const payload: Record<string, unknown> = {
    ts: new Date().toISOString(),
    service: 'my-cgc-erp',
    route: event.route,
    status: event.status,
    durationMs: Math.max(0, Math.round(event.durationMs)),
    ...(event.syncMode ? { syncMode: event.syncMode } : {}),
    ...(event.errorCode ? { errorCode: event.errorCode } : {}),
    ...(event.emptyModule ? { emptyModule: event.emptyModule } : {}),
    ...(event.moduleStatus ? { moduleStatus: event.moduleStatus } : {}),
  };

  const line = JSON.stringify(payload);
  if (event.emptyModule || event.errorCode || event.status >= 500) {
    console.warn(line);
  } else {
    console.info(line);
  }
}
