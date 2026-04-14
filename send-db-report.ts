import postgres from "postgres";
import { createCanvas } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";
import * as dotenv from "dotenv";

// 加载 .env 文件
dotenv.config();

// 从 config.env 读取数据库配置
function loadEnvConfig() {
  // 尝试多个可能的位置
  const possiblePaths = [
    "./config.env",
    "../tokenbot/config.env",
    "/home/steven/Downloads/tokenbot/config.env"
  ];

  let envContent: string;
  for (const path of possiblePaths) {
    try {
      envContent = readFileSync(path, "utf-8");
      console.log(`已加载配置文件：${path}`);
      break;
    } catch {
      continue;
    }
  }

  if (!envContent) {
    // 从环境变量读取
    const config: Record<string, string> = {
      PG_HOST: process.env.PG_HOST || "localhost",
      PG_PORT: process.env.PG_PORT || "5432",
      PG_USER: process.env.PG_USER || "root",
      PG_PASSWORD: process.env.PG_PASSWORD || "",
      PG_DATABASE: process.env.PG_DATABASE || "new-api",
    };
    return config;
  }

  const config: Record<string, string> = {};
  for (const line of envContent.split("\n")) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (match) {
      const key = match[1].trim();
      const value = match[2].replace(/^["']|["']$/g, "");
      config[key] = value;
    }
  }
  return config;
}

/**
 * 获取 access_token
 */
async function getAccessToken(corpid: string, corpsecret: string) {
  const res = await fetch(
    `https://qyapi.weixin.qq.com/cgi-bin/gettoken?corpid=${corpid}&corpsecret=${corpsecret}`,
    { method: "GET" }
  );

  const data = await res.json();
  console.log("获取 token 结果:", data);

  if (data.errcode !== 0) {
    throw new Error(`获取 access_token 失败：${data.errmsg}`);
  }

  return data.access_token;
}

/**
 * 上传图文消息内的图片（获取永久 URL）
 */
async function uploadImageForUrl(accessToken: string, filePath: string) {
  const fileContent = readFileSync(filePath);
  const fileName = filePath.split("/").pop() || "image.png";

  const formData = new FormData();
  const blob = new Blob([fileContent], { type: "image/png" });
  formData.append("media", blob, fileName);

  const res = await fetch(
    `https://qyapi.weixin.qq.com/cgi-bin/media/uploadimg?access_token=${accessToken}`,
    {
      method: "POST",
      body: formData,
    }
  );

  const data = await res.json();
  console.log("上传图片获取 URL 结果:", data);

  if (data.errcode !== 0) {
    throw new Error(`上传图片失败：${data.errmsg}`);
  }

  return data.url;
}

/**
 * 上传临时素材到企业微信（用于封面缩略图）
 */
async function uploadMedia(
  accessToken: string,
  filePath: string,
  type: "image" | "voice" | "video" | "file"
) {
  const fileContent = readFileSync(filePath);
  const fileName = filePath.split("/").pop() || "image.png";

  const formData = new FormData();
  const blob = new Blob([fileContent], { type: "image/png" });
  formData.append("media", blob, fileName);

  const res = await fetch(
    `https://qyapi.weixin.qq.com/cgi-bin/media/upload?access_token=${accessToken}&type=${type}`,
    {
      method: "POST",
      body: formData,
    }
  );

  const data = await res.json();
  console.log("上传素材结果:", data);

  if (data.errcode !== 0) {
    throw new Error(`上传素材失败：${data.errmsg}`);
  }

  return data.media_id;
}

/**
 * 发送企业应用消息（图文消息）
 */
async function sendMpNewsMessage(
  accessToken: string,
  agentId: number,
  toUser: string,
  thumbMediaId: string,
  title: string,
  content: string,
  digest: string
) {
  const res = await fetch(
    `https://qyapi.weixin.qq.com/cgi-bin/message/send?access_token=${accessToken}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        touser: toUser,
        msgtype: "mpnews",
        agentid: agentId,
        mpnews: {
          articles: [
            {
              title: title,
              thumb_media_id: thumbMediaId,
              author: "System",
              content_source_url: "",
              content: content,
              digest: digest,
            },
          ],
        },
        safe: 0,
      }),
    }
  );

  const data = await res.json();
  console.log("发送消息结果:", data);

  if (data.errcode !== 0) {
    throw new Error(`发送消息失败：${data.errmsg}`);
  }

  return data;
}

/**
 * 从 PostgreSQL 获取昨日 API 用量数据
 */
async function getYesterdayUsage(sql: postgres.Sql) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const dateStr = yesterday.toISOString().split("T")[0];

  const result = await sql`
    SELECT u.username,
           u.display_name,
           COUNT(*) AS req_count,
           COALESCE(SUM(l.prompt_tokens), 0) AS input_tokens,
           COALESCE(SUM(l.completion_tokens), 0) AS output_tokens,
           COALESCE(SUM(l.quota), 0) AS total_quota
    FROM logs l
    JOIN users u ON l.user_id = u.id
    WHERE to_timestamp(l.created_at) >= ${`${dateStr} 00:00:00`}
      AND to_timestamp(l.created_at) < ${`${dateStr} 00:00:00`}::timestamp + interval '1 day'
      AND u.username NOT IN ('adminicc', 'chenhan')
    GROUP BY u.username, u.display_name
    ORDER BY total_quota DESC;
  `;

  return result;
}

/**
 * 生成柱状图
 */
async function generateBarChart(rows: any[], outputPath: string) {
  const canvas = createCanvas(800, 450);
  const ctx = canvas.getContext("2d");

  // 背景
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 800, 450);

  // 标题
  ctx.fillStyle = "#333333";
  ctx.font = "bold 22px 'Noto Sans CJK SC', 'WenQuanYi Micro Hei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("用户 Quota 消耗对比", 400, 40);

  const data = rows.map((row) => ({
    name: row.display_name || row.username,
    quota: Number(row.total_quota) || 0,
  }));

  const maxValue = Math.max(...data.map((d) => d.quota), 1);
  const chartHeight = 300;
  const chartTop = 70;
  const startX = 60;
  const endX = 780;
  const chartWidth = endX - startX;

  const numBars = data.length;
  const totalBarWidth = chartWidth / numBars;
  const barWidth = Math.min(70, totalBarWidth * 0.7);

  const colors = [
    "#5470c6", "#91cc75", "#fac858", "#ee6666", "#73c0de", "#3ba272",
    "#fc8452", "#9a60b4", "#ea7ccc", "#4db3ff",
  ];

  data.forEach((d, i) => {
    const x = startX + i * totalBarWidth + (totalBarWidth - barWidth) / 2;
    const barHeight = (d.quota / maxValue) * chartHeight;
    const y = chartTop + chartHeight - barHeight;

    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(x, y, barWidth, barHeight);

    ctx.fillStyle = "#333333";
    ctx.font = "bold 16px 'Noto Sans CJK SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(d.quota.toLocaleString(), x + barWidth / 2, y - 8);

    ctx.font = "bold 16px 'Noto Sans CJK SC', sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(d.name, x + barWidth / 2, chartTop + chartHeight + 30);
  });

  ctx.strokeStyle = "#cccccc";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(startX - 10, chartTop);
  ctx.lineTo(startX - 10, chartTop + chartHeight);
  ctx.lineTo(endX, chartTop + chartHeight);
  ctx.stroke();

  ctx.fillStyle = "#666666";
  ctx.font = "12px 'Noto Sans CJK SC', sans-serif";
  ctx.textAlign = "right";
  for (let i = 0; i <= 4; i++) {
    const value = (maxValue * i) / 4;
    const y = chartTop + chartHeight - (chartHeight * i) / 4;
    ctx.fillText(value.toLocaleString(), startX - 15, y + 4);
  }

  const buffer = canvas.toBuffer("image/png");
  writeFileSync(outputPath, buffer);
  console.log(`柱状图已保存到：${outputPath}`);
}

/**
 * 生成饼环图
 */
async function generatePieChart(rows: any[], outputPath: string) {
  const canvas = createCanvas(800, 450);
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, 800, 450);

  ctx.fillStyle = "#333333";
  ctx.font = "bold 22px 'Noto Sans CJK SC', 'WenQuanYi Micro Hei', sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("Quota 消耗占比", 400, 40);

  const data = rows.map((row) => ({
    name: row.display_name || row.username,
    quota: Number(row.total_quota) || 0,
  }));

  const totalQuota = data.reduce((sum, d) => sum + d.quota, 0);

  const colors = [
    "#5470c6", "#91cc75", "#fac858", "#ee6666", "#73c0de", "#3ba272",
    "#fc8452", "#9a60b4", "#ea7ccc", "#4db3ff",
  ];

  const numItems = data.length;
  const legendWidth = 200;
  const pieCenterX = 800 / 2 - legendWidth / 2 - 80;
  const pieCenterY = 450 / 2 + 10;

  const maxRadius = Math.min(180, (450 - 100) / 2 - 20);
  const outerRadius = Math.max(100, maxRadius);
  const innerRadius = outerRadius * 0.55;

  let startAngle = -Math.PI / 2;

  data.forEach((d, i) => {
    const sliceAngle = (d.quota / totalQuota) * 2 * Math.PI;
    const endAngle = startAngle + sliceAngle;

    ctx.beginPath();
    ctx.arc(pieCenterX, pieCenterY, outerRadius, startAngle, endAngle);
    ctx.arc(pieCenterX, pieCenterY, innerRadius, endAngle, startAngle, true);
    ctx.closePath();

    ctx.fillStyle = colors[i % colors.length];
    ctx.fill();

    startAngle = endAngle;
  });

  const legendX = pieCenterX + outerRadius + 60;
  const legendItemHeight = 32;
  const totalLegendHeight = numItems * legendItemHeight;
  let legendY = (450 - totalLegendHeight) / 2 + 20;

  data.forEach((d, i) => {
    const percent = ((d.quota / totalQuota) * 100).toFixed(1);
    const displayName = d.name;

    ctx.fillStyle = colors[i % colors.length];
    ctx.fillRect(legendX, legendY - 16, 20, 20);

    ctx.fillStyle = "#333333";
    ctx.font = "15px 'Noto Sans CJK SC', 'WenQuanYi Micro Hei', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText(`${displayName}: ${percent}%`, legendX + 28, legendY + 3);

    legendY += legendItemHeight;
  });

  const buffer = canvas.toBuffer("image/png");
  writeFileSync(outputPath, buffer);
  console.log(`饼环图已保存到：${outputPath}`);
}

/**
 * 格式化用量数据为 HTML
 */
function formatUsageData(rows: any[], barChartUrl: string, pieChartUrl: string) {
  if (rows.length === 0) {
    return { content: "昨日无 API 调用记录", digest: "无数据" };
  }

  let totalQuota = 0;
  let totalReq = 0;

  let content = "";

  content += `<img src="${barChartUrl}" style="max-width: 100%; height: auto;" />`;
  content += `<img src="${pieChartUrl}" style="max-width: 100%; height: auto;" />`;

  content += "<h4>详细数据</h4>";
  content += "<table border='1' cellpadding='5' style='border-collapse:collapse;width:100%;text-align:center;'>";
  content += "<tr style='background:#f5f5f5;'><th>用户名</th><th>请求次数</th><th>输入 Tokens</th><th>输出 Tokens</th><th>消耗 Quota</th></tr>";

  for (const row of rows) {
    const displayName = row.display_name || row.username;
    const reqCount = Number(row.req_count) || 0;
    const inputTokens = Number(row.input_tokens) || 0;
    const outputTokens = Number(row.output_tokens) || 0;
    const quota = Number(row.total_quota) || 0;

    content += `<tr><td style='text-align:center;'>${displayName}</td><td style='text-align:center;'>${reqCount}</td><td style='text-align:center;'>${inputTokens}</td><td style='text-align:center;'>${outputTokens}</td><td style='text-align:center;'>${quota}</td></tr>`;
    totalQuota += quota;
    totalReq += reqCount;
  }

  content += "</table>";
  content += `<p style='margin-top:15px;'><strong>合计</strong>: ${totalReq} 次请求，总消耗 ${totalQuota} quota</p>`;

  const digest = `总计：${totalReq} 次请求，消耗 ${totalQuota} quota`;

  return { content, digest };
}

// 主流程
async function main() {
  const config = loadEnvConfig();
  const agentId = parseInt(process.env.WEWORK_AGENTID || "1000011");
  const toUser = process.env.WEWORK_CHAT_ID || "ChaoXingXueXiTong";
  const coverImagePath = process.env.IMAGE_PATH || "cover.png";

  const corpid = process.env.WEWORK_CORPID;
  const corpsecret = process.env.WEWORK_CORPSECRET;

  if (!corpid || !corpsecret) {
    throw new Error("请设置环境变量 WEWORK_CORPID 和 WEWORK_CORPSECRET");
  }

  console.log("正在连接数据库获取用量数据...");
  const sql = postgres({
    host: config.PG_HOST,
    port: parseInt(config.PG_PORT),
    username: config.PG_USER,
    password: config.PG_PASSWORD,
    database: config.PG_DATABASE,
  });

  const rows = await getYesterdayUsage(sql);
  await sql.end();

  console.log(`获取到 ${rows.length} 条记录`);

  console.log("正在生成图表...");
  const barChartPath = "/tmp/bar_chart.png";
  const pieChartPath = "/tmp/pie_chart.png";

  if (rows.length > 0) {
    await generateBarChart(rows, barChartPath);
    await generatePieChart(rows, pieChartPath);
  } else {
    const canvas = createCanvas(400, 200);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, 400, 200);
    ctx.fillStyle = "#999999";
    ctx.font = "16px Arial";
    ctx.textAlign = "center";
    ctx.fillText("无数据", 200, 100);
    const buffer = canvas.toBuffer("image/png");
    writeFileSync(barChartPath, buffer);
    writeFileSync(pieChartPath, buffer);
  }

  console.log("正在获取 access_token...");
  const accessToken = await getAccessToken(corpid, corpsecret);
  console.log(`access_token 获取成功，有效期 2 小时`);

  console.log("正在上传柱状图获取 URL...");
  const barChartUrl = await uploadImageForUrl(accessToken, barChartPath);
  console.log(`柱状图 URL: ${barChartUrl}`);

  console.log("正在上传饼环图获取 URL...");
  const pieChartUrl = await uploadImageForUrl(accessToken, pieChartPath);
  console.log(`饼环图 URL: ${pieChartUrl}`);

  console.log(`正在上传封面图：${coverImagePath}`);
  const thumbMediaId = await uploadMedia(accessToken, coverImagePath, "image");
  console.log(`封面图上传成功，media_id: ${thumbMediaId}`);

  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const dateStr = yesterday.toISOString().split("T")[0];
  const title = `📊 API 用量日报 (${dateStr})`;

  const { content, digest } = formatUsageData(rows, barChartUrl, pieChartUrl);

  console.log(`正在发送消息到：${toUser}`);
  await sendMpNewsMessage(
    accessToken,
    agentId,
    toUser,
    thumbMediaId,
    title,
    content,
    digest
  );
  console.log("消息发送成功");
}

main().catch((err) => {
  console.error("执行失败:", err);
  process.exit(1);
});
