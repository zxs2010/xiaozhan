# xiaozhan

元宝游戏小站：手机竖屏小游戏合集，纯静态页面，直接打开或用任意静态服务即可运行。

## 目录

| 路径 | 说明 |
| --- | --- |
| `index.html` | 小站主页，游戏列表在页内 `GAMES` 数组里，新游戏加在最前面 |
| `100yuan.html` | 《100块，你能撑到第几天？》单文件版（CSS/JS/SVG/Web Audio 音效全部内联，零外部依赖，离线可玩，可直接打包抖音小站）；5 天消费抉择 + 种子随机事件，`?seed=XXXX` 进入同一挑战，默认当日种子 |
| `faxin.html` | 《发薪大作战》单文件版 |
| `shaojinzhi.html` | 《赛博烧金纸 · 无烟小金炉》单文件版（JS/CSS/字体/香炉图全部内联，离线可玩，可直接打包抖音小站） |
| `cyber-joss-paper/` | 《赛博烧金纸》拆分源码（`index.html`、`css/`、`js/`、`fonts/`、`assets/furnaces/`），二次开发改这里，说明见 `cyber-joss-paper/README.md` |

`cyber-joss-paper/` 使用 ES Module，需要通过静态服务访问，不能用 `file://` 直接打开；单文件版没有这个限制。

## 本地运行

```bash
python3 -m http.server 4173 --bind 127.0.0.1
# 主页      http://127.0.0.1:4173/
# 100块     http://127.0.0.1:4173/100yuan.html?seed=20270102
# 烧金纸    http://127.0.0.1:4173/shaojinzhi.html
# 烧金纸源码 http://127.0.0.1:4173/cyber-joss-paper/
```

## 交接

代码统一通过本仓库交接：新游戏提 PR 合入 `main`，拉取最新提交即可，不再传压缩包。
