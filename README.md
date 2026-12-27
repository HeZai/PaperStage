# 小狐绘本馆 · PaperStage

打开首页就能看到 **50 本原创中英双语绘本**，共 360 个故事页。绘本馆有独立封面和逐页插图，按阅读阶段分为五组。每组的年龄是选书建议，孩子也可以按兴趣跨级阅读。

| 阅读阶段 | 建议年龄 | 本数 | 每册故事页 | 平均每页汉字 | 平均每页英文词数 | 举例 |
| --- | --- | ---: | ---: | ---: | ---: | --- |
| 幼儿启蒙 | 2–3 岁 | 10 | 6 | 8 | 5 | 《小熊借月亮》《种子伸懒腰》 |
| 学前阅读 | 4–5 岁 | 10 | 6 | 16 | 10 | 《外婆的长围巾》《小虎舞狮》 |
| 一二年级 | 6–7 岁 | 10 | 6 | 24 | 17 | 《小狐狸的云海》《蜗牛的近路》 |
| 三四年级 | 8–9 岁 | 10 | 9 | 33 | 22 | 《会爬树的外套》《鱼灯游上街》 |
| 五六年级 | 10–12 岁 | 10 | 9 | 44 | 32 | 《缝星星的女孩》《雨燕住的城》 |

页均字数和词数只统计故事正文，取最接近的整数。也可以先读同一主题下相邻两个阶段的故事，看看孩子更喜欢哪一本。

书架上的 [Pip’s Honey Picnic](docs/pop-up.md) 是一册独立的英文 3D 机关书。进入网站的 `/stage/` 即可打开。九个场景支持点按、拖动和英文跟读。

## 开始阅读

使用 Node.js 22.18 或更新的 LTS 版本。Node.js 需要支持直接载入 TypeScript 文件。

```bash
npm ci
npm run build
npm run preview
```

打开终端显示的本机网址。首次联网访问时，书架先显示选书区，再按阅读顺序保存全套绘本。书库、插图、语音和字体均随项目提供，无需登录或配置 API。开发时可运行 `npm run dev`，开发服务器不注册离线缓存。

- **找书**　首页支持七种主题与五个年龄段交叉筛选。按 `/` 聚焦搜索框，可输入中英文书名、拼音或首字母、年龄、年级、主题、简介关键词或每页的重点词及其释义。试试 `两岁`、`2–3 岁`、`小学低年级` 或 `五年级`。用空格叠加条件，如 `三岁 小熊` 或 `xxj 友情 bowl`，都能找到《小熊借月亮》。可按年龄、页数或书名拼音排序，也可切到带简介的列表。
- **读书**　点击插图放大。右上角切换中文、英文、双语和拼音。双语和英文模式中，点喇叭可以听英文，点带发音的单词可单独听。自动朗读支持暂停、继续和播完翻页。中文模式与亲子共读页提供无旁白的定时翻页。屏幕放不下长段落时，正文会跟随阅读进度滚动。手动滚动可停在插图上，暂停续播或翻页后会恢复自动跟随。左右滑动或按方向键翻页，按 Esc 关闭弹窗或返回书架。宽屏对页翻动时可看到弯曲的纸张，视口过矮或系统开启减少动态效果时会跳过这段动画。
- **互动**　点击画面左下角的“找一找”，根据提示在插图上点出细节。遇到困难可以先读文字提示，再看位置提示。找到后能读到与故事有关的回应。每页还有一张可翻开的单词卡和一道找词游戏。六种卡片动效会随页面变化。读完后回答一道故事理解题，可看解析、回到末页或重读。
- **保存**　收藏、阅读位置、已找到的画面细节、语言、拼音和视图设置保存在当前浏览器的 localStorage。没有持久存储权限时仍可在当前页面阅读。可复制筛选后的链接或单书链接，如 `/#read/bear-borrows-the-moon`。进度不会跨设备同步。
- **声音**　书架和阅读器都能单独设置背景音乐与互动音效。音乐默认关闭，启用后按故事切换。朗读或点读时，音乐自动减弱。翻页、收藏、答对题目和读完一本书都有轻声反馈，音效默认开启。

### 英文点读和亲子共读

354 页有英文旁白。其余 6 页是《生气的小火车》，家长可以和孩子一起观察红灯、说出心情、吸气和呼气。点“自动翻页”会按页停留，也可以手动控制。全套保留中文和可切换的拼音，无中文朗读。

