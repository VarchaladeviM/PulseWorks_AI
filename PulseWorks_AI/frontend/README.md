# PulseWorks AI

A React + Vite workspace dashboard with task management, analytics, settings, and a safe public API demo.

## Run locally
1. Open a terminal in this folder (`pulseworks-ai`).
2. Install dependencies: `npm install`
3. Start the development server: `npm run dev`
4. Open the local URL printed by Vite (usually http://localhost:5173).

Use `npm run build` to create a production build.

## Included
- Dashboard, Tasks, Analytics, and Settings navigation (also supports browser hash navigation).
- Zod-validated task creation and browser-local persistence.
- Analytics calculated from the current task list.
- Settings saved in localStorage.
- Optional import of five sample todos from JSONPlaceholder.

## External API safety
The sample integration makes a read-only HTTPS GET request to the fixed public endpoint `https://jsonplaceholder.typicode.com/todos?_limit=5`. It sends no credentials or personal data, uses an 8-second timeout, checks the HTTP response and response shape, limits the imported records, and displays loading/error states. Imported items are treated as demo data. No API key is required.
