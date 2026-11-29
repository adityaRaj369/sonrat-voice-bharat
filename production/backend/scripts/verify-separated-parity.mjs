import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const backendRoot = path.resolve(new URL("..", import.meta.url).pathname);
const originalRoot = "/Users/syright/sonratdashboard";
const clientRoot = "/Users/syright/sonrat-client";

function files(root) {
  const result = [];
  function walk(current) {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === "dist") continue;
      const absolute = path.join(current, entry.name);
      if (entry.isDirectory()) walk(absolute);
      else result.push(path.relative(root, absolute));
    }
  }
  walk(root);
  return result.sort();
}

function assertDirectory(label, source, target, allowedTargetOnly = []) {
  const sourceFiles = new Set(files(source));
  const targetFiles = new Set(files(target));
  const missing = [...sourceFiles].filter((file) => !targetFiles.has(file));
  const unexpected = [...targetFiles].filter((file) => !sourceFiles.has(file) && !allowedTargetOnly.includes(file));
  if (missing.length || unexpected.length) {
    console.error(`${label} parity failed`);
    if (missing.length) console.error(`Missing:\n${missing.join("\n")}`);
    if (unexpected.length) console.error(`Unexpected:\n${unexpected.join("\n")}`);
    return false;
  }
  console.log(`${label}: OK (${sourceFiles.size} source files)`);
  return true;
}

let ok = true;
ok &&= assertDirectory("API source", `${originalRoot}/apps/api/src`, `${backendRoot}/api/src`, [
  "__tests__/company-agent.service.test.ts",
]);
ok &&= assertDirectory("Voice runtime source", `${originalRoot}/apps/voice-runtime/src`, `${backendRoot}/voice-runtime/src`);
ok &&= assertDirectory("Worker source", `${originalRoot}/apps/worker/src`, `${backendRoot}/worker/src`);
ok &&= assertDirectory("Database source", `${originalRoot}/packages/database/src`, `${backendRoot}/database/src`);
ok &&= assertDirectory("Database Prisma", `${originalRoot}/packages/database/prisma`, `${backendRoot}/database/prisma`);
ok &&= assertDirectory("Web source", `${originalRoot}/apps/web/src`, `${clientRoot}/web/src`, [
  "network/README.md",
  "components/auth/AuthShell.tsx",
  "components/dashboard/sidebar/SidebarCollapseToggle.tsx",
  "components/dashboard/sidebar/SidebarFooter.tsx",
  "components/dashboard/sidebar/SidebarHeader.tsx",
  "components/dashboard/sidebar/SidebarNavGroup.tsx",
  "components/dashboard/sidebar/SidebarNavItem.tsx",
  "components/dashboard/sidebar/SidebarSearch.tsx",
  "components/dashboard/sidebar/SidebarSubmenu.tsx",
  "components/dashboard/sidebar/sidebar-config.ts",
  "components/ui/form/FormActions.tsx",
  "components/ui/form/FormField.tsx",
  "components/ui/form/FormSection.tsx",
  "components/ui/form/index.ts",
  "views/agents/components/form/AgentFormStepper.tsx",
  "views/agents/components/form/StepBehavior.tsx",
  "views/agents/components/form/StepIdentity.tsx",
  "views/agents/components/form/StepKnowledgeTools.tsx",
  "views/agents/components/form/StepReview.tsx",
  "views/agents/components/form/StepVoicePersona.tsx",
  "views/agents/components/form/agent-form-defaults.ts",
]);

const originalShared = `${originalRoot}/packages/shared/src`;
const sharedWithoutPrompt = (root) => files(root).filter((file) => !file.startsWith("prompt/"));
for (const [label, target] of [["Backend shared", `${backendRoot}/shared/src`], ["Client shared", `${clientRoot}/shared/src`]]) {
  const expected = new Set(sharedWithoutPrompt(originalShared));
  const actual = new Set(sharedWithoutPrompt(target));
  const missing = [...expected].filter((file) => !actual.has(file));
  if (missing.length) {
    console.error(`${label} parity failed; missing shared files:\n${missing.join("\n")}`);
    ok = false;
  } else {
    console.log(`${label}: OK (${expected.size} non-prompt shared files)`);
  }
}

const clientPrompt = path.join(clientRoot, "shared/src/prompt");
const clientSystemPrompt = path.join(clientRoot, "shared/src/system-prompt");
const hasSourceFiles = (directory) => fs.existsSync(directory) && files(directory).length > 0;
if (hasSourceFiles(clientPrompt) || hasSourceFiles(clientSystemPrompt)) {
  console.error("Client prompt boundary failed: prompt source must exist only in the backend copy");
  ok = false;
} else {
  console.log("Client prompt boundary: OK");
}

const backendSystemPrompt = path.join(backendRoot, "shared/src/system-prompt");
if (!fs.existsSync(backendSystemPrompt)) {
  console.error("Backend prompt boundary failed: backend system-prompt directory is missing");
  ok = false;
} else {
  console.log("Backend prompt boundary: OK");
}

if (!ok) process.exit(1);
console.log("Separated workspace parity verification passed.");
