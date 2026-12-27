# 小狐绘本馆逐册回归记录

**50 / 50 通过**　360 页　410 张封面与插图　6562 个英文点读位置

英文旁白覆盖 354 页，另有 6 页采用亲子共读。275 个英文词位只显示文本。中文可显示汉字和拼音，自动翻页时无中文旁白。

测试时间为 2026-12-26T11:05:10.342Z。使用 Playwright 和 Chromium 156.0.8078.79 在生产构建上模拟触屏，分别以横屏 1180 × 820 和竖屏 390 × 844 跑完全部绘本。共核对 720 个页面，每页实测看图和找词两种游戏。

看图题均先点错，再核对两级提示，按原图坐标点中目标，确认答对回应和星星数量。每本书都检查重新答题、键盘操作和刷新后的进度。

每册从搜索进入，核对封面、每页插图、双语文本和逐字拼音。实际操作放大、词卡、自动朗读或定时翻页、暂停续播、点读、翻页、答错重试、读后题、收藏与断点续读。浏览器实际解码并检查了 4432 个非静音片段，音频列按册内去重后的片段数统计。同一单词跨书分别计数。

每本书的核验还包括压缩后还原的书稿与源稿一致、媒体引用、时间轴及交互结构。横屏和竖屏均检查正文阅读按钮最小边长 44 CSS 像素。窄屏允许纵向滚动。报告中的显存为三页滑动窗口的模型估算。测试覆盖浏览器模拟环境，无实机或人工评审认证。

每册 SHA-256 按发布版书稿、封面、内页顺序、该书录音、按路径排序并去重的共享录音依次计算。网页和单文件使用同一份发布版书稿。

执行 `npm run build && npm run test:books` 可复查。加上 `-- --report` 可以在所有检查成功后更新本表及每册的 JSON 报告。

