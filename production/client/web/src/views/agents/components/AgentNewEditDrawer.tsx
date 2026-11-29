"use client";
import { useAgent } from "@/hooks/use-agents";
import type { Agent } from "@/lib/types";
import { AgentConfigurationForm } from "./AgentConfigurationForm";
export type AgentNewEditDrawerProps = {
  agent: Agent | null;
  agentId?: string | null;
  onClose?: (result?: { refresh?: boolean }) => void;
  onDelete?: (agent: Agent) => void;
};
export default function AgentNewEditDrawer({
  agent,
  agentId,
  ...props
}: AgentNewEditDrawerProps) {
  const query = useAgent(agent?.id || agentId || "");
  if (query.isPending) return <p className="p-5 text-sm">Loading agent...</p>;
  if (query.isError || !query.data)
    return (
      <div role="alert" className="p-5 text-sm text-red-700">
        Unable to load agent.
        <button
          type="button"
          className="ml-3 underline"
          onClick={() => void query.refetch()}
        >
          Retry
        </button>
      </div>
    );
  return <AgentConfigurationForm key={query.data.id} agent={query.data} {...props} />;
}
