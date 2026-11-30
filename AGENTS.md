# Sygkro

## Project Identity

Sygkro is an Inventory Management & Catering System for authorized university staff, managers, and administrators. Prioritize reliable, traceable, secure, maintainable and usable inventory workflows.

## Architecture and Technology

The web application lives in `webapp`. React and TypeScript start in `src/main.tsx` and build with Vite and Tailwind CSS. Supabase provides PostgreSQL, Auth, role-based policies and inventory RPCs. Supabase Edge Functions support user administration and shortage email delivery through Bird. Use the Node test runner, the TypeScript check exposed as `npm run lint`, and `npm run build`.

## Agency Agents Operating Instructions

For substantial work, analyze the request, discover installed agent capabilities, map dependencies, and plan coordinated stages. Use the Agency Agents skill when available and applicable. Assign independent specialist analysis, implementation or verification where useful. Give editors distinct file ownership and integrate their work before validating and reporting results and open risks. Handle trivial changes directly.

## Code Quality Standards

Follow existing conventions, prefer strict typing, reuse existing components and services, and keep presentation, business rules and persistence separate. Prefer cohesive functions and existing dependencies. Use environment variables for configuration and keep credentials and privileged Supabase keys out of browser code.

## Security Standards

Enforce authorization at the trusted service or database boundary. Validate inputs, use least privilege, and derive authoritative audit identities from authenticated context. Preserve audit integrity and keep sensitive information out of responses and logs.

## Database Standards

Use version-controlled, additive migrations. Preserve existing data and ledger history. Obtain explicit approval before rewriting history. Keep balance and ledger mutations atomic and document migration and deployment steps.

## UI and UX Standards

Preserve charcoal and black surfaces, the `#FFCC00` accent, and existing semantic colors. Support desktop and mobile, labeled fields, visible focus, inline validation, sufficient contrast, keyboard interaction and readable tables.

## Testing and Definition of Done

Run relevant unit, integration, database, authorization, and regression checks. Run the type check, lint and build where available. Report what actually ran and disclose gaps.

## Codex Model and Agent Selection

Use stronger available reasoning for architecture, security, database migrations and cross-service debugging. Prefer efficient available execution for localized UI, documentation, straightforward refactors and simple tests. Select profiles by responsibility and runtime availability. These recommendations guide manual and runtime selection.

## Change Management

Inspect the working tree before editing. Keep changes reviewable and preserve unrelated work and established behavior. Document unresolved decisions and report exact changed files. Obtain explicit authorization before committing, pushing or deploying.