英文正文共 6,837 个单词位置，其中 6,562 处支持独立点读。内置 Sound 未能生成《生气的小火车》的旁白和一批 30 个单词的录音，这些单词共出现 275 次，作为纯文字显示。其中 13 张重点词卡没有独立发音，对应游戏用首字母提示。

## 离线优先与安装

首次打开生产版时，点顶部的“离线”查看进度。需要保留约 **79.4 MB** 的资源以及浏览器管理缓存所用的额外空间。保存期间可先读一本，打开的书会优先下载。浏览器标明正使用蜂窝网络或省流量模式时，默认暂停批量下载，可在面板内继续。

1. **保存**　保持页面打开，等到“全套已保存”和“50 / 50 本”。中途退出后再次打开可续存。还没存完就断网时，书架只列出已存完整的绘本。连网后会再次显示全套。手动暂停会被记住。
2. **安装**　在支持安装的 Chrome 或 Edge 中使用面板里的安装按钮或浏览器菜单。在 iPhone 或 iPad 上使用 Safari 的“分享”与“添加到主屏幕”。从主屏幕第一次打开时请联网确认保存进度，有些系统会为主屏幕单独分配存储。也可以直接在浏览器阅读。
3. **更新**　联网后可在离线面板中检查更新。新版本沿用未变动的书稿和素材，待已保存的书与所需资源校验完成、所有旧窗口关闭后再启用。只存了部分书时，更新不会擅自恢复已暂停的批量下载。安装新版期间，旧窗口暂停新增离线资源。已存的书仍可看，联网时仍可打开其他书。新版不完整时仍保留旧版。清除网站数据会移除书库、阅读记录和收藏。设备空间不足时，浏览器也可能自行清理缓存。
4. **部署**　将 `apps/web/dist/` 内的文件原样放在独立 HTTPS 站点的根目录，本机调试也可使用 `localhost` 或 `127.0.0.1`。保留 `/sw.js` 和 `/manifest.webmanifest` 的路径，分别提供 JavaScript 和 `application/manifest+json` 类型。更新时先上传资源，最后更新 `index.html` 和 `sw.js`。入口、清单、书稿和服务工作线程应允许重新验证，仅带内容指纹的文件适合长缓存。服务器可以启用 gzip 或 Brotli。关闭会改写 HTML、脚本或 JSON 内容的 CDN 优化，以免干扰文件校验。

如果已有 `LittleFox-Web.zip`，可以直接使用本机的 Python 3.8 或更高版本读取压缩包。将随附的 `LittleFox-Start.py` 与压缩包放在同一个文件夹，打开终端进入该文件夹。首次启动也可断开外网。系统显示离线时，书架会单独检查本机服务能否访问。请保持脚本运行至“离线”面板显示“全套已保存”。

```bash
python3 LittleFox-Start.py
```

