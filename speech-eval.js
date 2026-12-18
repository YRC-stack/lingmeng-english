/* =========================================================
   灵梦英语 · 专业语音评测网关（零依赖，仅 Node 内置模块）
   - 默认 provider：Azure AI Speech「发音评估」短音频 REST API
   - 密钥只从「外置配置文件」或「环境变量」读取，绝不下发前端
   - 统一输出结构，直接复用前端 dubScore 的 {total,acc,flu,comp,diff,extra}
   - 云评测失败时返回 fallback:true，前端自动回退浏览器识别
   ========================================================= */
const fs = require('fs');
const path = require('path');
const https = require('https');

const CONFIG_LOCAL = path.join(__dirname, 'config', 'speech.local.json');
const CONFIG_EXAMPLE = path.join(__dirname, 'config', 'speech.example.json');

const DEFAULT = {
  provider: 'azure', enabled: false,
  azure: { key: '', region: 'eastus', endpoint: '', language: 'en-US' },
  timeoutMs: 20000, maxAudioSeconds: 30, fallbackToBrowser: true
};

function readConfig() {
  /* 环境变量优先级最高：比赛演示时可以不把密钥写到磁盘 */
  if (process.env.AZURE_SPEECH_KEY) {
    return {
      ...DEFAULT, enabled: true, provider: 'azure',
      azure: {
        key: process.env.AZURE_SPEECH_KEY,
        region: process.env.AZURE_SPEECH_REGION || 'eastus',
        endpoint: process.env.AZURE_SPEECH_ENDPOINT || '',
        language: process.env.AZURE_SPEECH_LANGUAGE || 'en-US'
      }
    };
  }
  for (const f of [CONFIG_LOCAL, CONFIG_EXAMPLE]) {
    try {
      const c = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (c && typeof c === 'object') return { ...DEFAULT, ...c, azure: { ...DEFAULT.azure, ...(c.azure || {}) } };
    } catch (e) { /* 文件不存在或格式错误 → 继续找下一个 */ }
  }
  return DEFAULT;
}

function status() {
  const c = readConfig();
  const mock = c.provider === 'mock' || process.env.LM_SPEECH_MOCK === '1';
  const configured = mock || !!(c.enabled && c.azure && c.azure.key);
  return {
    ok: true,
    enabled: !!configured,
    provider: mock ? 'mock' : (c.provider || 'azure'),
    engineLabel: mock ? '模拟评测（测试用）' : (configured ? 'Azure 发音评估' : '浏览器语音识别'),
    region: (c.azure && c.azure.region) || '',
    maxAudioSeconds: Number(c.maxAudioSeconds) || 30,
    fallbackToBrowser: c.fallbackToBrowser !== false,
    note: configured ? '' : '未配置密钥，当前使用浏览器识别。在 config/speech.local.json 填入 key 并设 enabled=true 后自动启用。'
  };
}

function buildEndpoint(c) {
  const az = c.azure || {};
  if (az.endpoint) {
    /* 自定义完整 URL（中国区 / 自定义域）：自动补上查询参数 */
    const u = new URL(az.endpoint);
    if (!u.searchParams.get('language')) u.searchParams.set('language', az.language || 'en-US');
    u.searchParams.set('format', 'detailed');
    return u.toString();
  }
  const region = az.region || 'eastus';
  const isCN = /^(chinanorth2?|chinaeast2?)$/i.test(region) || /azure\.cn/i.test(region);
  const host = isCN ? region + '.stt.speech.azure.cn' : region + '.stt.speech.microsoft.com';
  return 'https://' + host + '/speech/recognition/conversation/cognitiveservices/v1'
    + '?language=' + encodeURIComponent(az.language || 'en-US') + '&format=detailed';
}

function azureRequest(c, wav, refText) {
  return new Promise((resolve, reject) => {
    const az = c.azure || {};
    let url;
    try { url = new URL(buildEndpoint(c)); } catch (e) { return reject(new Error('评测地址配置错误')); }
    const paJson = JSON.stringify({
      ReferenceText: refText,
      GradingSystem: 'HundredMark',
      Granularity: 'Phoneme',
      Dimension: 'Comprehensive'
    });
    const req = https.request({
      hostname: url.hostname,
      port: url.port || 443,
      path: url.pathname + url.search,
      method: 'POST',
      timeout: Number(c.timeoutMs) || 20000,
      headers: {
        'Ocp-Apim-Subscription-Key': az.key,
        'Content-Type': 'audio/wav; codecs=audio/pcm; samplerate=16000',
        'Accept': 'application/json',
        'Pronunciation-Assessment': Buffer.from(paJson, 'utf8').toString('base64'),
        'Content-Length': wav.length
      }
    }, res => {
      const chunks = [];
      res.on('data', d => chunks.push(d));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        if (res.statusCode < 200 || res.statusCode >= 300)
          return reject(new Error('Azure HTTP ' + res.statusCode + '：' + text.slice(0, 160)));
        try { resolve(JSON.parse(text)); }
        catch (e) { reject(new Error('Azure 返回非 JSON：' + text.slice(0, 120))); }
      });
    });
    req.on('timeout', () => req.destroy(new Error('评测请求超时')));
    req.on('error', reject);
    req.end(wav);
  });
}

