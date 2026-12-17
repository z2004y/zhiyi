// @ts-check

import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';

// https://astro.build/config
export default defineConfig({
  site: 'https://blog.660881.xyz',
  integrations: [mdx(), sitemap()],
  /*
   * 尝试过 inlineStylesheets: 'always' 去掉渲染阻塞 CSS，实测反而更差：
   * 全站 CSS minify 后 64KB，内联后每页 HTML 多 64KB，解析+首次样式计算
   * 直接进主线程长任务，TBT 从 ~150ms 飙到 500–1140ms，性能分 94→87 / 98→77。
   * 保持默认（外部样式表）。
   */
  markdown: {
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      wrap: false,
    },
  },
});
