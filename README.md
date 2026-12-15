# 皮影乒乓 · Shadow Puppet Ping Pong

在浏览器里用手掌操纵皮影人打乒乓球。手部识别（MediaPipe Hand Landmarker）全部在本地浏览器运行，画面不上传。

在线玩：https://fruitrabbit.github.io/shadow-pong/

- 单人：举手对战电脑（三档难度）
- 双人：两人并排，各用一只手同屏对打
- 无摄像头：鼠标 / 手指触屏也能玩
- 支持电脑内置摄像头、外接 USB 摄像头、手机前置 / 后置摄像头，可在菜单或游戏中切换
- 握拳 = 吐舌头嘲讽；向前快速挥拍 = 扣杀

本地运行：`python3 -m http.server 8000`，打开 http://localhost:8000 （摄像头需要 localhost 或 HTTPS）。