| 序号 | 书名与详细报告 | 分级 | 主题 | 页数 | 有旁白页 | 点读位置 | 纯文字词位 | 音频 | 平板横屏 | 手机竖屏 |
| ---: | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | [小熊借月亮](../apps/web/public/books/bear-borrows-the-moon/verification-report.json) | 幼儿启蒙 2–3 岁 | 友情与爱 | 6 | 6 | 35 | 0 | 33 | 6 页通过 | 6 页通过 |
| 2 | [云朵面包店](../apps/web/public/books/cloud-bakery/verification-report.json) | 幼儿启蒙 2–3 岁 | 奇幻想象 | 6 | 6 | 13 | 18 | 15 | 6 页通过 | 6 页通过 |
| 3 | [蜗牛的近路](../apps/web/public/books/snail-shortcut/verification-report.json) | 一二年级 6–7 岁 | 友情与爱 | 6 | 6 | 101 | 6 | 76 | 6 页通过 | 6 页通过 |
| 4 | [鱼灯游上街](../apps/web/public/books/fish-lantern-parade/verification-report.json) | 三四年级 8–9 岁 | 人文艺术 | 9 | 9 | 197 | 8 | 131 | 9 页通过 | 9 页通过 |
| 5 | [小鲸鱼，换口气](../apps/web/public/books/whale-takes-a-breath/verification-report.json) | 幼儿启蒙 2–3 岁 | 自然科学 | 6 | 6 | 37 | 0 | 32 | 6 页通过 | 6 页通过 |
| 6 | [缝星星的女孩](../apps/web/public/books/star-mender/verification-report.json) | 五六年级 10–12 岁 | 奇幻想象 | 9 | 9 | 271 | 12 | 148 | 9 页通过 | 9 页通过 |
| 7 | [小狐狸的云海](../apps/web/public/books/fox-above-the-clouds/verification-report.json) | 一二年级 6–7 岁 | 探索冒险 | 6 | 6 | 87 | 1 | 66 | 6 页通过 | 6 页通过 |
| 8 | [小虎舞狮](../apps/web/public/books/tiger-cubs-lion-dance/verification-report.json) | 学前阅读 4–5 岁 | 人文艺术 | 6 | 6 | 59 | 4 | 54 | 6 页通过 | 6 页通过 |
| 9 | [叶子小船，出发！](../apps/web/public/books/leaf-boat-ahoy/verification-report.json) | 幼儿启蒙 2–3 岁 | 探索冒险 | 6 | 6 | 31 | 1 | 30 | 6 页通过 | 6 页通过 |
| 10 | [外婆的长围巾](../apps/web/public/books/grandmas-long-scarf/verification-report.json) | 学前阅读 4–5 岁 | 友情与爱 | 6 | 6 | 59 | 1 | 50 | 6 页通过 | 6 页通过 |
| 11 | [袜子侦探](../apps/web/public/books/sock-detective/verification-report.json) | 一二年级 6–7 岁 | 生活认知 | 6 | 6 | 87 | 7 | 71 | 6 页通过 | 6 页通过 |
| 12 | [章鱼气鼓鼓](../apps/web/public/books/coral-grumbles/verification-report.json) | 一二年级 6–7 岁 | 情绪成长 | 6 | 6 | 94 | 4 | 73 | 6 页通过 | 6 页通过 |
| 13 | [种子伸懒腰](../apps/web/public/books/seed-stretches/verification-report.json) | 幼儿启蒙 2–3 岁 | 自然科学 | 6 | 6 | 29 | 2 | 27 | 6 页通过 | 6 页通过 |
| 14 | [云朵洗衣铺](../apps/web/public/books/cloud-laundry/verification-report.json) | 三四年级 8–9 岁 | 奇幻想象 | 9 | 9 | 175 | 8 | 111 | 9 页通过 | 9 页通过 |
| 15 | [慢慢探出头](../apps/web/public/books/hedgehog-peeks-out/verification-report.json) | 幼儿启蒙 2–3 岁 | 情绪成长 | 6 | 6 | 11 | 19 | 16 | 6 页通过 | 6 页通过 |
| 16 | [沙丘在吹口哨](../apps/web/public/books/dune-whistle/verification-report.json) | 一二年级 6–7 岁 | 探索冒险 | 6 | 6 | 96 | 4 | 69 | 6 页通过 | 6 页通过 |
| 17 | [雪地里的脚印](../apps/web/public/books/tracks-in-the-snow/verification-report.json) | 学前阅读 4–5 岁 | 探索冒险 | 6 | 6 | 61 | 0 | 56 | 6 页通过 | 6 页通过 |
| 18 | [伞上的鱼](../apps/web/public/books/umbrella-fish/verification-report.json) | 一二年级 6–7 岁 | 奇幻想象 | 6 | 6 | 106 | 3 | 71 | 6 页通过 | 6 页通过 |
| 19 | [豆浆店醒了](../apps/web/public/books/first-cup-of-soy/verification-report.json) | 学前阅读 4–5 岁 | 生活认知 | 6 | 6 | 63 | 2 | 55 | 6 页通过 | 6 页通过 |
| 20 | [蓝布上的花园](../apps/web/public/books/indigo-garden/verification-report.json) | 一二年级 6–7 岁 | 人文艺术 | 6 | 6 | 102 | 5 | 65 | 6 页通过 | 6 页通过 |
| 21 | [生气的小火车](../apps/web/public/books/grumpy-little-train/verification-report.json) | 幼儿启蒙 2–3 岁 | 情绪成长 | 6 | 0 | 27 | 1 | 23 | 6 页通过 | 6 页通过 |
| 22 | [午夜的花客](../apps/web/public/books/midnight-flower/verification-report.json) | 三四年级 8–9 岁 | 自然科学 | 9 | 9 | 184 | 2 | 128 | 9 页通过 | 9 页通过 |
| 23 | [影子赛跑](../apps/web/public/books/shadow-race/verification-report.json) | 一二年级 6–7 岁 | 自然科学 | 6 | 6 | 95 | 8 | 63 | 6 页通过 | 6 页通过 |
| 24 | [给风缝口袋](../apps/web/public/books/pocket-for-the-wind/verification-report.json) | 学前阅读 4–5 岁 | 奇幻想象 | 6 | 6 | 61 | 0 | 50 | 6 页通过 | 6 页通过 |
| 25 | [小象穿雨靴](../apps/web/public/books/elephant-boots/verification-report.json) | 幼儿启蒙 2–3 岁 | 生活认知 | 6 | 6 | 31 | 0 | 33 | 6 页通过 | 6 页通过 |
| 26 | [小碗长了嘴](../apps/web/public/books/clay-duck/verification-report.json) | 一二年级 6–7 岁 | 人文艺术 | 6 | 6 | 91 | 9 | 68 | 6 页通过 | 6 页通过 |
| 27 | [蝴蝶住过的小房子](../apps/web/public/books/home-of-a-butterfly/verification-report.json) | 学前阅读 4–5 岁 | 自然科学 | 6 | 6 | 56 | 6 | 52 | 6 页通过 | 6 页通过 |
| 28 | [最长的画](../apps/web/public/books/the-longest-picture/verification-report.json) | 三四年级 8–9 岁 | 友情与爱 | 9 | 9 | 192 | 6 | 128 | 9 页通过 | 9 页通过 |
| 29 | [墙上的小兔](../apps/web/public/books/rabbit-on-the-wall/verification-report.json) | 幼儿启蒙 2–3 岁 | 人文艺术 | 6 | 6 | 34 | 0 | 27 | 6 页通过 | 6 页通过 |
| 30 | [蜗牛的银丝带](../apps/web/public/books/silvery-snail-trail/verification-report.json) | 学前阅读 4–5 岁 | 自然科学 | 6 | 6 | 58 | 4 | 49 | 6 页通过 | 6 页通过 |
| 31 | [豌豆电梯](../apps/web/public/books/pea-pod-lift/verification-report.json) | 一二年级 6–7 岁 | 奇幻想象 | 6 | 6 | 90 | 4 | 68 | 6 页通过 | 6 页通过 |
| 32 | [哎呀，一大滴蓝！](../apps/web/public/books/blue-paint-splash/verification-report.json) | 学前阅读 4–5 岁 | 情绪成长 | 6 | 6 | 55 | 4 | 47 | 6 页通过 | 6 页通过 |
| 33 | [小勺去洗澡](../apps/web/public/books/spoon-in-the-bath/verification-report.json) | 幼儿启蒙 2–3 岁 | 生活认知 | 6 | 6 | 29 | 0 | 28 | 6 页通过 | 6 页通过 |
| 34 | [倒着走的脚印](../apps/web/public/books/backward-tracks/verification-report.json) | 三四年级 8–9 岁 | 探索冒险 | 9 | 9 | 201 | 4 | 119 | 9 页通过 | 9 页通过 |
| 35 | [我的声音好小](../apps/web/public/books/tiny-song/verification-report.json) | 学前阅读 4–5 岁 | 情绪成长 | 6 | 6 | 61 | 1 | 54 | 6 页通过 | 6 页通过 |
| 36 | [爸爸，咱们坐公交](../apps/web/public/books/bus-ride-with-dad/verification-report.json) | 学前阅读 4–5 岁 | 生活认知 | 6 | 6 | 58 | 1 | 47 | 6 页通过 | 6 页通过 |
| 37 | [会爬树的外套](../apps/web/public/books/cicada-coat/verification-report.json) | 三四年级 8–9 岁 | 自然科学 | 9 | 9 | 192 | 13 | 127 | 9 页通过 | 9 页通过 |
| 38 | [皮影小裁缝](../apps/web/public/books/shadow-tailor/verification-report.json) | 三四年级 8–9 岁 | 人文艺术 | 9 | 9 | 200 | 10 | 127 | 9 页通过 | 9 页通过 |
| 39 | [海雾中的灯塔](../apps/web/public/books/puffin-beacon/verification-report.json) | 三四年级 8–9 岁 | 探索冒险 | 9 | 9 | 201 | 7 | 123 | 9 页通过 | 9 页通过 |
| 40 | [番茄的旅行](../apps/web/public/books/last-tomato/verification-report.json) | 三四年级 8–9 岁 | 生活认知 | 9 | 9 | 211 | 9 | 149 | 9 页通过 | 9 页通过 |
| 41 | [再见，小乐队](../apps/web/public/books/goodbye-orchestra/verification-report.json) | 三四年级 8–9 岁 | 情绪成长 | 9 | 9 | 199 | 3 | 140 | 9 页通过 | 9 页通过 |
| 42 | [木匣里的春天](../apps/web/public/books/wooden-spring/verification-report.json) | 五六年级 10–12 岁 | 人文艺术 | 9 | 9 | 284 | 8 | 161 | 9 页通过 | 9 页通过 |
| 43 | [礁石上的钟](../apps/web/public/books/reef-clock/verification-report.json) | 五六年级 10–12 岁 | 自然科学 | 9 | 9 | 282 | 5 | 170 | 9 页通过 | 9 页通过 |
| 44 | [风里的邮局](../apps/web/public/books/wind-post/verification-report.json) | 五六年级 10–12 岁 | 探索冒险 | 9 | 9 | 272 | 14 | 164 | 9 页通过 | 9 页通过 |
| 45 | [走丢的音符](../apps/web/public/books/missing-note/verification-report.json) | 五六年级 10–12 岁 | 情绪成长 | 9 | 9 | 282 | 10 | 166 | 9 页通过 | 9 页通过 |
| 46 | [最后一班渡船](../apps/web/public/books/the-last-ferry/verification-report.json) | 五六年级 10–12 岁 | 友情与爱 | 9 | 9 | 283 | 8 | 160 | 9 页通过 | 9 页通过 |
| 47 | [星期六修理铺](../apps/web/public/books/saturday-repairs/verification-report.json) | 五六年级 10–12 岁 | 生活认知 | 9 | 9 | 270 | 7 | 175 | 9 页通过 | 9 页通过 |
| 48 | [会唱歌的风筝](../apps/web/public/books/singing-kite/verification-report.json) | 五六年级 10–12 岁 | 人文艺术 | 9 | 9 | 282 | 9 | 182 | 9 页通过 | 9 页通过 |
| 49 | [回声洞探险](../apps/web/public/books/cave-of-echoes/verification-report.json) | 五六年级 10–12 岁 | 探索冒险 | 9 | 9 | 275 | 9 | 178 | 9 页通过 | 9 页通过 |
| 50 | [雨燕住的城](../apps/web/public/books/city-of-swifts/verification-report.json) | 五六年级 10–12 岁 | 自然科学 | 9 | 9 | 292 | 8 | 177 | 9 页通过 | 9 页通过 |
