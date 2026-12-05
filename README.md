# Dino Transcript Studio

## TOOL02 0.1.2-rc.2 測試版
保留瀏覽器本機轉錄與時間碼；完成轉錄後只需把單一 JSON 交回原本的 KMW10 對話。

桌機契約測試使用 Node 執行 node tests/handoff.mjs。手機選原片轉錄，同一瀏覽器重開可恢復已完成文字。區網預覽使用本機辨識，私密瀏覽清除儲存後無法恢復。

## V2 測試分支

0.2.0-alpha.1：setup.html 為初次註冊部署入口；worker.mjs 為個人 Worker 獨立程式，wrangler.jsonc 宣告 AI binding。 雲端及實體 iPhone 待驗。
