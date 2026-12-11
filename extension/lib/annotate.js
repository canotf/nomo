// 面单标注（扩展内完成，不依赖后台服务）
// 入参：PDF base64 + 每页对应的文本（多单/多件 + 下单时间，按打印请求里的包裹顺序）
// 全部用英文/数字，直接使用 PDF 内置 Helvetica，小字号也清晰（中文小字会糊）
import { PDFDocument, rgb, StandardFonts } from './pdf-lib.js';

/** 只保留 WinAnsi 能画的字符，避免旧版中文标记导致 drawText 抛错 */
function asciiOnly(text) {
  return String(text == null ? '' : text).replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim();
}

/**
 * @param {string} pdfBase64
 * @param {(string|null)[]} markers 每页的文本，null 表示不标
 */
export async function annotatePdfBase64(pdfBase64, markers) {
  const bin = Uint8Array.from(atob(pdfBase64), (c) => c.charCodeAt(0));
  const pdf = await PDFDocument.load(bin, { ignoreEncryption: true });
  const font = await pdf.embedFont(StandardFonts.Helvetica);

  const pages = pdf.getPageCount();
  let marked = 0;
  for (let i = 0; i < pages; i++) {
    const text = asciiOnly(markers && markers[i]);
    if (!text) continue;
    const page = pdf.getPage(i);
    // 页脚横线上方（表格最后一行下方的空白带），离页面边缘有距离，不会被打印机裁掉
    page.drawText(text, { x: 14, y: 26, size: 7, font, color: rgb(0, 0, 0) });
    marked++;
  }

  const out = await pdf.save();
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < out.length; i += chunk) {
    s += String.fromCharCode.apply(null, out.subarray(i, i + chunk));
  }
  return { pdfBase64: btoa(s), pages, marked };
}
