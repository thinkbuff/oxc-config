<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';

interface HeaderProps {
  /** Target site variant for active nav links. */
  site?: 'main' | 'docs';
}

const props = withDefaults(defineProps<HeaderProps>(), {
  site: 'main',
});

const isScrolled = ref(false);

function handleScroll() {
  isScrolled.value = window.scrollY > 8;
}

onMounted(() => {
  handleScroll();
  window.addEventListener('scroll', handleScroll, { passive: true });
});

onUnmounted(() => {
  window.removeEventListener('scroll', handleScroll);
});

const headerClass = computed(() => {
  const base = 'border-b transition-colors';

  if (props.site === 'docs' || isScrolled.value) {
    return `${base} bg-default/90 backdrop-blur-xl`;
  }

  return `${base} bg-transparent`;
});
</script>

<template>
  <header :class="headerClass">
    <slot />
  </header>
</template>
