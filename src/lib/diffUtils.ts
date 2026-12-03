import { DiffOp } from './types';

/**
 * Loại bỏ thẻ HTML để lấy văn bản thuần túy phục vụ so sánh diff
 */
export function stripHtml(html: string): string {
  if (!html) return '';
  return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * Thuật toán so sánh vi phân câu chữ (Word-level LCS Diff) giữa 2 bản thảo
 */
export function computeWordDiff(oldStr: string, newStr: string): DiffOp[] {
  const cleanOld = stripHtml(oldStr);
  const cleanNew = stripHtml(newStr);

  const wordsOld = cleanOld.split(/(\s+)/);
  const wordsNew = cleanNew.split(/(\s+)/);

  const n = wordsOld.length;
  const m = wordsNew.length;

  // Bảng quy hoạch động LCS
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      if (wordsOld[i - 1] === wordsNew[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }

  // Truy vết ngược để tạo DiffOp
  const rawOps: DiffOp[] = [];
  let i = n;
  let j = m;

  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && wordsOld[i - 1] === wordsNew[j - 1]) {
      rawOps.push({ op: 'EQUAL', text: wordsOld[i - 1] });
      i--;
      j--;
    } else if (j > 0 && (i === 0 || dp[i][j - 1] >= dp[i - 1][j])) {
      rawOps.push({ op: 'INSERT', text: wordsNew[j - 1] });
      j--;
    } else if (i > 0 && (j === 0 || dp[i][j - 1] < dp[i - 1][j])) {
      rawOps.push({ op: 'DELETE', text: wordsOld[i - 1] });
      i--;
    }
  }

  rawOps.reverse();

  // Gộp các từ liên tiếp cùng loại op để hiển thị mượt mà
  const mergedOps: DiffOp[] = [];
  for (const op of rawOps) {
    if (mergedOps.length > 0 && mergedOps[mergedOps.length - 1].op === op.op) {
      mergedOps[mergedOps.length - 1].text += op.text;
    } else {
      mergedOps.push({ ...op });
    }
  }

  return mergedOps;
}
