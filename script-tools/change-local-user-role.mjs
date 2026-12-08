import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';
import { executeLocalD1 } from './local-d1.mjs';

const roles = ['user', 'admin'];

async function selectOption(cli, lines, prompt, labels) {
  labels.forEach((label, index) => console.log(`  ${index + 1}. ${label}`));
  console.log('  0. 취소');
  cli.setPrompt(prompt);

  while (true) {
    cli.prompt();
    const { value, done } = await lines.next();
    if (done) return null;

    const input = value.trim();
    if (input === '0') return null;

    const choice = Number(input);
    if (/^\d+$/.test(input) && choice >= 1 && choice <= labels.length) return choice - 1;

    console.log(`0부터 ${labels.length}까지의 번호를 입력하세요.`);
  }
}

async function main() {
  const users = executeLocalD1('SELECT id, display_name, email, role FROM users ORDER BY created_at, id');
  if (users.length === 0) {
    console.log('권한을 변경할 사용자가 없습니다.');
    return;
  }

  const cli = createInterface({ input: stdin, output: stdout });
  const lines = cli[Symbol.asyncIterator]();
  try {
    console.log('\n로컬 D1 (saeteo) · 사용자 권한 변경');
    const labels = users.map(({ id, display_name, email, role }) =>
      `${JSON.stringify(display_name || '이름 없음')} · ${JSON.stringify(email || '이메일 없음')} · ID ${JSON.stringify(id)} · 현재 권한 ${role}`,
    );
    const userIndex = await selectOption(cli, lines, '사용자 번호 > ', labels);
    if (userIndex === null) return;

    const user = users[userIndex];
    const roleLabels = roles.map((role) => role === user.role ? `${role} (현재)` : role);
    const roleIndex = await selectOption(cli, lines, '변경할 권한 번호 > ', roleLabels);
    if (roleIndex === null) return;

    const role = roles[roleIndex];
    if (role === user.role) {
      console.log(`이미 ${role} 권한입니다.`);
      return;
    }

    const idHex = Buffer.from(user.id, 'utf8').toString('hex');
    const updated = executeLocalD1(`
      UPDATE users SET role = '${role}'
      WHERE id = CAST(X'${idHex}' AS TEXT) AND role = '${user.role}'
      RETURNING role
    `);
    if (updated.length !== 1) {
      throw new Error('선택한 사용자가 삭제되었거나 권한이 변경되었습니다. 스크립트를 다시 실행하세요.');
    }
    console.log(`권한을 변경했습니다 · ${user.role} → ${updated[0].role}`);
  } finally {
    cli.close();
  }
}

main().catch((error) => {
  console.error(`로컬 D1 사용자 권한 변경 실패 · ${error.message}`);
  process.exitCode = 1;
});
