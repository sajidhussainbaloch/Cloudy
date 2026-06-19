<div align="center">
  <img src="https://img.shields.io/badge/Electron-35.6-47848f?logo=electron" alt="Electron">
  <img src="https://img.shields.io/badge/React-19-61dafb?logo=react" alt="React">
  <img src="https://img.shields.io/badge/TypeScript-5.8-3178c6?logo=typescript" alt="TypeScript">
  <img src="https://img.shields.io/badge/Vite-6.3-646cff?logo=vite" alt="Vite">
  <img src="https://img.shields.io/badge/Claude_Code-2.1-d97706" alt="Claude Code">
</div>

<br>

# ☁️ Cloudy

**Desktop AI coding assistant powered by Claude Code with multi-provider support — free to use.**

Cloudy wraps the Claude Code CLI in a professional desktop GUI. It connects to **any LLM provider** (DeepSeek, OpenRouter, Groq, Ollama, and more) through a local proxy that translates API formats in real-time. All of Claude Code's agentic power — file editing, bash execution, code search, MCP servers, skills, sub-agents — runs on your machine through a beautiful, animated UI.

<p align="center">
  <img src="https://img.shields.io/badge/phase-8%2F15%20complete-blueviolet" alt="Progress">
  <img src="https://img.shields.io/badge/license-MIT-green" alt="License">
</p>

---

## Architecture

```
┌──────────────────────────────────────────────────────┐
│                  CLOUDY (Electron)                    │
│                                                       │
│  ┌─────────┐  ┌──────────────────┐  ┌──────────────┐ │
│  │ Sidebar │  │   Chat Panel     │  │ File Editor  │ │
│  │ Sessions│  │   - streaming    │  │ + Diff View  │ │
│  │ Files   │  │   - tool cards   │  │ + Terminal   │ │
│  │ Models  │  │   - thinking     │  │               │ │
│  └─────────┘  └────────┬─────────┘  └──────────────┘ │
│                        │                              │
│            ┌───────────▼───────────┐                  │
│            │  Persistent Claude     │                  │
│            │  Process (bidirectional│                  │
│            │  stdin/stdout stream)  │                  │
│            └───────────┬───────────┘                  │
│                        │                              │
│            ┌───────────▼───────────┐                  │
│            │  LOCAL PROXY (:3456)  │                  │
│            │  Anthropic ↔ OpenAI   │──► DeepSeek       │
│            │  format converter     │──► OpenRouter     │
│            │                      │──► Groq           │
│            └──────────────────────┘──► Ollama (local) │
│                                                       │
│            ┌──────────────────────┐                   │
│            │  SQLite (local DB)   │                   │
│            │  + Supabase (cloud)  │                   │
│            └──────────────────────┘                   │
└──────────────────────────────────────────────────────┘
```

**How it's free**: Claude Code CLI is a free binary. It runs locally. The ONLY network call is the LLM inference request, which we redirect through a local proxy to YOUR free API keys (DeepSeek gives free credits, OpenRouter has free models, Ollama runs 100% offline).

---

## Features

### Core
- **Persistent Claude session** — one Claude process per app session, near-instant follow-ups
- **Multi-turn context** — Claude remembers your entire conversation
- **Real-time streaming** — token-by-token display with blinking cursor
- **All Claude Code tools** — Bash, Read, Write, Edit, Glob, Grep, WebSearch, WebFetch, sub-agents

### Provider System
- **20+ pre-configured providers** — DeepSeek, OpenAI, Mistral, Groq, OpenRouter, Ollama, LM Studio, Together AI, and more
- **Live model switching** — change model from dropdown without restart
- **Vision-aware** — non-vision models disable image upload automatically
- **Proxy engine** — translates Anthropic Messages API ↔ OpenAI Chat Completions format

