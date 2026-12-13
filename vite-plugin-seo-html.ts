import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { SITE, STATIC_HTML_PAGES, type SeoPage } from './src/seo/catalog'

function esc(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/"/g, '&quot;')
}

function replaceAttr(html: string, attr: 'name' | 'property', key: string, content: string) {
  const re = new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*\\/?>`, 'i')
  const tag = `<meta ${attr}="${key}" content="${esc(content)}" />`
  if (re.test(html)) return html.replace(re, tag)
  return html.replace('</head>', `    ${tag}\n  </head>`)
}

function patchHtml(html: string, page: SeoPage) {
  const url = `${SITE}${page.path}`
  let next = html.replace(/<title>[^<]*<\/title>/, `<title>${esc(page.title)}</title>`)
  next = replaceAttr(next, 'name', 'description', page.description)
  next = replaceAttr(next, 'name', 'robots', page.robots)
  next = replaceAttr(next, 'property', 'og:title', page.title)
  next = replaceAttr(next, 'property', 'og:description', page.description)
  next = replaceAttr(next, 'property', 'og:url', url)
  next = replaceAttr(next, 'name', 'twitter:title', page.title)
  next = replaceAttr(next, 'name', 'twitter:description', page.description)
  next = next.replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${url}" />`)
  next = next.replace(/hreflang="en-IN" href="[^"]*"/g, `hreflang="en-IN" href="${url}"`)
  next = next.replace(/hreflang="x-default" href="[^"]*"/g, `hreflang="x-default" href="${url}"`)
  next = next.replace(
    /<script type="application\/ld\+json" id="seo-jsonld">[\s\S]*?<\/script>/,
    `<script type="application/ld+json" id="seo-jsonld">${JSON.stringify(page.jsonLd)}</script>`,
  )
  return next
}

export function seoStaticHtml(): Plugin {
  return {
    name: 'seo-static-html',
    apply: 'build',
    closeBundle() {
      const dist = path.resolve('dist')
      const indexPath = path.join(dist, 'index.html')
      if (!fs.existsSync(indexPath)) return
      const index = fs.readFileSync(indexPath, 'utf8')
      for (const page of STATIC_HTML_PAGES) {
        const file = `${page.path.slice(1)}.html`
        fs.writeFileSync(path.join(dist, file), patchHtml(index, page))
      }
    },
  }
}
