import { EventEmitter } from 'events';

export interface LogEntry {
    ts: string;
    level: 'info' | 'warn' | 'error';
    msg: string;
}

const emitter = new EventEmitter();
const logs: LogEntry[] = [];

export function pushLog(level: LogEntry['level'], msg: string): void {
    const entry: LogEntry = { ts: new Date().toISOString(), level, msg };
    logs.push(entry);
    if (logs.length > 500) logs.shift();
    emitter.emit('log', entry);
}

export function getLogs(): LogEntry[] {
    return logs.slice();
}

export function onLog(handler: (entry: LogEntry) => void): () => void {
    emitter.on('log', handler);
    return () => emitter.off('log', handler);
}
