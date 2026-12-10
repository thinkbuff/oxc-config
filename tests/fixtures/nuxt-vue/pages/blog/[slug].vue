<script setup lang="ts">
declare function useRoute(): { params: { slug?: string } };
declare function computed<T>(getter: () => T): { value: T };
declare function useAsyncData<T>(
  key: () => string,
  handler: () => Promise<T>,
): Promise<{ data: { value: T | null } }>;
declare function queryCollection(name: string): {
  path: (p: string) => { first: () => Promise<{ title: string; description: string } | null> };
};
declare function createError(input: { statusCode: number; statusMessage: string }): Error;

const route = useRoute();
const slug = computed(() => String(route.params.slug || ''));

const { data: post } = await useAsyncData(
  () => `blog-${slug.value}`,
  () => queryCollection('blog').path(`/blog/${slug.value}`).first(),
);

if (!post.value) {
  throw createError({ statusCode: 404, statusMessage: 'Blog post not found' });
}
</script>

<template>
  <article v-if="post">
    <h1>{{ post.title }}</h1>
    <p>{{ post.description }}</p>
  </article>
</template>
