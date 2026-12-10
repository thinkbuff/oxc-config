declare function useNavigate(): (to: string) => void;
declare function useCurrentCollection(): { id: string; title: string } | null;

export function DetailLayout() {
  const navigate = useNavigate();
  const currentCollection = useCurrentCollection();

  if (!currentCollection) {
    return null;
  }

  function navigateBack() {
    const itemId = currentCollection?.id;
    navigate('/');
    requestAnimationFrame(() => {
      const targetButton = itemId
        ? Array.from(document.querySelectorAll<HTMLElement>('[data-item-id]')).find(
            (element) => element.dataset.itemId === itemId,
          )
        : undefined;

      if (targetButton) {
        targetButton.focus();

        return;
      }

      const firstTab = document.querySelector<HTMLElement>('[data-import-form] [role="tab"]');

      if (firstTab) {
        firstTab.focus();

        return;
      }

      document.querySelector<HTMLElement>('[data-primary-action]')?.focus();
    });
  }

  return (
    <div data-layout="detail">
      <button type="button" onClick={navigateBack}>
        {currentCollection.title}
      </button>
    </div>
  );
}
