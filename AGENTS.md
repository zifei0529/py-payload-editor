# Agent Guidance for py-payload-editor

This document provides essential information for AI agents working on this repository. It covers build commands, code style, and project conventions.

## Project Overview

py-payload-editor is a web application for editing PY file `base_payload` content. It's built with:
- **Frontend**: React 18 + TypeScript + Vite + Tailwind CSS
- **Backend**: Python FastAPI server (optional)
- **Database**: Supabase (PostgreSQL)
- **Package Manager**: pnpm (primary) / npm

## Build, Lint, and Test Commands

### Development
```bash
pnpm dev        # Start development server (port 5173)
```

### Build
```bash
pnpm build      # Build for development
pnpm build:prod # Build for production (sets BUILD_MODE=prod)
pnpm preview    # Preview production build locally
```

### Code Quality
```bash
pnpm lint       # Run ESLint on all files
```

### Dependency Management
```bash
pnpm install-deps  # Install dependencies with offline preference
pnpm clean         # Clean node_modules and pnpm store
```

### Running Single Test
**Note**: This project currently doesn't have a test framework configured. If adding tests, consider:
- **Vitest** (recommended for Vite projects): `pnpm test` or `pnpm test:single <test-file>`
- **Jest**: `pnpm test -- <test-file>`
- **Playwright**: Already installed as dependency for potential E2E tests

### Backend (Python)
```bash
cd backend
pip install -r requirements.txt  # Install FastAPI, uvicorn
python python_server.py          # Start on http://localhost:8000
```

## Code Style Guidelines

### TypeScript/JavaScript
- **Module System**: ES modules (ESM) with `.ts`/`.tsx` extensions
- **Import Order**: 
  1. React imports
  2. Third-party libraries (lucide-react, @radix-ui, etc.)
  3. Internal components/hooks
  4. CSS/static files
  5. Types/interfaces
- **Path Aliases**: Use `@/*` for `./src/*` (configured in tsconfig.json)
  ```typescript
  import { cn } from '@/lib/utils';  // Good
  import { cn } from '../../../lib/utils';  // Avoid
  ```

### TypeScript Configuration
- **Strict Mode**: Disabled (`strict: false`) for flexibility
- **Key Rules Disabled**:
  - `noImplicitAny: false`
  - `noUnusedLocals: false`
  - `noUnusedParameters: false`
  - `noImplicitReturns: false`
  - `@typescript-eslint/no-unused-vars: 'off'`
  - `@typescript-eslint/no-explicit-any: 'off'`
- **Use Explicit Types**: Still encouraged despite relaxed rules

### React Components
- **Function Components**: Preferred over class components
- **Error Boundaries**: Use `ErrorBoundary` component from `@/components/ErrorBoundary`
- **Hooks**: Custom hooks in `@/hooks` directory, use `use` prefix
- **Props**: Define interfaces for component props
  ```typescript
  interface ButtonProps {
    variant?: 'default' | 'destructive' | 'outline';
    children: React.ReactNode;
  }
  
  export function Button({ variant = 'default', children }: ButtonProps) {
    return <button className={cn('button', `button-${variant}`)}>{children}</button>;
  }
  ```

### Styling
- **Tailwind CSS**: Primary styling approach
- **Utility Function**: Use `cn()` from `@/lib/utils` for conditional classes
  ```typescript
  import { cn } from '@/lib/utils';
  
  <div className={cn('base-class', isActive && 'active-class', className)}>
  ```
- **CSS Modules**: Not used; prefer Tailwind utilities
- **Responsive Design**: Use `useIsMobile()` hook for mobile detection

### Error Handling
- **React Errors**: Wrap components in `ErrorBoundary`
- **API Errors**: Implement try-catch with user-friendly messages
- **Validation**: Use Zod for form validation (already installed)

### Naming Conventions
- **Files**: kebab-case for non-component files (`use-mobile.tsx`), PascalCase for components (`ErrorBoundary.tsx`)
- **Components**: PascalCase
- **Functions/Variables**: camelCase
- **Types/Interfaces**: PascalCase, no `I` prefix
- **Constants**: UPPER_SNAKE_CASE for environment/config values

### ESLint Rules
Enabled rules (from eslint.config.js):
- React Hooks rules (`react-hooks/exhaustive-deps`, etc.)
- `react-refresh/only-export-components`: Warns on non-component exports

Disabled rules:
- `@typescript-eslint/no-unused-vars`: Off
- `@typescript-eslint/no-explicit-any`: Off

### Formatting
- No Prettier config found; follow existing code patterns
- **Indentation**: 2 spaces
- **Semicolons**: Yes (visible in code samples)
- **Quotes**: Single quotes for JS/TS, double for JSX
- **JSX**: Multi-line props on separate lines
- **Line Length**: No explicit limit; use reasonable breaks

## Project Structure

```
src/
├── components/     # Reusable React components
│   └── ErrorBoundary.tsx
├── hooks/         # Custom React hooks
│   └── use-mobile.tsx
├── lib/           # Utilities and helpers
│   └── utils.ts
├── App.tsx        # Main application component
├── App.css        # Global styles
├── index.css      # Tailwind imports
├── main.tsx       # Application entry point
├── supabase.ts    # Supabase client configuration
└── vite-env.d.ts  # Vite type definitions
```

## Environment Variables

Required in `.env`:
```env
VITE_SUPABASE_URL=your_supabase_project_url
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

## Supabase Integration

- Table: `loras` (LoRA database)
- Authentication: Email/password with Supabase Auth
- Row Level Security: Disabled for public access
- Admin check: `ADMIN_EMAILS` array in `App.tsx`

## Python Backend

- **Location**: `backend/python_server.py`
- **Framework**: FastAPI with Uvicorn
- **Purpose**: Execute Python scripts from frontend
- **API Endpoint**: `http://localhost:8000/execute`

## Development Workflow

1. **Start development**: `pnpm dev`
2. **Start backend** (if needed): `cd backend && python python_server.py`
3. **Code changes**: Follow style guidelines above
4. **Lint**: `pnpm lint` before committing
5. **Build**: `pnpm build` to verify production build

## Agent-Specific Notes

### When Adding Features
1. Check if related functionality exists in `App.tsx` (main component)
2. Use existing component patterns (Radix UI, Tailwind classes)
3. Update `ADMIN_EMAILS` in `App.tsx` if admin-only feature
4. Consider Supabase integration for data persistence

### When Fixing Bugs
1. Check error boundaries for caught errors
2. Verify Supabase connection and authentication state
3. Test Python execution service connectivity if relevant

### When Refactoring
1. Maintain backward compatibility with existing PY file parsing
2. Preserve existing `base_payload` structure handling
3. Keep Tailwind utility class patterns consistent

### Code Review Checklist
- [ ] Uses `@/` path aliases for internal imports
- [ ] TypeScript types defined for props/state
- [ ] Tailwind classes consolidated with `cn()` utility
- [ ] Error handling for async operations
- [ ] No console.log statements in production code
- [ ] Responsive design considered (mobile/desktop)

## Common Pitfalls

1. **Path Issues**: Always use `@/` alias instead of relative paths
2. **TypeScript Errors**: The config is lenient, but still add types where possible
3. **State Management**: Large state in `App.tsx`; consider extraction if adding complex state
4. **Python Execution**: Ensure backend service is running for execution features

---
*This document generated based on project analysis. Update as project evolves.*