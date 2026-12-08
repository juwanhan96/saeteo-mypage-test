import { SupportDialog } from './SupportDialog';
export function ReportDialog(props: { open: boolean; onClose: () => void; ruleId: string | undefined }) {
  return <SupportDialog {...props} />;
}
