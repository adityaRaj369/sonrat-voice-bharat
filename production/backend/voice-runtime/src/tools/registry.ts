import { AGENT_TOOLS } from "@sonrat/shared";

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  internalPath: string;
  method?: "POST" | "PUT";
}
export const DEFAULT_TOOLS: ToolDefinition[] = AGENT_TOOLS.map((tool) => ({
  ...tool,
  internalPath: "/voice/calls/:callId/tools/:toolName",
}));

export class ToolRegistry {
  private tools = new Map<string, ToolDefinition>();
  constructor(defs: ToolDefinition[] = DEFAULT_TOOLS) {
    for (const def of defs) this.tools.set(def.name, def);
  }
  get(name: string) {
    return this.tools.get(name);
  }
  list() {
    return [...this.tools.values()];
  }
  toAiTools(enabledNames: string[] = []) {
    return this.list()
      .filter((tool) => enabledNames.includes(tool.name))
      .map(({ name, description, parameters }) => ({ name, description, parameters }));
  }
}
