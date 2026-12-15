/** Minimal structural types of the DSH Host services this plugin consumes. */
export interface SessionLike {
    readonly id: string;
    readonly header?: {
        readonly cwd?: string;
        readonly agentPreset?: string;
    };
}
export interface AgentLike {
    readonly id: string;
    readonly session: SessionLike;
    readonly status: 'idle' | 'running';
    steer(message: unknown): void;
    followup(message: unknown): void;
    send(message: unknown, target: 'next-turn' | 'next-step', wakeup: boolean): void;
}
export interface ResolveAgentError {
    readonly code?: string;
    readonly message?: string;
}
export type ResolveAgentResult = {
    readonly agent: AgentLike;
} | {
    readonly error: ResolveAgentError;
};
export interface ScheduledTaskLike {
    readonly id?: string;
    readonly record?: {
        readonly id?: string;
    };
}
export interface WorkspaceLike {
    readonly id?: string;
    readonly path?: string;
    readonly title?: string;
    readonly sessionIds: readonly string[];
}
export interface ConfigEditorLike {
    entries?(): readonly unknown[];
    edit(entry: unknown, change: (current: Record<string, unknown>, inherited: Record<string, unknown>) => Record<string, unknown>): Promise<void>;
}
export interface SessionCreateRequestLike {
    readonly workspaceId?: string;
    readonly cwd?: string;
    readonly sessionId?: string;
    readonly agentPreset?: string;
}
export interface SessionCreateValueLike {
    readonly sessionId: string;
    readonly agentPreset?: string;
}
export interface SessionPromptRequestLike {
    readonly requestId: string;
    readonly sessionId: string;
    readonly mode: 'queue' | 'steer';
    readonly content: readonly {
        readonly type: 'text';
        readonly text: string;
    }[];
    readonly clientTimeZone?: string;
}
export interface SystemPromptSection {
    name: string;
    order: number;
    text: string | ((context: {
        agent?: AgentLike;
    }) => string);
}
export interface RelayContext {
    readonly agents: {
        get(id: string): AgentLike | undefined;
        list(): AgentLike[];
    };
    readonly sessions: {
        flush(session: unknown): Promise<boolean>;
    };
    readonly sessionController: {
        resolveAgent(sessionId: string): Promise<ResolveAgentResult>;
        create?(request: SessionCreateRequestLike): Promise<SessionCreateValueLike>;
        rename?(request: {
            sessionId: string;
            title: string;
        }): Promise<unknown>;
        prompt?(request: SessionPromptRequestLike, signal: AbortSignal): Promise<unknown>;
    };
    readonly schedule: {
        create(request: unknown, actorSessionId?: string, signal?: AbortSignal): Promise<ScheduledTaskLike>;
        edit?(request: unknown, actorSessionId?: string, signal?: AbortSignal): Promise<unknown>;
    };
    readonly workspaceRegistry?: {
        readonly archivedSessionIds?: readonly string[];
        list?(): readonly WorkspaceLike[];
    };
    readonly configEditor?: ConfigEditorLike;
    readonly fiber?: {
        readonly entry?: unknown;
    };
    readonly get?: (name: string) => unknown;
    readonly tools: {
        register(tool: unknown): () => void;
        include(registry: unknown): () => void;
    };
    readonly systemPrompt: {
        section(section: SystemPromptSection): () => void;
    };
    on(event: string, listener: (...args: any[]) => void): () => void;
}
