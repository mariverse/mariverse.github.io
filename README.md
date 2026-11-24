# Haida's blog

我的个人博客，使用 Astro 构建，在 [Arthal Ink](https://github.com/zhuozhiyongde/Arthals-Ink) 的基础上大幅修改，所使用模版为 [Astro Theme Pure](https://github.com/cworld1/astro-theme-pure)。

Shout out to 两位模板作者，@cworld1 和 @zhuozhiyongde。

欢迎访问 [Haida 的个人博客](https://mariverse.github.io)！

## 本地开发

使用 Node.js 24，以及 `package.json` 中固定的 pnpm 版本：

```sh
pnpm install --frozen-lockfile
pnpm dev                       # 开发预览
pnpm build && pnpm preview     # 类型检查、静态构建，并预览真实的搜索索引和 RSS
```

GitHub Pages 使用同一份锁文件和 `pnpm build`。升级主题时，先检查 `astro-pure` 指定的 Astro 版本，再一起测试 MDX、UnoCSS、Pagefind 与 RSS。`@unocss/reset` 由生成的虚拟模块直接从项目根目录导入，需要保留。`pnpm-workspace.yaml` 只对 Astro 6 的图像服务指定了修复后的 Sharp；更换 Astro 主版本时应重新评估这一项。

### 支持电路图和时序图代码渲染

新增 `src\plugins\electronics-diagram.ts` 插件，文章写作可通过 [circuitikz](https://ctan.org/pkg/circuitikz)、[wavedrom](https://wavedrom.com/) 语法代码块绘制电路图和时序图。

使用示例如下：

````md
```wavedrom name="gate-pulse" embed="image" alt="栅极驱动在 a 处上升、b 处下降，两沿之间为高电平。" caption="图 1　栅极驱动的高电平脉宽。"
{ "signal": [{ "name": "DRV", "wave": "01..0" }, { "node": ".a..b" }], "edge": ["a<->b pulse"] }
```
````

`electronics-diagram` 支持设置 SVG 的文件名前缀。`name` 写简短的小写英文名，用连字符分词。RSS 图片和构建缓存默认位于 `public/diagrams/<name>.<short-hash>.svg`。跨文章使用相同名称和图源会复用文件，修改 `caption` 或 `alt` 也会复用。图形变化才生成新文件，可在确认旧网址没有被引用后清理旧图。将要发布的图源与生成的图片一起提交，CI 即可复用缓存。

`alt` 编写无障碍友好文本。`alt` 内描述相应 diagram。`caption` 是图注。插件生成原生 `<figure>` 和 `<figcaption>`。参数可换序，值内的双引号需转义成 `\"`。

`electronics-diagram` 支持两类嵌入方式，可点击放大、新标签页打开的 `image` 和网页内联的 `inline`。全站默认值由 `astro.config.ts` 内 `intergration.electronics-diagram` 中的 `embed` 设置。在代码块首行配置 `embed="inline"` 或 `embed="image"` 以覆写单张嵌入方式。

`mermaid` 使用相同的 `name`、`alt` 和 `caption`。首次生成图时，官方 Mermaid CLI 需要本地 Chromium；可把 `PUPPETEER_EXECUTABLE_PATH` 设为浏览器可执行文件的绝对路径，也可以通过 `DIAGRAM_PUPPETEER_CONFIG` 指定 Puppeteer 配置文件的绝对路径。复用已生成的图时不需要启动浏览器。

WaveDrom 随 pnpm 安装。修改 CircuitikZ 图需要可运行的 `latex`、`dvisvgm` 和 CircuitikZ 宏包。在这台 WSL 上使用 Windows MiKTeX，新开终端可这样预览：

```sh
DIAGRAM_LATEX=latex.exe DIAGRAM_DVISVGM=dvisvgm.exe fnm exec --using=24 pnpm dev --host 127.0.0.1 --port 4322
```

`electronicsDiagram({ circuitikz: false })` 会让这一类图源继续作为普通代码块显示。

## 📜 License

所有博客文本内容以 [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) 协议发布。
