<script setup lang="ts">
/** Sub-navigation link contract rendered under section pages. */
export interface SubnavLink {
  /** Visible link label. */
  label: string;
  /** Destination route or external URL. */
  to: string;
  target?: string;
}

defineProps<{
  /** Section title displayed on the left. */
  sectionName: string;
  /** Ordered navigation links. */
  links: SubnavLink[];
}>();
</script>

<template>
  <nav :aria-label="`${sectionName} sections`">
    <span>{{ sectionName }}</span>
    <a v-for="link in links" :key="link.label" :href="link.to" :target="link.target">
      {{ link.label }}
    </a>
  </nav>
</template>
