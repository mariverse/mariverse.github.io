import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { AstroIntegration } from 'astro'
import type { RemarkPlugin } from '@astrojs/markdown-remark'
import type { Element } from 'hast'
import { fromHtml } from 'hast-util-from-html'
import sharp from 'sharp'
import { optimize } from 'svgo'
import { visit } from 'unist-util-visit'

type Renderer = 'circuitikz' | 'wavedrom' | 'mermaid'
type Embed = 'inline' | 'image'
type Options = Partial<Record<Renderer, boolean>> & { format?: 'png' | 'svg'; embed?: Embed }
const require = createRequire(import.meta.url)

function parseFigureMeta(input: string) {
  const fields: Partial<Record<'name' | 'alt' | 'caption' | 'embed', string>> = {}
  const source = input.trim()
  const field = /(name|alt|caption|embed)=("(?:\\.|[^"\\])*")(?=\s|$)\s*/y
  while (field.lastIndex < source.length) {
    const match = field.exec(source)
    if (!match)
      throw new Error('Expected space-separated name="…", alt="…", caption="…" or embed="…"')
    const key = match[1] as keyof typeof fields
    if (key in fields) throw new Error(`Duplicate ${key}`)
    const value = (JSON.parse(match[2]) as string).trim()
    if (!value) throw new Error(`Empty ${key}`)
    fields[key] = value
  }
  if (!fields.alt) throw new Error('Missing alt="…" describing the diagram')
  if (fields.name && (fields.name.length > 80 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(fields.name))) {
    throw new Error('Use a lowercase kebab-case name (up to 80 characters, without the extension)')
  }
  const { embed } = fields
  if (embed !== undefined && embed !== 'inline' && embed !== 'image') {
    throw new Error('Use embed="inline" or embed="image"')
  }
  return { name: fields.name, alt: fields.alt, caption: fields.caption, embed }
}

function render(kind: Renderer, source: string, cwd: string) {
  const options = { cwd, encoding: 'utf8' as const, timeout: 30_000, maxBuffer: 4_000_000 }
  if (kind === 'mermaid') {
    const cli = join(dirname(require.resolve('@mermaid-js/mermaid-cli')), 'cli.js')
    writeFileSync(join(cwd, 'diagram.mmd'), source)
    writeFileSync(
      join(cwd, 'config.json'),
      JSON.stringify({
        htmlLabels: false,
        securityLevel: 'strict',
        deterministicIds: true,
        deterministicIDSeed: 'electronics-diagram',
        fontFamily: 'sans-serif'
      })
    )
    const args = [
      cli,
      '-q',
      '-i',
      'diagram.mmd',
      '-o',
      'diagram.svg',
      '-c',
      'config.json',
      '-b',
      'white'
    ]
    if (process.env.DIAGRAM_PUPPETEER_CONFIG) args.push('-p', process.env.DIAGRAM_PUPPETEER_CONFIG)
    execFileSync(process.execPath, args, options)
    return readFileSync(join(cwd, 'diagram.svg'), 'utf8')
  }
  if (kind === 'wavedrom') {
    const pkg = dirname(require.resolve('wavedrom/package.json'))
    writeFileSync(join(cwd, 'wave.json5'), source)
    return execFileSync(process.execPath, [join(pkg, 'bin/cli.js'), '-i', 'wave.json5'], options)
  }
  const tex = String.raw`\documentclass{article}
\usepackage{circuitikz}
\pagestyle{empty}
\begin{document}
\begin{circuitikz}[american]
${source}
\end{circuitikz}
\end{document}`
  writeFileSync(join(cwd, 'diagram.tex'), tex)
  const latex = process.env.DIAGRAM_LATEX || 'latex'
  const args = ['-no-shell-escape', '-interaction=nonstopmode', '-halt-on-error', 'diagram.tex']
  if (latex.endsWith('.exe')) args.unshift('--disable-installer') // MiKTeX in WSL
  execFileSync(latex, args, options)
  return execFileSync(
    process.env.DIAGRAM_DVISVGM || 'dvisvgm',
    ['--no-fonts', '--bbox=min', '--stdout', 'diagram.dvi'],
    options
  )
}

