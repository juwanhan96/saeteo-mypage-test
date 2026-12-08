import { stdin, stdout } from 'node:process';
import { createInterface } from 'node:readline';
import { executeLocalD1 } from './local-d1.mjs';

const limit = Number(process.argv[2] ?? 20);

function yamlValue(value) {
  // JSON quoting also works in YAML. Escape characters YAML may reject or interpret as line breaks.
  return JSON.stringify(value).replace(/[\u007f-\u009f\u2028\u2029\ufffe\uffff]/g, (character) =>
    `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
}

function yamlName(name) {
  const plain = /^[a-z_][a-z0-9_]*$/i.test(name) && !/^(null|true|false|yes|no|on|off|y|n)$/i.test(name);
  return plain ? name : yamlValue(name);
}

function printRows(table, rows) {
  const heading = `table: ${yamlName(table)}`;
  if (!rows.length) {
    console.log(`\n${heading}\nrows: []\n`);
    return;
  }

  const records = rows.map((row) => Object.entries(row).map(([column, value], index) => {
    const prefix = index === 0 ? '  - ' : '    ';
    const hidden = table === 'users' && column === 'password_hash' && value !== null;
    return `${prefix}${yamlName(column)}: ${yamlValue(hidden ? '[숨김]' : value)}`;
  }).join('\n'));

  console.log(`\n${heading}\nrows:\n${records.join('\n\n')}\n`);
}

async function main() {
  if (!Number.isSafeInteger(limit) || limit < 1) {
    throw new Error('조회할 행 수는 1 이상의 정수여야 합니다.');
  }

  const tables = executeLocalD1(`
    SELECT name FROM sqlite_schema
    WHERE type = 'table'
      AND name NOT GLOB 'sqlite_*'
      AND name NOT GLOB '_cf_*'
      AND name <> 'd1_migrations'
    ORDER BY name
  `);
  if (!tables.length) {
    console.log('조회할 테이블이 없습니다. 프로젝트 루트에서 npm run db:migrate:local을 실행하세요.');
    return;
  }

  const cli = createInterface({ input: stdin, output: stdout, prompt: '테이블 번호 > ' });
  try {
    console.log(`\n로컬 D1 (saeteo) · 최대 ${limit}행 조회`);
    tables.forEach(({ name }, index) => console.log(`  ${index + 1}. ${name}`));
    console.log('  0. 종료');
    cli.prompt();

    for await (const line of cli) {
      const input = line.trim();
      const choice = Number(input);
      if (input === '0') break;

      if (!/^\d+$/.test(input) || choice < 1 || choice > tables.length) {
        console.log(`0부터 ${tables.length}까지의 번호를 입력하세요.`);
      } else {
        const { name } = tables[choice - 1];
        const table = `"${name.replaceAll('"', '""')}"`;
        try {
          const rows = executeLocalD1(`SELECT * FROM ${table} LIMIT ${limit}`);
          printRows(name, rows);
        } catch (error) {
          console.error(`${name} 조회 실패 · ${error.message}`);
        }
      }

      cli.prompt();
    }
  } finally {
    cli.close();
  }
}

main().catch((error) => {
  console.error(`로컬 D1 조회 실패 · ${error.message}`);
  process.exitCode = 1;
});
