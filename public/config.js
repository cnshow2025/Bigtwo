// 網路版（GitHub Pages）的設定；用 Termux 執行時 server.js 會換成區域網路版的設定
// version 由 scripts/deploy.sh 在上線時換掉；連線時兩邊會比對
window.BIGTWO = { lan: false, version: '__VERSION__' };
