import { createServer, type Server } from 'node:http';

import type { OrchestratorStore } from './store.ts';

export function serveDashboard(input: {
  store: OrchestratorStore;
  port: number;
  cwd: string;
  runId?: string;
}): Server {
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
    if (url.pathname === '/events') {
      response.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive'
      });
      const send = () => {
        response.write(`data: ${JSON.stringify(snapshot(input.store, input.runId))}\n\n`);
      };
      send();
      const timer = setInterval(send, 1000);
      request.on('close', () => clearInterval(timer));
      return;
    }

    if (url.pathname === '/api/state') {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify(snapshot(input.store, input.runId), null, 2));
      return;
    }

    response.writeHead(200, { 'Content-Type': 'text/html' });
    response.end(renderDashboardHtml());
  });

  server.listen(input.port);
  return server;
}

function snapshot(store: OrchestratorStore, runId?: string) {
  const runs = store.listRuns();
  const activeRun = runId ? store.getRun(runId) : runs[0] ?? null;
  return {
    runs,
    activeRun,
    tasks: activeRun ? store.listTasks(activeRun.id) : [],
    events: activeRun ? store.listEvents(activeRun.id) : [],
    usage: activeRun ? store.listUsage(activeRun.id) : []
  };
}

function renderDashboardHtml(): string {
  return `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Orchestrator Command Center</title>
  <style>
    :root { color-scheme: light; font-family: Georgia, "Times New Roman", serif; background: #f7f1e6; color: #1d2528; }
    body { margin: 0; background: radial-gradient(circle at top left, #f9d67a 0, transparent 28rem), linear-gradient(135deg, #f7f1e6, #d8eee8); }
    main { max-width: 1180px; margin: 0 auto; padding: 32px; }
    h1 { font-size: clamp(2rem, 5vw, 4.5rem); line-height: .9; margin: 0 0 24px; letter-spacing: -0.06em; }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(260px, 1fr)); gap: 16px; }
    .card { background: rgba(255,255,255,.76); border: 1px solid rgba(29,37,40,.16); box-shadow: 0 18px 50px rgba(29,37,40,.12); padding: 18px; border-radius: 24px; backdrop-filter: blur(12px); }
    .task { border-left: 6px solid #2f7d68; margin: 10px 0; padding-left: 12px; }
    code { background: rgba(47,125,104,.12); padding: 2px 6px; border-radius: 8px; }
    pre { white-space: pre-wrap; font-size: 13px; max-height: 320px; overflow: auto; }
  </style>
</head>
<body>
  <main>
    <h1>Swarm Command Center</h1>
    <div id="app" class="grid"></div>
  </main>
  <script>
    const app = document.getElementById('app');
    const source = new EventSource('/events');
    source.onmessage = (event) => render(JSON.parse(event.data));
    function render(state) {
      const run = state.activeRun;
      app.innerHTML = [
        card('Active Run', run ? '<p><strong>' + run.id + '</strong></p><p>' + run.goal + '</p><p>Status: <code>' + run.status + '</code></p>' : '<p>No runs yet.</p>'),
        card('Task Graph', state.tasks.map(task => '<div class="task"><strong>' + task.id + '</strong><br>' + task.title + '<br><code>' + task.status + '</code></div>').join('') || '<p>No tasks.</p>'),
        card('Agents & Usage', state.usage.map(item => '<p><strong>' + item.agent + '</strong>: quota ' + (item.quotaPercent ?? '?') + '%, context ' + (item.contextPercent ?? '?') + '%</p>').join('') || '<p>No usage snapshots yet.</p>'),
        card('Blackboard', '<pre>' + state.events.map(event => '[' + event.type + '] ' + (event.agent || 'system') + ': ' + event.message).join('\\n') + '</pre>')
      ].join('');
    }
    function card(title, body) { return '<section class="card"><h2>' + title + '</h2>' + body + '</section>'; }
  </script>
</body>
</html>`;
}
