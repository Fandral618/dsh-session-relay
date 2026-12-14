/**
 * Minimal ambient declarations for the DSH peer packages this plugin imports
 * at runtime. The host supplies these modules; we only need enough typing to
 * keep this repository self-contained for `tsc --noEmit`.
 */
declare module '@deepseek-ai/schemastery' {
  export interface Schema {
    default(value: unknown): Schema
    required(): Schema
    min(value: number): Schema
    volatile(): Schema
  }
  export interface Z {
    string(): Schema
    number(): Schema
    boolean(): Schema
    object(shape: Record<string, Schema>): Schema
    array(item: Schema): Schema
  }
  const z: Z
  export default z
}

declare module '@deepseek-ai/dsh-tools' {
  export function defineTool(options: any): any
}

declare module '@deepseek-ai/dsh-tools/pipeline' {
  export class AgentToolRegistry {
    register(tool: unknown): () => void
    set(agent: unknown, names: readonly string[]): void
  }
}

declare module '@deepseek-ai/dsh-llm' {
  export function createUserMessage(input: unknown): unknown
}
