# Sygkro

## Project Identity

Sygkro is an Inventory Management & Catering System for authorized university staff, managers, and administrators. Prioritize reliable, traceable, secure, maintainable, and usable inventory workflows.

## Architecture and Technology

The web application lives in `webapp`. React and TypeScript start in `src/main.tsx` and build with Vite and Tailwind CSS.

Supabase provides PostgreSQL, Auth, role-based policies, and inventory RPCs. Supabase Edge Functions support user administration and shortage email delivery through Bird.

Use the Node test runner, the TypeScript check exposed as `npm run lint`, and `npm run build`.

## Agency Agents Operating Instructions

Agency Agents are installed as custom Codex agents, not skills. Their configurations are located in `~/.codex/agents/` as `.toml` files.

### Mandatory Agent Utilization

**Agency Agents MUST be utilized for every development task when installed, recognized, and supported by the Codex runtime.**

Codex is responsible for autonomously evaluating each task and selecting the most appropriate agent or combination of agents based on the task's requirements, complexity, dependencies, risks, and available capabilities.

Agent selection must not be restricted to predefined roles, categories, or arbitrary numerical limits.

### Autonomous Agent Selection and Execution

1. Before implementation, discover and evaluate the available custom Agency Agents and their configurations.
2. Analyze the requested task to determine the necessary expertise, dependencies, risks, and execution strategy.
3. Select the most appropriate available agent or combination of agents based on their actual capabilities.
4. Delegate work using Codex's native multi-agent capabilities.
5. Determine whether sequential or parallel execution is most efficient based on task dependencies and potential conflicts.
6. Coordinate work across agents and establish distinct file ownership when parallel modifications are necessary.
7. Integrate agent contributions and conduct appropriate validation before completion.
8. Reevaluate agent selection if new requirements, dependencies, or complications emerge.

Codex has full discretion over agent selection, delegation strategy, and the number of agents required.

### Efficiency and Resource Optimization

- Optimize for correctness, security, maintainability, execution efficiency, and token consumption.
- Minimize unnecessary agent spawning, redundant exploration, repeated analysis, and coordination overhead.
- Use additional agents only when their contributions improve the quality, reliability, or efficiency of the task.
- Parallelize independent work when doing so provides meaningful benefits.
- Avoid conflicting modifications to the same files.
- Scale delegation according to actual task complexity.
- Do not compromise required functionality, security, or validation solely to reduce token usage.
- Mandatory agent utilization takes precedence over token optimization when suitable agents are available.

### Enforcement and Fallback Rules

- **At least one suitable Agency Agent MUST be invoked for every development task when custom-agent invocation is supported.**
- Do not bypass available agents solely because a task appears simple.
- Do not assume agent names, capabilities, or responsibilities without inspecting their configurations.
- Do not search for or attempt to invoke an "Agency Agents skill."
- Do not report Agency Agents as unavailable merely because no corresponding `SKILL.md` exists.
- Confirm that installed custom agents are recognized and callable by the current Codex runtime.
- Do not simulate or falsely claim custom-agent execution.
- If custom-agent invocation is technically unavailable, proceed with the primary Codex agent and briefly explain the limitation.
- Repository instructions do not override runtime restrictions, security boundaries, or required user approvals.

### Completion Requirements

Before completing a development task:

1. Confirm that Agency Agents were utilized, or briefly identify why native delegation was unavailable.
2. Complete the requested implementation and execute relevant validation.
3. Provide a concise summary of changes, test results, and material blockers.
4. Do not generate unnecessary reports, audit files, documentation, or agent-selection logs unless explicitly requested.

## Code Quality Standards

Follow existing conventions, prefer strict typing, reuse existing components and services, and keep presentation, business rules, and persistence separate.

Prefer cohesive functions and existing dependencies. Use environment variables for configuration and keep credentials and privileged Supabase keys out of browser code.

## Security Standards

Enforce authorization at the trusted service or database boundary. Validate inputs, use least privilege, and derive authoritative audit identities from authenticated context.

Preserve audit integrity and keep sensitive information out of responses and logs.

## Database Standards

Use version-controlled, additive migrations. Preserve existing data and ledger history. Obtain explicit approval before rewriting history.

Keep balance and ledger mutations atomic and document migration and deployment steps.

For the existing cloud-hosted Supabase environment:

- Use the configured Supabase MCP connection for authorized inspection and diagnostics.
- Respect the connection's read-only restrictions.
- Generate version-controlled migrations for database changes.
- Do not execute destructive SQL or modify hosted data without explicit authorization.
- Do not assume a local Supabase or Docker environment exists.
- Never expose database credentials, API secrets, or privileged keys.

## UI and UX Standards

Preserve charcoal and black surfaces, the `#FFCC00` accent, and existing semantic colors.

Support desktop and mobile, labeled fields, visible focus, inline validation, sufficient contrast, keyboard interaction, and readable tables.

Avoid unnecessary visual redesigns when implementing targeted changes.

## Testing and Definition of Done

Run relevant unit, integration, database, authorization, and regression checks.

Run the type check, lint, and build where available and appropriate.

Prefer targeted checks for minor changes and broader regression testing for substantial changes.

Report what actually ran and disclose any validation gaps.

## Codex Model and Agent Selection

Codex must autonomously evaluate the task and determine the most appropriate available Agency Agents and execution strategy.

Use stronger available reasoning for architecture, security, database migrations, and cross-service debugging. Prefer efficient available execution for localized UI, documentation, straightforward refactors, and simple tests.

Model selection recommendations guide manual or runtime configuration and do not automatically change Codex's selected model.

Agent utilization is mandatory when supported, but the selection, quantity, coordination, and division of responsibilities remain at Codex's discretion.

## Change Management

Inspect the working tree before editing.

Keep changes reviewable and preserve unrelated work and established behavior.

Document unresolved decisions and report exact changed files when relevant.

Obtain explicit authorization before committing, pushing, or deploying.