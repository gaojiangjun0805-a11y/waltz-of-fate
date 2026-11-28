# 命运华尔兹 · 非商用试玩

通过 HTTP 服务打开 [命运华尔兹](index.html)，在页面顶部切换单人或双人模式。也可直接进入[双人模式](index.html?mode=duo)。

## 资源来源

- 游戏配乐《命运华尔兹 · 月下回旋》由 Suno 生成，网页优先播放该录音的轻量 AAC 版，原始 MP3 用于兼容回退。模型和程序的许可不适用于该配乐。 [Suno 歌曲页](https://suno.com/song/809656c4-2002-4ce4-87d2-238fc97c9a82)
- 舞者由 MB-Lab 人体网格、骨骼和肤色贴图衍生。ManuelbastioniLAB © 2015–2018 Manuel Bastioni。GLB 模型及 `source/` 中的可编辑 Blender 模型按 AGPL-3.0 提供，见 [上游许可声明](assets/MB-Lab-LICENSE.txt) 和 [AGPL-3.0 全文](source/agpl-3.0.txt)。服装、鞋和发型为本游戏制作。
- `source/generate_dancers.py` 是模型生成脚本。以 Blender 5.1 和 MB-Lab 运行，最后一个参数是模型输出目录。加入 `--editable` 可导出嵌入贴图的可编辑 Blender 文件。
- 网页使用轻量舞者模型。可用 Blender 打开对应的 `.blend` 文件，以 `--python source/optimize_web_dancer.py -- 输出.glb` 导出轻量模型。
- Three.js 的许可见 [vendor/LICENSE](vendor/LICENSE)。
