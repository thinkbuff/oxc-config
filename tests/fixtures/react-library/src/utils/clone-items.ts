export interface CloneableItem {
  visible: boolean;
  clone: () => CloneableItem;
  parent?: {
    appendChild?: (child: CloneableItem) => void;
  };
}

/**
 * Clones the given items up to the target maximum. If the item count is already equal
 * to or greater than the maximum, an empty array is returned.
 *
 * @param items - The items to be cloned.
 * @param maximum - The maximum number of clones to create.
 *
 * @returns An array of cloned items.
 */
export function cloneItemsToMaximum(items: CloneableItem[], maximum: number): CloneableItem[] {
  if (items.length >= maximum) {
    return [];
  }

  const clonedItems: CloneableItem[] = [];

  for (let i = items.length; i < maximum; i += 1) {
    const item = items[i % items.length];

    if (!item) {
      continue;
    }

    const cloned = item.clone();
    cloned.visible = false;
    clonedItems.push(cloned);
    item.parent?.appendChild?.(cloned);
  }

  return clonedItems;
}