function inlineVector(svg: string, prefix: string, alt: string): Element {
  // Scope glyph IDs, markers and styles to this occurrence of the diagram.
  const { data } = optimize(svg, {
    plugins: [
      'removeScripts',
      'removeXMLProcInst',
      'removeDoctype',
      { name: 'inlineStyles', params: { onlyMatchedOnce: false } },
      'removeStyleElement',
      { name: 'prefixIds', params: { prefix } }
    ]
  })
  const graphic = fromHtml(data, { fragment: true }).children.find(
    (child): child is Element => child.type === 'element' && child.tagName === 'svg'
  )
  if (!graphic) throw new Error('Expected an SVG root')
  Object.assign(graphic.properties, { role: 'img', ariaLabel: alt, focusable: 'false' })
  graphic.children.unshift({
    type: 'element',
    tagName: 'title',
    properties: {},
    children: [{ type: 'text', value: alt }]
  })
  return graphic
}

function writeAsset(target: string, contents: string | Buffer) {
  const staging = `${target}.${randomUUID()}.tmp`
  try {
    writeFileSync(staging, contents)
    renameSync(staging, target)
  } finally {
    rmSync(staging, { force: true })
  }
}

export default function electronicsDiagram(options: Options = {}): AstroIntegration {
  return {
    name: 'electronics-diagram',
    hooks: {
      'astro:config:setup'({ config, updateConfig }) {
        const output = fileURLToPath(new URL('diagrams/', config.publicDir))
        const format = options.format ?? 'svg'
        const remark: RemarkPlugin = () => async (tree, file) => {
          const jobs: Promise<void>[] = []
          let occurrence = 0
          visit(tree, 'code', (node, index, parent) => {
            const kind = node.lang
            if (
              (kind !== 'circuitikz' && kind !== 'wavedrom' && kind !== 'mermaid') ||
              options[kind] === false ||
              !parent ||
              index === undefined
            )
              return
            let meta: ReturnType<typeof parseFigureMeta>
            try {
              meta = parseFigureMeta(node.meta || '')
            } catch (err) {
              throw file.message(
                `${kind}: ${err instanceof Error ? err.message : String(err)}`,
                node
              )
            }
            const hash = createHash('sha256')
              .update(`v1:${kind}:${node.value}`)
              .digest('hex')
              .slice(0, 20)
            const stem = meta.name ? `${meta.name}.${hash.slice(0, 12)}` : `${kind}-${hash}`
            const filename = `${stem}.${format}`
            const target = join(output, filename)
            const occurrenceId = `ed-${createHash('sha256').update(`${file.path}:${hash}:${++occurrence}`).digest('hex').slice(0, 16)}`
            jobs.push(
              (async () => {
                try {
                  if (!existsSync(target)) {
                    const tmp = mkdtempSync(join(tmpdir(), 'astro-diagram-'))
                    try {
                      const cached = join(output, `${stem}.svg`)
                      const svg = existsSync(cached)
                        ? readFileSync(cached, 'utf8')
                        : render(kind, node.value, tmp).replace(/\r\n/g, '\n')
                      if (!svg.includes('<svg')) throw new Error('Renderer produced no SVG')
                      mkdirSync(output, { recursive: true })
                      const contents =
                        format === 'svg'
                          ? svg
                          : await sharp(Buffer.from(svg), { density: 288 })
                              .flatten({ background: '#fff' })
                              .png()
                              .toBuffer()
                      writeAsset(target, contents)
                    } finally {
                      rmSync(tmp, { recursive: true, force: true })
                    }
                  }
                  const assetUrl = `${config.base.replace(/\/$/, '')}/diagrams/${filename}`
                  const embed = meta.embed ?? options.embed ?? 'image'
                  const graphic: Element =
                    embed === 'inline' && format === 'svg'
                      ? inlineVector(readFileSync(target, 'utf8'), occurrenceId, meta.alt)
                      : {
                          type: 'element',
                          tagName: 'img',
                          properties: {
                            alt: meta.alt,
                            className: ['zoomable'],
                            src:
                              embed === 'image'
                                ? assetUrl
                                : `data:image/png;base64,${readFileSync(target).toString('base64')}`
                          },
                          children: []
                        }
                  graphic.properties.dataElectronicsSrc = assetUrl
                  const children: Element[] = [graphic]
                  if (meta.caption)
                    children.push({
                      type: 'element',
                      tagName: 'figcaption',
                      properties: {},
                      children: [{ type: 'text', value: meta.caption }]
                    })
                  parent.children[index] = {
                    type: 'paragraph',
                    children: [],
                    data: {
                      hName: 'figure',
                      hProperties: { className: ['electronics-diagram'] },
                      hChildren: children
                    }
                  }
                } catch (err) {
                  const detail = err instanceof Error ? err.message : String(err)
                  throw file.message(`${kind}: ${detail}`, node)
                }
              })()
            )
          })
          await Promise.all(jobs)
        }
        updateConfig({ markdown: { remarkPlugins: [remark] } })
      }
    }
  }
}
