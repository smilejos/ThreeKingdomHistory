/** 「我們怎麼知道這件事」的標記（事件的 evidence 欄位） */
export const EVIDENCE = {
  legend: { label: '傳說', hint: '一代一代流傳下來的故事，目前還找不到當時的證據' },
  record: { label: '史書記載', hint: '後來的史書寫的，例如《史記》，寫成時已經過了很久' },
  inscription: { label: '當時的文字', hint: '當時刻在甲骨或青銅器上的文字' },
  archaeology: { label: '考古發現', hint: '考古學家從土裡挖出來的東西' },
} as const;
export type Evidence = keyof typeof EVIDENCE;
