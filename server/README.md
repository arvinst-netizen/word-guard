# 单词守卫 4.0 · Oracle Cloud 轻量云端一键部署包

零外部依赖的 Node.js 22 轻量后端 + Caddy 自动 HTTPS，适合直接部署在 Oracle Cloud 免费层（`VM.Standard.E2.1.Micro` 1 核 1G 或 `VM.Standard.A1.Flex` ARM 均完美运行，常驻内存约 40–60 MB）。

## 提供的云端能力
- `GET/PUT /api/sync/:code`：6 位家庭守护口令多端云同步（支持二胎多档案隔离）
- `POST/GET /api/share`：班级听写与影子 PK 短链托管
- `POST /api/track`：国内直连可用的自有轻量匿名埋点
- `GET /api/dashboard?token=xxx`：管理员极简看板（同步档案数 + 事件统计）

## 快速部署步骤（Ubuntu / Oracle Linux）

1. **放行端口**：确保 OCI 安全列表放行 `TCP 80 / 443`，并在机内放行防火墙：
   ```bash
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
   sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
   sudo netfilter-persistent save
   ```
2. **拷贝 `server/` 目录并启动**：
   ```bash
   cd server
   export WG_DOMAIN="wg.yourdomain.com"       # 有域名填域名（自动签 HTTPS）；暂无域名可不设，默认 :80
   export ADMIN_TOKEN="换成你的强密码"
   docker compose up -d --build
   ```
3. **验证服务**：
   ```bash
   curl https://wg.yourdomain.com/api/health
   # 返回 {"ok":true,"version":"4.0","uptimeSec":...}
   ```
4. **在游戏内启用云同步**：
   - 打开《单词守卫 4.0》首页顶部中间「👤 小守卫 1 ▾」→ 点击「☁️ Oracle 云同步」；
   - 填入你的服务地址（如 `https://wg.yourdomain.com`）和 6 位守护口令，点击「上传本机进度」即可开启自动多端云同步！
