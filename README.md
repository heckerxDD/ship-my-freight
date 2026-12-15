# Ship My Freight

Convince your firend to load your freight onto the ship, earn more money than everybody else!

四人港口谈判派对游戏，中文名待定。当前浏览器 Demo 实现规则 v0.1.1 的首艘教学船：四个独立座位可以摆箱报价、签约、出牌、挂钩并发船分账。

## 启动

在仓库根目录用 Python 3.10 或更新版本运行：

```sh
python server.py
```

打开 http://127.0.0.1:3000 。独自试玩时点「单人试演」，在同一窗口切换四个角色。谈判不限时，混战自动切到下一个行动者。

把鼠标移到操作按钮上或用 Tab 切换焦点，查看自己和其他三人的分账变化。触屏点一次预览，再点同一个操作执行。要价仍需甲选货，签约后的预估收入也会受出牌影响。只有发船时钱才进钱包。

朋友联机时，由房主点「创建房间」。同一局域网的朋友用房主的局域网 IP 和端口 3000 访问，用房间码加入。第四人入座后，谈判计时开始。试玩采用固定发牌，服务重启会清空房间。

## 验证

```sh
python -m unittest -v
```

[开桌说明](docs/试玩说明.txt) · [首船验收](docs/首船验收.txt) · [可打印规则册](docs/harbor-rules.pdf) · [规则源稿](docs/harbor-rules.html)
