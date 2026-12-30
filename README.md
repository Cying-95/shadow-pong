# 皮影乒乓 · Shadow Puppet Ping Pong

在浏览器里用手掌操纵皮影人打乒乓球。识别全部在本地浏览器运行，画面不上传：MediaPipe Pose Landmarker 从手臂和身体定位手（戴手套也能用），Hand Landmarker 在能看清手指时提高精度并识别握拳。

本副本的 GitHub Pages 地址（启用后生效）：https://cying-95.github.io/shadow-pong/

修改本仓库 main 分支上的 game.js 或 index.html 后，等待 Pages 部署完成，刷新上面的页面即可测试。

- 单人：举手对战电脑（三档难度）
- 双人：两人并排，各用一只手同屏对打
- 无摄像头：鼠标 / 手指触屏也能玩
- 支持电脑内置摄像头、外接 USB 摄像头、手机前置 / 后置摄像头，可在菜单或游戏中切换
- 握拳或把另一只手举过头顶 = 吐舌头嘲讽；向前快速挥拍 = 扣杀
- 戴手套也能玩（毛线、皮、乳胶、劳保、滑雪手套、连指手套等），让肩膀和手臂进入画面更稳
- 在微信、小红书等 App 内打开时，如果摄像头不可用，会提示「在浏览器打开」

本地运行：`python3 -m http.server 8000`，打开 http://localhost:8000 （摄像头需要 localhost 或 HTTPS）。
