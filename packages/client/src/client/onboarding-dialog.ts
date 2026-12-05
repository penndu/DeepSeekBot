import { webModalOpen } from './channel-shortcuts.js';

export function onboardingDialogOpen(doc: Document): boolean {
  if (webModalOpen(doc)) return true;
  return Array.from(doc.querySelectorAll('[role="dialog"], [role="alertdialog"]')).some(
    (dialog) => !dialog.classList.contains('driver-popover') && dialog.getClientRects().length > 0,
  );
}

export function observeOnboardingDialogs(doc: Document, changed: () => void): MutationObserver {
  const observer = new MutationObserver(changed);
  observer.observe(doc.body, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ['role', 'aria-modal', 'open', 'hidden'],
  });
  return observer;
}