### UI (Claude Code Desktop style)
- **Animated mascot** — AI blob with 6 states (idle, thinking, responding, sleeping, error, greeting)
- **Thinking panel** — pulse animation with progress bar during AI processing
- **Tool cards** — each tool call shown with icon, command, output, expandable result
- **Code blocks** — syntax highlighting, line numbers, language badges, copy button
- **Bash styling** — `$` commands in green, output lines in muted gray
- **File change indicators** — `+12 -3` badges with accept button
- **Exchange separators** — dashed lines between conversation turns
- **Collapsible sidebar** — sessions, files, models sections
- **xterm.js terminal** — embedded terminal panel (Ctrl + `)
- **Monaco editor** — push-to-open code viewer/diff editor
- **Window controls** — native Windows minimize/maximize/close
- **Easter eggs** — `/matrix`, `/cyber`, `/clean`, `/hello`, `/sleep`

### Data & Sync
- **Local SQLite** — all conversations saved locally (pure JS, no native deps)
- **Supabase cloud sync** — optional email/password auth, auto-sync to cloud
- **Session management** — create, resume, delete sessions from sidebar
- **Cross-device** — login on any machine, pull all conversations

---

## Quick Start

### Prerequisites
- **Node.js** 18+ and npm
- **Claude Code CLI** — [install](https://docs.anthropic.com/en/docs/claude-code/overview) or run `irm https://claude.ai/install.ps1 | iex` (Windows)
- **A free LLM API key** — sign up at [platform.deepseek.com](https://platform.deepseek.com) (free credits)

### Install

```bash
git clone https://github.com/YOUR_USERNAME/cloudy.git
cd cloudy
npm install
```

### Configure

Create a `.env` file in the project root:

```env
DEEPSEEK_API_KEY=sk-your-deepseek-api-key

# Optional: Supabase cloud sync
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_ANON_KEY=eyJhbGciOiJIUzI1NiIs...
```

### Run

```bash
npm run dev      # Development mode (Vite HMR + Electron)
npm start        # Production mode
npm run build    # Build for distribution
```

---

## Commands

| Command | Action |
|---|---|
| `npm run dev` | Start dev mode (Vite + Electron with hot reload) |
| `npm start` | Run production build |
| `npm run build` | Build renderer + main process |
| `npm run typecheck` | TypeScript type checking |
| `npm run package` | Package for distribution |

---

## Tech Stack

| Layer | Technology |
|---|---|
| **Desktop shell** | Electron 35 |
| **Frontend** | React 19, TypeScript 5.8 |
| **Bundler** | Vite 6 |
| **Markdown** | react-markdown + remark-gfm |
| **Code editor** | Monaco Editor |
| **Terminal** | xterm.js |
| **Local DB** | sql.js (SQLite in pure JS) |
| **Cloud sync** | Supabase |
| **Claude Code** | CLI v2.1+ with bidirectional JSON streaming |
| **Proxy** | Custom Node.js HTTP server — Anthropic ↔ OpenAI translation |

---

## Project Structure

```
cloudy/
├── src/
│   ├── main/                    # Electron main process
│   │   ├── index.ts             # App entry, IPC handlers, lifecycle
│   │   ├── preload.ts           # Context bridge (secure renderer API)
│   │   ├── claude.ts            # Claude CLI detection, spawn, streaming
│   │   ├── session.ts           # Persistent Claude session (bidirectional)
│   │   ├── db.ts                # Local SQLite database layer
│   │   ├── supabase.ts          # Cloud sync service
│   │   └── proxy/               # Anthropic ↔ OpenAI proxy engine
│   │       ├── server.ts        # HTTP server on :3456
│   │       ├── converter.ts     # Format translator + SSE
│   │       ├── types.ts         # API type definitions
│   │       └── index.ts         # Barrel export
│   └── renderer/                # React frontend
│       ├── index.html           # Entry HTML with CSP
│       ├── main.tsx             # React root
│       ├── App.tsx              # Main app component (layout + state)
│       ├── App.css              # Layout styles
│       ├── styles/
│       │   ├── theme.css        # Design system (colors, animations, fonts)
│       │   └── global.css       # Base resets
│       ├── types/
│       │   └── chat.ts          # Message, ContentBlock, StreamEvent types
│       └── components/
│           ├── Chat.tsx          # Legacy chat (deprecated in favor of App.tsx)
│           ├── MessageList.tsx   # Message rendering (code, tools, thinking)
│           ├── MessageInput.tsx  # Text input component
│           ├── Chat.css          # Message + tool + code styles
│           ├── effects/
│           │   └── MatrixRain.tsx # Matrix rain easter egg
│           └── layout/
│               ├── Titlebar.tsx      # Top bar with mascot, status dot, window controls
│               ├── Mascot.tsx        # Animated AI blob (SVG, 6 states)
│               ├── Sidebar.tsx       # Sessions, files, models sidebar
│               ├── ChatPanel.tsx     # Thinking panel animation
│               ├── ChatToolbar.tsx   # Model, mode, directory toolbar
│               ├── InputBar.tsx      # Two-row input with mode toggle
│               ├── EditorPanel.tsx   # Monaco editor + diff viewer
│               ├── TerminalPanel.tsx # xterm.js terminal
│               ├── StatusBar.tsx     # Bottom status bar
│               └── SupabaseSettings.tsx # Cloud sync modal
├── .env                          # API keys (gitignored)
├── .gitignore
├── package.json
├── tsconfig.json
├── tsconfig.main.json
├── tsconfig.renderer.json
├── vite.config.ts
├── plan.txt                      # Initial project plan
└── ui update.txt                 # UI/UX design specification
```

---

## Phase Progress

| # | Phase | Status |
|---|---|---|
| P1 | Project Scaffold | ✅ |
| P2 | Chat UI | ✅ |
| P3 | Proxy Engine | ✅ |
| P4 | Claude CLI Integration | ✅ |
| P5 | Streaming & Rich Output | ✅ |
| P6 | Persistent Claude Session | ✅ |
| P7 | Professional UI Redesign | ✅ |
| P8 | Chat History & Sessions (SQLite + Supabase) | ✅ |
| P9 | Permission & Tool Control UI | ⬜ |
| P10 | Provider & Model Management | ⬜ |
| P11 | MCP Server Management | ⬜ |
| P12 | Skills & CLAUDE.md Editor | ⬜ |
| P13 | Hooks System | ⬜ |
| P14 | Browser Preview & Element Selection | ⬜ |
| P15 | Polish & Distribution | ⬜ |

---

## Contributing

This is a personal project. Feel free to fork and experiment.

---

## License

MIT
