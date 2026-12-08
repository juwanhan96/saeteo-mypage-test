import { useNavigate } from 'react-router-dom';
import { T } from '../lib/copy';
import { Button, Dialog } from './ui';

/** 비회원이 저장 동작을 시도할 때만 띄우는 로그인 안내(DESIGN 3.4). 입력·결과 보기는 로그인을 요구하지 않는다. */
export function LoginPrompt({ open, onClose, from }: { open: boolean; onClose: () => void; from: string }) {
  const nav = useNavigate();
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="로그인이 필요해요"
      describedById="login-prompt-desc"
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>나중에</Button>
          <Button variant="primary" onClick={() => nav('/login', { state: { from } })}>로그인</Button>
        </>
      }
    >
      <p id="login-prompt-desc">{T.LOGIN}</p>
    </Dialog>
  );
}
