import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { URL as NodeURL } from 'node:url';
import { Db } from '../src/db';
import type { Ctx } from '../src/context';
import { createSupport, listSupport, patchSupport, emailSupport } from '../src/handlers/support';
import { authorize, matchRoute } from '../src/router';
import { sendSupportReply } from '../src/support-mail';
vi.mock('../src/support-mail', () => ({ sendSupportReply: vi.fn() }));
let sqlite: DatabaseSync;
let db: Db;
function ctx(user: string | null, body?: unknown, params: Record<string,string> = {}, search = ''): Ctx {
  const req = new Request(`http://localhost/api/support${search}`, { method: body ? 'POST' : 'GET', ...(body ? {body:JSON.stringify(body)} : {}) });
  return { req, db, user:user ? {id:user,role:user==='admin'?'admin':'user',displayName:user} : null,
    env:{DB:{} as D1Database,CONTACT_RATE_LIMIT:{limit:async()=>({success:true})}}, url:new URL(req.url), params, requestId:'test', now:new Date('2026-12-08T00:00:00Z') };
}
beforeEach(()=>{
  sqlite=new DatabaseSync(':memory:');
  for (const file of ['0001_init.sql','0002_sessions.sql','0003_support.sql']) sqlite.exec(readFileSync(new NodeURL(`../../../db/migrations/${file}`,import.meta.url),'utf8'));
  for (const id of ['a','b','admin']) sqlite.prepare("INSERT INTO users(id,provider,email,role,created_at) VALUES(?,'password',?,?,?)").run(id,`${id}@example.test`,id==='admin'?'admin':'user','2026-12-08');
  const prepare=(sql:string)=>({bind:(...args:(string|number|null)[])=>({
    first:async()=>sqlite.prepare(sql).get(...args)??null,
    all:async()=>({results:sqlite.prepare(sql).all(...args)}),
    run:async()=>({meta:{changes:Number(sqlite.prepare(sql).run(...args).changes)}}),
  })});
  db=new Db({prepare} as unknown as D1Database); vi.mocked(sendSupportReply).mockReset();
});
afterEach(()=>sqlite.close());
describe('통합 문의·신고',()=>{
  it('잘못된 이메일·빈 내용과 답변 없는 처리 완료를 거절한다',async()=>{
    await expect(createSupport(ctx('a',{category:'question',message:'문의',replyEmail:'bad-email'}))).rejects.toThrow();
    await expect(createSupport(ctx('a',{category:'question',message:'  '}))).rejects.toThrow();
    const r=await (await createSupport(ctx('a',{category:'question',message:'문의'}))).json() as {data:{id:string}};
    await expect(patchSupport(ctx('admin',{status:'resolved',reply:null,adminNote:null},{id:r.data.id}))).rejects.toThrow();
  });
  it('접수 제한에 걸린 요청은 DB에 저장하지 않는다',async()=>{
    const c=ctx('a',{category:'question',message:'문의'}); c.env.CONTACT_RATE_LIMIT={limit:async()=>({success:false})};
    await expect(createSupport(c)).rejects.toThrow();
    expect(sqlite.prepare('SELECT COUNT(*) AS n FROM error_reports').get()?.n).toBe(0);
  });
  it('접수 후 본인의 내역만 조회하고 내부 메모·회신 주소는 공개하지 않는다',async()=>{
    const created=await (await createSupport(ctx('a',{category:'error',message:'정보가 달라요',replyEmail:'reply@example.test'}))).json() as {data:{id:string}};
    await createSupport(ctx('b',{category:'question',message:'다른 사용자 문의'}));
    await patchSupport(ctx('admin',{status:'resolved',reply:'안내를 수정했어요',adminNote:'운영자 전용'},{id:created.data.id}));
    const mine=await (await listSupport(ctx('a'))).json() as {data:Record<string,unknown>[]};
    expect(mine.data).toHaveLength(1); expect(mine.data[0]?.reply).toBe('안내를 수정했어요');
    expect(mine.data[0]).not.toHaveProperty('adminNote'); expect(mine.data[0]).not.toHaveProperty('replyEmail');
    const all=await (await listSupport(ctx('admin'),true)).json() as {data:Record<string,unknown>[]};
    expect(all.data).toHaveLength(2); expect(all.data.some(r=>r.adminNote==='운영자 전용')).toBe(true);
  });
  it('비회원 신고는 계정 내역에 노출하지 않고 페이지·유형 필터가 작동한다',async()=>{
    await createSupport(ctx(null,{category:'question',message:'비회원 문의'}));
    await createSupport(ctx('a',{category:'error',message:'오류 제보'}));
    await createSupport(ctx('a',{category:'suggestion',message:'개선 제안'}));
    const result=await (await listSupport(ctx('a',undefined,{},'?category=error&limit=1'))).json() as {data:unknown[];meta:{total:number}};
    expect(result.data).toHaveLength(1); expect(result.meta.total).toBe(1);
  });
  it('인증·관리자 권한을 서버에서 검사한다',()=>{
    expect(()=>authorize(matchRoute('GET','/api/support')!.route.access,ctx(null))).toThrow();
    expect(()=>authorize(matchRoute('PATCH','/api/admin/support/rpt_1')!.route.access,ctx('a'))).toThrow();
    expect(()=>authorize(matchRoute('PATCH','/api/admin/support/rpt_1')!.route.access,ctx('admin'))).not.toThrow();
  });
  it('이메일 실패 시 공개 답변은 보존하고 실패 상태를 기록한다',async()=>{
    const r=await (await createSupport(ctx('a',{category:'question',message:'문의',replyEmail:'reply@example.test'}))).json() as {data:{id:string}};
    await patchSupport(ctx('admin',{status:'resolved',reply:'답변입니다',adminNote:null},{id:r.data.id}));
    vi.mocked(sendSupportReply).mockRejectedValue(new Error('not_configured'));
    await expect(emailSupport(ctx('admin',undefined,{id:r.data.id}))).rejects.toThrow();
    expect(sqlite.prepare('SELECT reply,email_status FROM error_reports WHERE id=?').get(r.data.id)).toMatchObject({reply:'답변입니다',email_status:'failed'});
  });
  it('같은 답변의 이메일 발송 성공 후 중복 발송하지 않는다',async()=>{
    const r=await (await createSupport(ctx('a',{category:'question',message:'문의',replyEmail:'reply@example.test'}))).json() as {data:{id:string}};
    await patchSupport(ctx('admin',{status:'resolved',reply:'답변입니다',adminNote:null},{id:r.data.id}));
    vi.mocked(sendSupportReply).mockResolvedValue();
    await emailSupport(ctx('admin',undefined,{id:r.data.id})); await emailSupport(ctx('admin',undefined,{id:r.data.id}));
    expect(sendSupportReply).toHaveBeenCalledTimes(1);
  });
});
