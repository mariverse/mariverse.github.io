// @ts-check

import { rehypeHeadingIds } from '@astrojs/markdown-remark'
// Integrations
import mdx from '@astrojs/mdx'
import AstroPureIntegration from 'astro-pure'
import { defineConfig } from 'astro/config'
import rehypeKatex from 'rehype-katex'
import { remarkAlert } from 'remark-github-blockquote-alert'
import remarkMath from 'remark-math'

// Local integrations
import electronicsDiagram from './src/plugins/electronics-diagram'
// Local rehype & remark plugins
import rehypeAutolinkHeadings from './src/plugins/rehype-auto-link-headings.ts'
// Shiki
import {
  addCopyButton,
  addLanguage,
  addTitle,
  transformerNotationDiff,
  transformerNotationErrorLevel,
  transformerNotationFocus,
  transformerNotationHighlight,
  updateStyle
} from './src/plugins/shiki-transformers.ts'
import config from './src/site.config.ts'

// https://astro.build/config
export default defineConfig({
  // Top-Level Options
  site: 'https://mariverse.github.io/',
  // Deploy to a sub path; See https://astro-pure.js.org/docs/setup/deployment#platform-with-base-path
  // base: '/astro-pure/',
  trailingSlash: 'ignore',

  image: {
    responsiveStyles: true,
    service: {
      entrypoint: 'astro/assets/services/sharp'
    }
  },


  integrations: [
    // Setup diagram global configuration here.
    // Format field supports either 'image' as png or 'svg'.
    // Embed field supports either 'image' or 'svg' or emitted fully, such as
    // electronicsDiagram({ format: 'svg'}) would use image embed by default.
    electronicsDiagram({ format: 'svg', embed: 'image' }),
    AstroPureIntegration(config),
    // MDX 5 needs GFM enabled explicitly to render footnotes.
    mdx({ gfm: true, optimize: true, remarkRehype: { footnoteLabelProperties: {} } })
  ],
  // root: './my-project-directory',

  // Prefetch Options
  prefetch: true,
  // Server Options
  server: {
    host: true,
    allowedHosts: ['mariverse.github.io']
  },
  // Markdown Options
  markdown: {
    remarkPlugins: [remarkMath, remarkAlert],
    rehypePlugins: [
      [rehypeKatex, { strict: false }],
      rehypeHeadingIds,
      [
        rehypeAutolinkHeadings,
        {
          behavior: 'append',
          properties: { className: ['anchor'] },
          content: { type: 'text', value: '#' }
        }
      ]
    ],
    // https://docs.astro.build/en/guides/syntax-highlighting/
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark'
      },
      transformers: [
        transformerNotationDiff(),
        transformerNotationErrorLevel(),
        transformerNotationFocus(),
        transformerNotationHighlight(),
        updateStyle(),
        addTitle(),
        addLanguage(),
        addCopyButton(2000)
      ]
    }
  },
  experimental: {
    contentIntellisense: true
  }
})
