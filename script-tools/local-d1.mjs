import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const apiDir = fileURLToPath(new URL('../apps/api/', import.meta.url));
const wrangler = fileURLToPath(new URL('../node_modules/wrangler/bin/wrangler.js', import.meta.url));

export function executeLocalD1(sql) {
  const query = spawnSync(process.execPath, [
    wrangler, 'd1', 'execute', 'saeteo', '--local', '--json', '--command', sql,
  ], { cwd: apiDir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  if (query.error) throw query.error;

  let payload;
  try {
    payload = JSON.parse(query.stdout);
  } catch {
    throw new Error(query.stderr.trim() || `Wrangler 응답을 읽을 수 없습니다 (종료 코드 ${query.status}).`);
  }
  if (query.status !== 0 || !payload[0]?.success) {
    throw new Error(payload.error?.text ?? `Wrangler 실행 실패 (종료 코드 ${query.status}).`);
  }
  return payload[0].results;
}
