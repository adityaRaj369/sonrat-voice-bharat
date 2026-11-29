"use client";
import { AgentConfigurationForm } from "./AgentConfigurationForm";
export type AgentNewCreateDrawerProps = {
  onClose?: (result?: {
    refresh?: boolean;
    openEdit?: boolean;
    agentId?: string;
  }) => void;
};
export default function AgentNewCreateDrawer(props: AgentNewCreateDrawerProps) {
  return <AgentConfigurationForm {...props} />;
}