/* 把 Azure 的逐词结果映射成前端 dubScore 的形状 */
function mapResult(raw, refText) {
  if (!raw || raw.RecognitionStatus !== 'Success')
    return { ok: false, error: 'Azure 未能识别：' + ((raw && raw.RecognitionStatus) || '空响应') };
  const nb = (raw.NBest || [])[0];
  if (!nb) return { ok: false, error: 'Azure 未返回评测结果' };
  const pa = nb.PronunciationAssessment || {};
  const clamp = n => Math.max(0, Math.min(100, Math.round(Number(n) || 0)));
  /* 前端 dubMarkedHTML 按原文 split(/\s+/) 索引 diff，所以数组必须逐词等长 */
  const refTokens = refText.split(/\s+/).filter(Boolean);
  const azWords = nb.Words || [];
  const diff = refTokens.map((tok, i) => {
    const w = tok.replace(/[^A-Za-z']/g, '') || tok;
    const item = azWords[i];
    if (!item) return { w, s: 'miss' };
    const p = item.PronunciationAssessment || {};
    const score = p.AccuracyScore == null ? 100 : Number(p.AccuracyScore);
    const err = p.ErrorType || 'None';
    const hard = ['Omission', 'Insertion', 'Mispronunciation'].includes(err);
    if (hard) return { w, s: score < 45 ? 'miss' : 'fuzzy' };
    if (score >= 75) return { w, s: 'ok' };
    if (score >= 50) return { w, s: 'fuzzy' };
    return { w, s: 'miss' };
  });
  return {
    ok: true,
    engine: 'azure',
    engineLabel: 'Azure 发音评估',
    total: clamp(pa.PronScore),
    acc: clamp(pa.AccuracyScore),
    flu: clamp(pa.FluencyScore),
    comp: clamp(pa.CompletenessScore),
    diff,
    extra: azWords.slice(refTokens.length).map(x => x.Word).filter(Boolean),
    said: raw.DisplayText || nb.Display || ''
  };
}

/* 测试用模拟响应：走与真实调用完全相同的映射逻辑 */
function fakeAzure(refText) {
  const words = refText.split(/\s+/).map(w => w.replace(/[^A-Za-z']/g, '')).filter(Boolean);
  return {
    RecognitionStatus: 'Success', DisplayText: refText,
    NBest: [{
      Confidence: 0.93,
      PronunciationAssessment: { AccuracyScore: 88, FluencyScore: 84, CompletenessScore: 92, PronScore: 87 },
      Words: words.map((w, i) => ({
        Word: w,
        PronunciationAssessment: { AccuracyScore: i === 2 ? 58 : 96, ErrorType: i === 2 ? 'Mispronunciation' : 'None' }
      }))
    }]
  };
}

function validateWav(buf, maxSeconds) {
  if (buf.length < 44) return '音频太短或为空';
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') return '不是 WAV 格式';
  const channels = buf.readUInt16LE(22), rate = buf.readUInt32LE(24), bits = buf.readUInt16LE(34);
  if (rate !== 16000 || channels !== 1 || bits !== 16)
    return `音频格式不符（要求 16kHz/单声道/16bit，实际 ${rate}Hz/${channels}ch/${bits}bit）`;
  const seconds = (buf.length - 44) / (rate * 2);
  if (seconds > maxSeconds) return `音频 ${seconds.toFixed(1)} 秒，超过发音评估的 ${maxSeconds} 秒上限`;
  return null;
}

async function evaluate({ refText, audioBase64 }) {
  const st = status();
  const text = String(refText || '').trim();
  if (!text) return { ok: false, error: '缺少参考文本', fallback: true };
  if (text.length > 600) return { ok: false, error: '参考文本过长', fallback: true };
  let wav;
  try { wav = Buffer.from(String(audioBase64 || ''), 'base64'); }
  catch (e) { return { ok: false, error: '音频编码错误', fallback: true }; }
  const bad = validateWav(wav, st.maxAudioSeconds);
  if (bad) return { ok: false, error: bad, fallback: true };
  if (!st.enabled) return { ok: false, error: '云评测未启用', fallback: true };

  const c = readConfig();
  let raw;
  if (st.provider === 'mock') {
    raw = fakeAzure(text);
  } else {
    try { raw = await azureRequest(c, wav, text); }
    catch (e) {
      return { ok: false, error: '云评测失败：' + e.message, fallback: c.fallbackToBrowser !== false };
    }
  }
  const mapped = mapResult(raw, text);
  if (!mapped.ok) return { ...mapped, fallback: true };
  return { ok: true, engine: mapped.engine, engineLabel: mapped.engineLabel, score: mapped };
}

module.exports = { status, evaluate, mapResult, buildEndpoint, validateWav };
