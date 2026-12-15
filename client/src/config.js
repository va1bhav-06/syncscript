export const API_URL =
  import.meta.env.VITE_API_URL || "http://localhost:5000";

export const WS_URL =
  import.meta.env.VITE_WS_URL || "ws://localhost:5000/yjs";

export const socketConfig = {
  url: API_URL,
  reconnection: true,
  reconnectionAttempts: 8,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
};

export const USER_COLORS = [
  "#6366f1",
  "#ec4899",
  "#10b981",
  "#f59e0b",
  "#06b6d4",
  "#8b5cf6",
  "#ef4444",
  "#14b8a6",
];

export const DOCUMENT_TEMPLATES = [
  {
    id: "blank",
    label: "Blank Document",
    title: "Untitled Document",
    description: "Start from a clean collaborative canvas",
    content: "",
  },
  {
    id: "meeting",
    label: "Meeting Notes",
    title: "Team Sync — Meeting Notes",
    description: "Agenda, discussion bullets, and action items",
    content: `# Team Sync — Meeting Notes

## Attendees
- Add participants here

## Agenda
1. Project status & blockers
2. Architecture decisions
3. Next sprint priorities

## Action Items
- [ ] Share architecture doc with team
- [ ] Finalize API contracts
- [ ] Review test coverage
`,
  },
  {
    id: "spec",
    label: "Technical Design Doc",
    title: "RFC: System Architecture",
    description: "Problem statement, design goals, and tradeoffs",
    content: `# RFC: System Architecture

## Context & Problem Statement
Describe the problem being solved and why it matters now.

## Goals
- Sub-50ms collaborative sync latency
- Conflict-free offline editing via CRDTs

## Proposed Design
\`\`\`
Client (Yjs + IndexedDB) <--> WebSocket Server <--> MongoDB Persistence
\`\`\`

## Tradeoffs & Open Questions
> Document key tradeoffs here for team review.
`,
  },
];