Windows 也可运行 `py -3 LittleFox-Start.py`。打开 [本机绘本馆](http://127.0.0.1:58250/)。结束后按 Ctrl+C 停止。脚本只监听本机，不解压文件，也不列出其他文件。若端口被占用，追加 `--port 58251`，并按终端显示的网址打开。下次请沿用相同端口，以便恢复阅读记录。源码中的同一脚本可通过 `python3 scripts/serve_library.py /path/to/LittleFox-Web.zip` 运行。

完全没有站点时可运行 `npm run build:offline`，用浏览器打开 `dist/offline/index.html`。这个独立文件已内嵌全部内容，不注册服务工作线程。只需选择一种版本，无需在同一设备下载两份。

## Three.js 与资源体积

在宽屏双页模式下，手动翻页用 Three.js 的 `BufferAttribute` 保存网格数据，通过 `Vector3` 和 `Matrix4` 计算三角形法线与透视投影。每张纸有 48 × 8 个网格，正反两面分别显示文字和插图，WebGL 2 负责深度、法线光照和纹理。设备性能受限、WebGL 不可用或渲染上下文丢失时回退到 Canvas。手机竖屏和系统“减少动态效果”保留直接换页。连读时直接换页，让下一页首词的高亮始终可见。静止时文字可选择、朗读和点读。

生产版按需载入阅读器，完整书稿的结构校验放在构建阶段。发布时为目录和每本书写入 SHA-256，首次访问由浏览器校验，离线保存时服务工作线程再逐文件核对。书架不会打入完整 Three.js 渲染器、编辑器验证库或机关书资源。以下采用十进制单位，gzip 用逐文件最高压缩级别测算，实际网络传输量取决于服务器。

| 内容 | 大小 |
| --- | ---: |
| 首屏 HTML、JS 和 CSS 合计，不含图像和字体 | 98.8 KB gzip |
| 按需载入的阅读器 JS 和 CSS，包含立体翻页 | 29.4 KB gzip |
| 离线缓存脚本和校验清单 | 30.8 KB gzip |
| 书目及 50 册书稿 | 1.58 MB |
| 415 张 WebP | 33.02 MB |
| 英文录音 | 40.44 MB |
| 5 首原创配乐与 6 个音效 | 3.47 MB |
| 书架与双语书库 | 79.48 MB |
| 独立机关书目录 `/stage/` | 11.94 MB |

发布时合并时间戳、点读词和音轨的重复字段。传输格式用 `$lfRows1` 保存字段模板，保留每个文件的原始路径。阅读时由 `unpackBook` 还原，构建和回归都会逐册比对全部字段。编辑时直接使用源稿。发布包保留 `THIRD_PARTY_NOTICES.txt`，独立 HTML 内嵌同一份许可说明。

英文录音保留 354 段旁白和 1,640 个独立单词。跨书使用的 635 个单词集中到 18 个小音频文件，省去 2,438 份重复录音。相对逐书独立打包，英文音频由 61.58 MB 降至 40.44 MB。去重时复制既有 MP3 音频帧，更新索引，逐段验证解码采样与选用的原录音相同。图片、音乐和音效在此次优化中均保持原文件。

## 打包与回归

```bash
npm run library:publish
npm run typecheck
npm test
npm run build
npm run test:size
npm run test:pwa
npm run test:pwa:worker
npm run test:pwa:updates
npm run test:three
npm run test:three:library
npm run test:shelf
npm run test:sound
npm run test:books -- --report
npm run test:words
npm run test:landscape
npm run test:autoplay
npm run test:keyboard
npm run build:offline
npm run test:three -- --offline=dist/offline/index.html
npm run test:books -- --offline=dist/offline/index.html
```

- 版本库包含预生成的绘本。只有更改源稿、插图或录音后才需要重新发布。发布命令先检查全部源稿、媒体和语音索引，通过后写入书目及各册清单。它不上传文件，也不生成新的插图或录音。
- 浏览器测试使用 Playwright。Linux 会优先找到 `/usr/bin/chromium` 或 `/usr/bin/google-chrome`，其他环境可设置 `CHROMIUM_PATH` 或运行 `npx playwright install chromium`。中文页面需要本机具备中文字体。CI 在构建后运行全套逐册测试。
- `npm run test:size` 核对 499 个媒体及字体文件、51 份目录和书稿完整性标记。机关书单独限制为 13 MB。双语书库的体积上限为 80 MB、逐个文件压缩后合计 76 MB、书稿和书目 1.65 MB、首屏代码 100 KB gzip、阅读器代码 31 KB gzip、离线脚本 33 KB gzip。各文件原始和压缩大小写入 `dist/size-checks.json`。
- `npm run test:pwa` 保存全套后清空常规 HTTP 缓存，关停本机服务器，关闭浏览器并在离线状态下重新启动。核对全部缓存字节，逐册打开、逐页读图文与拼音、播放册内及共享语音、完成问答。结果写入 `dist/pwa-checks.json`。
- `npm run test:pwa:worker` 使用测试缓存和客户端，验证部分下载升级、暂停后立即继续、多窗口合并请求和失败回退。另测首次本机连接、启动脚本中断后恢复，以及已存全套时不请求服务器。
- `npm run test:pwa:updates` 检查断开外网时从本机书架首次保存全部 50 册、清单与浏览器安装资格、面板键盘操作、跨窗口暂停、半途断网、存储配额不足、损坏拒收、补存、更新失败保护、暂停时的版本切换、等待书稿时返回书架和阅读器加载失败后的恢复。安装按钮通过模拟事件测试，未调用系统安装。结果写入 `dist/pwa-update-checks.json`。
- `npm run test:three` 记录实际绘制的三角形、顶点深度和投影，核对正反页方向、快速切换、渲染上下文丢失、低配置回退、竖屏和减少动态效果。两个版本各生成一份 `dist/three*-checks.json`。可设置 `THREE_SCREENSHOTS` 保留翻页过程截图。
- `npm run test:three:library` 在 PWA 缓存完成后清空普通缓存、停服并断网。以 1366 × 960 双页视口打开 50 本书，开启拼音，检查全部 620 次前后翻页、1,240 次纸张正反面方向、WebGL 深度和每次退出阅读器后的资源释放。结果写入 `dist/three-library-checks.json`。
- `npm run test:shelf` 在 1024 × 768 和 360 × 740 的视口逐一选择 35 种年龄和主题组合，重新载入每个带筛选条件的链接，核对书目与数量。每个视口另测 287 次搜索、小学六个年级、无匹配提示、重置、排序和返回书架后的状态，结果写入 `dist/shelf-checks.json`。
- `npm run test:sound` 检查五首循环配乐、六个互动音效、音量变化、静音、设置记忆及两种无旁白翻页，结果写入 `dist/sound-checks.json`。也检查书架不会提前载入机关书。
- 生产构建每册在 1180 × 820 横屏及 390 × 844 竖屏触控视口各读一次，逐页实测文本、拼音、插图、词卡、找词游戏、看图找一找、翻页及录音解码，并核对书末问答、收藏、进度和书架状态。另测完整连续朗读、手势、位置恢复和请求失败后的重试。测试用浏览器模拟设备，不等同于真机或教学评审。
- 另用 `npm run test:words` 在 320 × 640 的窄屏上逐个触发英文单词按钮，检查实际音频的起点、时长、快速切换和词卡布局，并核对仅显示文本的单词没有播放入口。在同一窄屏上还会逐页点击插图的非目标区和正确位置，检查提示文字、标记、最小触控尺寸、重新答题及计分。全部通过后生成 `dist/word-checks.json`。
- `npm run test:landscape` 在 667 × 375 横屏视口逐页检查 360 页的中文定时阅读、暂停与可见范围，在 5 种其他尺寸各复查 6 页。包含 568 × 240 极窄视口的长段落滚动，共 390 页次。另在双语、中文和英文模式下检查手动滚动后能看图答题，暂停续播或翻页后恢复自动跟随。结果写入 `dist/landscape-checks.json`。
- `npm run test:keyboard` 在 1366 × 768 和 768 × 1024 两个尺寸下，仅使用键盘搜索并读完 50 本书。检查拼音、收藏、首图放大、两种游戏、逐页翻动、答题、弹窗焦点和返回搜索结果，刷新后再核对 50 册收藏。结果写入 `dist/keyboard-checks.json`。
- `npm run test:autoplay` 将 50 本书分给三个独立的浏览器窗口，每本从首页开始，只点一次“自动朗读”或“自动翻页”，用正常速度读到读后题。记下每一页的停留时长、插图加载和英文高亮，核对音频范围、页序、完成记录及是否有残留播放。全量运行约需 20 至 30 分钟，通过后才会写入 `dist/autoplay-checks.json`。用 `npm run test:autoplay -- --sample=bear-borrows-the-moon,grumpy-little-train` 抽查有声与共读故事。
- 查看[逐册回归记录](docs/regression.md)。运行 `npm run test:books` 只检查，添加 `-- --report` 后仅在全套通过时更新该文档和每本书的 `verification-report.json`。可使用 `npm run test:books -- --sample=bear-borrows-the-moon,star-mender` 验证指定书目。
- 离线版仅需 `dist/offline/index.html`，可用现代浏览器单独打开。测试先比对内嵌媒体与源文件，再向断网的 Chromium 注入单份 HTML，拒绝所有外部请求，并再次核对声音设置。此检查不覆盖文件管理器的打开方式、系统对本地文件的限制及真机内存上限。通过后同目录会生成 `offline-checks.json`。部分移动设备的文件预览器无法运行网页脚本，可使用 PDF 版。

## 打印版和电子书

`scripts/picture_books.py` 可在本地导出 PDF 分册及合订本。安装 `python -m pip install -r scripts/requirements-print.txt`，将 LXGWWenKai-Regular.ttf、ZCOOLKuaiLe-Regular.ttf、NotoSans-Regular.ttf 和 NotoSans-Bold.ttf 放在同一个字体目录，再运行以下命令。复查无需字体。

```bash
python scripts/picture_books.py --fonts /path/to/fonts --out dist/print
python scripts/picture_books.py --out dist/print --verify-only
python scripts/reading_map.py --fonts /path/to/fonts --print-dir dist/print --out dist/LittleFox-Map.pdf
python scripts/reading_sampler.py --fonts /path/to/fonts --out dist/LittleFox-Sampler.pdf
```

选书表按年龄和主题排列 50 本书，提供勾选框及合订本页码，支持屏幕填写和打印。48 页的分级试读本《今晚，想读哪一本？》从每个年龄段各选一个完整故事，点封面跳转，最后一页有五个亲子小游戏。

EPUB 3 分册适合电子书阅读器，支持字号调整，拼音采用 ruby 注音。49 册附英文音频，播放需要阅读器支持 EPUB Media Overlays。其余 1 册为亲子共读。逐词点读、互动游戏与背景音乐请使用网页版或离线网页。生成 EPUB 还需安装 FFmpeg。完整校验请使用 JDK 11 或更新版本及 W3C EPUBCheck 5.4.0，解压时保留与 JAR 配套的 `lib/` 目录。

```bash
python scripts/epub_books.py --out dist/epub --epubcheck /path/to/epubcheck-5.4.0/epubcheck.jar
python scripts/epub_books.py --out dist/epub --verify-only --epubcheck /path/to/epubcheck-5.4.0/epubcheck.jar
```

不传 `--epubcheck` 时只运行项目内的图文、音频和文件结构检查。逐册报告要求 50 本电子书通过 EPUBCheck 且无警告。请先完成上面的全套浏览器回归（含 `--report`）、PDF 和 EPUB 导出，再执行以下命令。脚本会复查所有书目和文件摘要，输出附带封面缩略图和合订本页码的六页报告 `dist/LittleFox-QA.pdf`。

```bash
python scripts/edition_report.py --fonts /path/to/fonts --print-dir dist/print --epub-dir dist/epub
```

## 编辑与媒体

`content/level-*.json` 是故事源稿，包含中英文、重点词、释义、画面说明和读后题。`content/discover/` 按书和页码保存每道看图题、文字提示、找对后的回应和目标矩形。目标使用原图左上角为原点，两轴分别按千分比记录左、上、右、下边界。`content/order.json` 控制首页推荐顺序。`content/pinyin.json` 与 `content/title-pinyin.json` 分别保存逐页读音和书名检索拼音。`content/narration/` 保存英文段落与单词录音的起点、长度、逐词高亮、纯文字标记、共读时长和完整性摘要。正式书库保存在 `apps/web/public/books/<slug>/` 下，每册一个本书专用 MP3、一个封面、每页一张 WebP 及一份结构化清单。共享词音在 `books/words/`。录音索引中前两项为起点与时长（毫秒），若有第三项则为共享词音文件编号。

绘本馆的 50 张封面、360 张内页插图和书架插画由内置图像生成工具创作。全部正式版声音素材由内置 Sound 生成，包括 5 首各 48 秒的原创配乐、6 个互动音效、英文旁白和单词发音。导出时剪辑、平衡音量、处理音乐循环并对齐词句。插图和录音均随应用分发，运行时不会请求外部生成服务。

少量英文旁白在剪辑处会有音色变化。专名的英语发音和逐词高亮可能与预期略有出入。拼音与多音字做过校订。年龄和英语分级供选书参考。标题字体 ZCOOL KuaiLe 使用 SIL OFL，授权文本随站点分发。Three.js、React、Lucide 等许可详见 [第三方许可](THIRD_PARTY_NOTICES.txt)。打印版另使用霞鹜文楷与 Noto Sans。

## 英文机关书

在首页精选区下方打开 *Pip’s Honey Picnic*。从封面选择 **Bookshelf** 和 **Back to Little Fox Library** 可回到双语书架。书架和机关书使用各自的入口和素材，50 册书的收藏、进度和离线缓存继续沿用原格式。

- `npm run build` 生成 `apps/web/dist/`，包含 `stage/index.html`。托管时要保留子目录和静态资源路径。
- `npm run build:stage:offline` 单独生成 `dist/PaperStage.html`，可断网阅读。50 册书的离线版仍用 `npm run build:offline` 生成，独立文件之间无需互相引用。
- `npm run test:e2e` 运行机关书和书架入口测试。双语库逐册验证沿用 `npm run test:books`。详见[机关书运行和测试说明](docs/pop-up.md)。
