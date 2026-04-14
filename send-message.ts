import { readFileSync } from "node:fs";
import { basename } from "node:path";

/**
 * 获取 access_token
 * @param corpid - 企业 ID
 * @param corpsecret - 应用的凭证密钥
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
 * 上传临时素材到企业微信
 * @param accessToken - 调用接口凭证
 * @param filePath - 文件路径
 * @param type - 媒体文件类型：image, voice, video, file
 */
async function uploadMedia(
  accessToken: string,
  filePath: string,
  type: "image" | "voice" | "video" | "file"
) {
  const file = Bun.file(filePath);
  const formData = new FormData();
  formData.append("media", file, basename(filePath));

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
 * @param accessToken - 调用接口凭证
 * @param agentId - 企业应用的 id
 * @param toUser - 成员 ID 列表
 * @param thumbMediaId - 图文消息缩略图的 media_id
 */
async function sendMpNewsMessage(
  accessToken: string,
  agentId: number,
  toUser: string,
  thumbMediaId: string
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
              title: "Title",
              thumb_media_id: thumbMediaId,
              author: "Author",
              content_source_url: "https://work.weixin.qq.com",
              content: "Content",
              digest: "Digest description",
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

// 主流程
async function main() {
  const corpid = process.env.WEWORK_CORPID;
  const corpsecret = process.env.WEWORK_CORPSECRET;
  const agentId = parseInt(process.env.WEWORK_AGENTID || "1000011");
  const toUser = process.env.WEWORK_CHAT_ID || "ChaoXingXueXiTong";
  const imagePath = process.env.IMAGE_PATH || "cover.png";

  if (!corpid || !corpsecret) {
    throw new Error("请设置环境变量 WEWORK_CORPID 和 WEWORK_CORPSECRET");
  }

  // 1. 获取 access_token
  console.log("正在获取 access_token...");
  const accessToken = await getAccessToken(corpid, corpsecret);
  console.log(`access_token 获取成功，有效期 2 小时`);

  // 2. 上传缩略图
  console.log(`正在上传图片：${imagePath}`);
  const thumbMediaId = await uploadMedia(accessToken, imagePath, "image");
  console.log(`图片上传成功，media_id: ${thumbMediaId}`);

  // 3. 发送图文消息
  console.log(`正在发送消息到：${toUser}`);
  await sendMpNewsMessage(accessToken, agentId, toUser, thumbMediaId);
  console.log("消息发送成功");
}

main().catch((err) => {
  console.error("执行失败:", err);
  process.exit(1);
});
