# 赛博烧金纸 · 无烟小金炉

手机竖屏的无烟烧金纸小站。上滑金纸送入炉中，每叠五十张。张数是虚拟计数，不扣真钱，不测运势，没有广告。

八座名山各有一尊香炉（泰山、五台山、龙虎山、普陀山、峨眉山、武当山、青城山、华山），图片在 `assets/furnaces/`，炉口位置按 `furnace-coordinates.json` 的测量值写在 `js/data.js` 里。炉火由 WebGL 片元着色器实时生成（`js/fire.js`），不支持 WebGL 时自动换成 Canvas 粒子火焰；地址后加 `?fire=canvas` 可强制查看降级效果。

本地打开：

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

进度保存在浏览器本地。
