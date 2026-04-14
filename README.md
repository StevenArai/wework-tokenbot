# wework-tokenbot

企业微信 API 用量日报机器人，从 PostgreSQL 数据库读取昨日 API 用量数据，生成柱状图和饼环图，通过企业微信应用消息发送图文日报。

## 功能

- 从 PostgreSQL 数据库读取昨日 API 用量数据
- 自动生成柱状图（用户 Quota 消耗对比）和饼环图（Quota 消耗占比）
- 通过企业微信应用消息发送图文日报
- 支持中文字体渲染

## 快速开始

```bash
# 安装依赖
npm install

# 运行脚本
npm run report
```

## 配置

### 1. 数据库配置

编辑 `/home/steven/Downloads/tokenbot/config.env`：

```env
PG_HOST="39.97.3.137"
PG_PORT="5432"
PG_USER="root"
PG_PASSWORD="123456"
PG_DATABASE="new-api"
```

### 2. 企业微信配置

编辑 `.env` 文件：

```env
WEWORK_CORPID=ww2e72d23b2ee727e5
WEWORK_CORPSECRET=your_secret_here
WEWORK_CHAT_ID=ChenHan
WEWORK_AGENTID=1000011
IMAGE_PATH=cover.png
```

| 变量 | 说明 |
|------|------|
| WEWORK_CORPID | 企业 ID |
| WEWORK_CORPSECRET | 应用的凭证密钥 |
| WEWORK_CHAT_ID | 接收消息的用户/部门/标签 |
| WEWORK_AGENTID | 企业应用 ID |
| IMAGE_PATH | 封面图片路径（可选） |

## 文件说明

- `send-db-report.ts` - 主脚本（TypeScript 源码）
- `.env` - 企业微信配置
- `config.env` - 数据库配置（外部路径）

## 依赖

- `postgres` - PostgreSQL 客户端
- `@napi-rs/canvas` - Canvas 绘图（用于生成图表）
- `tsx` - TypeScript 执行器（无需编译直接运行 TS）
- `dotenv` - 环境变量加载
