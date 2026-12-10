declare function defineNuxtConfig<T>(config: T): T;

export default defineNuxtConfig({
  runtimeConfig: {
    public: {
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL ?? 'https://example.com',
    },
  },
  routeRules: {
    '/**': { prerender: true },
  },
});
